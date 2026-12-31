from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from threading import Barrier, Lock
from uuid import uuid4

import pytest

from fastapi.testclient import TestClient
from sqlalchemy import delete, func
from sqlalchemy.orm import sessionmaker

from app.api.v1 import documents as documents_api
from app.core.config import settings
from app.core.security import create_access_token
from app.db.models.document import Document
from app.db.models.document_chunk import DocumentChunk
from app.db.models.startup import Startup
from app.db.models.user import User
from app.db.session import get_db
from app.main import app
from app.services.document_chunk_persistence_service import (
    DocumentChunkPersistenceService,
)
from app.services.document_processing_lease import (
    DocumentLeaseOwnershipError,
    lock_and_validate_document_lease,
)
from app.services.document_processing_service import (
    DocumentNotFoundError,
    DocumentProcessingService,
)
from app.services.documents.chunking import DocumentChunkData
from app.services.documents.storage import DocumentStorage


@pytest.fixture
def client(db_session):
    def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db

    with TestClient(app) as test_client:
        yield test_client

    app.dependency_overrides.pop(get_db, None)


@pytest.fixture
def document_storage(monkeypatch, tmp_path):
    monkeypatch.setattr(
        documents_api,
        "DocumentStorage",
        lambda: DocumentStorage(storage_dir=tmp_path),
    )
    return tmp_path


@pytest.fixture
def mock_celery(monkeypatch):
    dispatched = []

    def fake_delay(document_id):
        dispatched.append(document_id)

    monkeypatch.setattr(
        documents_api.process_document,
        "delay",
        fake_delay,
    )

    return dispatched


def register_user(client, email):
    response = client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "password": "StrongPassword@123",
            "full_name": "Test Analyst",
        },
    )
    assert response.status_code == 201

    login_response = client.post(
        "/api/v1/auth/login",
        json={
            "email": email,
            "password": "StrongPassword@123",
        },
    )
    assert login_response.status_code == 200

    token = login_response.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def create_startup(client, headers, name="DemoTech"):
    response = client.post(
        "/api/v1/startups",
        headers=headers,
        json={"name": name},
    )
    assert response.status_code == 201
    return response.json()


def upload_url(startup_id):
    return f"/api/v1/startups/{startup_id}/documents"


def upload_test_txt(
    client,
    headers,
    startup_id,
    filename="notes.txt",
    content=b"Test evidence.",
):
    response = client.post(
        upload_url(startup_id),
        headers=headers,
        files={"file": (filename, content, "text/plain")},
    )
    assert response.status_code == 202
    return response.json()


def test_upload_txt_document_successfully(
    client,
    document_storage,
    mock_celery,
):
    headers = register_user(client, "owner@example.com")
    startup = create_startup(client, headers)

    response = client.post(
        upload_url(startup["id"]),
        headers=headers,
        files={
            "file": (
                "financial_notes.txt",
                b"Revenue increased by 20 percent.",
                "text/plain",
            )
        },
    )

    assert response.status_code == 202

    data = response.json()

    assert data["startup_id"] == startup["id"]
    assert data["filename"] == "financial_notes.txt"
    assert data["file_type"] == "txt"
    assert data["processing_status"] == "pending"
    assert "storage_path" not in data
    assert "processing_claim_token" not in data

    assert len(mock_celery) == 1
    assert mock_celery[0] == data["id"]

    stored_files = list(document_storage.iterdir())
    assert len(stored_files) == 1
    assert stored_files[0].read_bytes() == (
        b"Revenue increased by 20 percent."
    )


def test_upload_requires_authentication(client):
    response = client.post(
        upload_url("00000000-0000-0000-0000-000000000001"),
        files={
            "file": ("notes.txt", b"Test content", "text/plain")
        },
    )

    assert response.status_code == 401


def test_other_user_cannot_upload_to_startup(
    client,
    document_storage,
    mock_celery,
):
    owner_headers = register_user(client, "owner@example.com")
    other_headers = register_user(client, "other@example.com")

    startup = create_startup(client, owner_headers)

    response = client.post(
        upload_url(startup["id"]),
        headers=other_headers,
        files={
            "file": ("notes.txt", b"Test content", "text/plain")
        },
    )

    assert response.status_code == 404
    assert len(mock_celery) == 0
    assert list(document_storage.iterdir()) == []


def test_upload_rejects_unsupported_file(
    client,
    document_storage,
    mock_celery,
):
    headers = register_user(client, "owner@example.com")
    startup = create_startup(client, headers)

    response = client.post(
        upload_url(startup["id"]),
        headers=headers,
        files={
            "file": (
                "malware.exe",
                b"Some content",
                "application/octet-stream",
            )
        },
    )

    assert response.status_code == 422
    assert len(mock_celery) == 0
    assert list(document_storage.iterdir()) == []


def test_upload_rejects_oversized_file(
    client,
    document_storage,
    mock_celery,
    monkeypatch,
):
    monkeypatch.setattr(
        documents_api.settings,
        "max_upload_size_bytes",
        16,
    )

    headers = register_user(client, "owner@example.com")
    startup = create_startup(client, headers)

    response = client.post(
        upload_url(startup["id"]),
        headers=headers,
        files={
            "file": (
                "large.txt",
                b"A" * 17,
                "text/plain",
            )
        },
    )

    assert response.status_code == 422
    assert len(mock_celery) == 0
    assert list(document_storage.iterdir()) == []


def test_list_documents_for_startup(
    client,
    document_storage,
    mock_celery,
):
    headers = register_user(client, "list@example.com")
    startup = create_startup(client, headers)

    upload_response = client.post(
        upload_url(startup["id"]),
        headers=headers,
        files={
            "file": (
                "notes.txt",
                b"Important startup information.",
                "text/plain",
            )
        },
    )
    assert upload_response.status_code == 202

    response = client.get(
        upload_url(startup["id"]),
        headers=headers,
    )

    assert response.status_code == 200
    data = response.json()

    assert len(data) == 1
    assert data[0]["id"] == upload_response.json()["id"]
    assert data[0]["filename"] == "notes.txt"
    assert data[0]["processing_status"] == "pending"


def test_get_document_by_id(
    client,
    document_storage,
    mock_celery,
):
    headers = register_user(client, "get@example.com")
    startup = create_startup(client, headers)

    upload_response = client.post(
        upload_url(startup["id"]),
        headers=headers,
        files={
            "file": (
                "report.txt",
                b"Quarterly financial report.",
                "text/plain",
            )
        },
    )
    assert upload_response.status_code == 202

    document_id = upload_response.json()["id"]

    response = client.get(
        f"{upload_url(startup['id'])}/{document_id}",
        headers=headers,
    )

    assert response.status_code == 200
    assert response.json()["id"] == document_id
    assert response.json()["filename"] == "report.txt"


def test_document_cannot_be_accessed_through_another_startup(
    client,
    document_storage,
    mock_celery,
):
    headers = register_user(client, "isolation@example.com")

    startup_one = create_startup(client, headers, "Startup One")
    startup_two = create_startup(client, headers, "Startup Two")

    upload_response = client.post(
        upload_url(startup_one["id"]),
        headers=headers,
        files={
            "file": (
                "private.txt",
                b"Private startup information.",
                "text/plain",
            )
        },
    )
    assert upload_response.status_code == 202

    document_id = upload_response.json()["id"]

    # The second startup must not list the first startup's documents.
    list_response = client.get(
        upload_url(startup_two["id"]),
        headers=headers,
    )

    assert list_response.status_code == 200
    assert list_response.json() == []

    # The document must not be retrievable through the second startup.
    get_response = client.get(
        f"{upload_url(startup_two['id'])}/{document_id}",
        headers=headers,
    )

    assert get_response.status_code == 404


def test_upload_marks_document_failed_when_task_cannot_be_queued(
    client,
    document_storage,
    monkeypatch,
    db_session,
):
    headers = register_user(client, "queue-failure@example.com")
    startup = create_startup(client, headers)

    def fail_to_enqueue(document_id):
        raise RuntimeError("Redis is unavailable")

    monkeypatch.setattr(
        documents_api.process_document,
        "delay",
        fail_to_enqueue,
    )

    response = client.post(
        upload_url(startup["id"]),
        headers=headers,
        files={
            "file": (
                "report.txt",
                b"Financial information.",
                "text/plain",
            )
        },
    )

    assert response.status_code == 503

    response_detail = response.json()["detail"]
    assert "Document was saved" in response_detail

    document_id = response_detail.split("Document ID: ")[1]

    document = (
        db_session.query(Document)
        .filter(Document.id == document_id)
        .first()
    )

    assert document is not None
    assert document.processing_status == "failed"
    assert document.processing_error == (
        "Unable to enqueue document processing task."
    )

    # The file must remain available because the document record exists.
    stored_files = list(document_storage.iterdir())
    assert len(stored_files) == 1
    assert stored_files[0].read_bytes() == b"Financial information."


def test_upload_rejects_empty_file(
    client,
    document_storage,
    mock_celery,
):
    headers = register_user(client, "empty@example.com")
    startup = create_startup(client, headers)

    response = client.post(
        upload_url(startup["id"]),
        headers=headers,
        files={
            "file": ("empty.txt", b"", "text/plain")
        },
    )

    assert response.status_code == 422
    assert len(mock_celery) == 0
    assert list(document_storage.iterdir()) == []


def test_upload_rejects_invalid_txt_content(
    client,
    document_storage,
    mock_celery,
):
    headers = register_user(client, "invalid-content@example.com")
    startup = create_startup(client, headers)

    response = client.post(
        upload_url(startup["id"]),
        headers=headers,
        files={
            "file": (
                "invalid.txt",
                b"Valid text\x00Invalid binary content",
                "text/plain",
            )
        },
    )

    assert response.status_code == 422
    assert len(mock_celery) == 0
    assert list(document_storage.iterdir()) == []


@pytest.mark.parametrize("status_value", ["pending", "completed", "failed"])
def test_delete_document_by_status(
    client,
    document_storage,
    mock_celery,
    db_session,
    status_value,
):
    headers = register_user(client, f"delete-{status_value}@example.com")
    startup = create_startup(client, headers)
    uploaded = upload_test_txt(client, headers, startup["id"])

    document = db_session.query(Document).filter(Document.id == uploaded["id"]).one()
    document.processing_status = status_value
    db_session.commit()

    assert len(list(document_storage.iterdir())) == 1

    response = client.delete(
        f"{upload_url(startup['id'])}/{uploaded['id']}",
        headers=headers,
    )

    assert response.status_code == 204
    assert db_session.query(Document).filter(Document.id == uploaded["id"]).first() is None
    assert list(document_storage.iterdir()) == []


def test_delete_document_requires_authentication(client):
    response = client.delete(
        f"{upload_url('00000000-0000-0000-0000-000000000001')}"
        "/00000000-0000-0000-0000-000000000002"
    )
    assert response.status_code == 401


def test_delete_document_other_user_returns_404(
    client,
    document_storage,
    mock_celery,
    db_session,
):
    owner_headers = register_user(client, "del-owner@example.com")
    other_headers = register_user(client, "del-other@example.com")
    startup = create_startup(client, owner_headers)
    uploaded = upload_test_txt(client, owner_headers, startup["id"])

    response = client.delete(
        f"{upload_url(startup['id'])}/{uploaded['id']}",
        headers=other_headers,
    )

    assert response.status_code == 404
    assert db_session.query(Document).filter(Document.id == uploaded["id"]).first() is not None
    assert len(list(document_storage.iterdir())) == 1


def test_delete_document_wrong_startup_returns_404(
    client,
    document_storage,
    mock_celery,
    db_session,
):
    headers = register_user(client, "del-cross-startup@example.com")
    startup_one = create_startup(client, headers, "Startup One")
    startup_two = create_startup(client, headers, "Startup Two")
    uploaded = upload_test_txt(client, headers, startup_one["id"])

    response = client.delete(
        f"{upload_url(startup_two['id'])}/{uploaded['id']}",
        headers=headers,
    )

    assert response.status_code == 404
    assert db_session.query(Document).filter(Document.id == uploaded["id"]).first() is not None
    assert len(list(document_storage.iterdir())) == 1


def test_delete_document_active_lease_returns_409(
    client,
    document_storage,
    mock_celery,
    db_session,
):
    headers = register_user(client, "del-active@example.com")
    startup = create_startup(client, headers)
    uploaded = upload_test_txt(client, headers, startup["id"])

    document = db_session.query(Document).filter(Document.id == uploaded["id"]).one()
    database_now = db_session.query(func.now()).scalar()
    document.processing_status = "processing"
    document.processing_started_at = database_now
    document.processing_claim_token = uuid4()
    db_session.commit()

    chunk = DocumentChunk(
        document_id=document.id,
        chunk_index=0,
        content="In-flight chunk content.",
    )
    db_session.add(chunk)
    db_session.commit()

    response = client.delete(
        f"{upload_url(startup['id'])}/{uploaded['id']}",
        headers=headers,
    )

    assert response.status_code == 409
    assert db_session.query(Document).filter(Document.id == uploaded["id"]).first() is not None
    assert (
        db_session.query(DocumentChunk)
        .filter(DocumentChunk.document_id == uploaded["id"])
        .count()
        == 1
    )
    assert len(list(document_storage.iterdir())) == 1


def test_delete_document_expired_lease_succeeds(
    client,
    document_storage,
    mock_celery,
    db_session,
):
    headers = register_user(client, "del-expired@example.com")
    startup = create_startup(client, headers)
    uploaded = upload_test_txt(client, headers, startup["id"])

    document = db_session.query(Document).filter(Document.id == uploaded["id"]).one()
    database_now = db_session.query(func.now()).scalar()
    document.processing_status = "processing"
    document.processing_started_at = database_now - timedelta(
        seconds=settings.document_processing_lease_seconds + 60
    )
    document.processing_claim_token = uuid4()
    db_session.commit()

    response = client.delete(
        f"{upload_url(startup['id'])}/{uploaded['id']}",
        headers=headers,
    )

    assert response.status_code == 204
    assert db_session.query(Document).filter(Document.id == uploaded["id"]).first() is None
    assert list(document_storage.iterdir()) == []


def test_delete_document_removes_all_chunks(
    client,
    document_storage,
    mock_celery,
    db_session,
):
    headers = register_user(client, "del-chunks@example.com")
    startup = create_startup(client, headers)
    uploaded = upload_test_txt(client, headers, startup["id"])

    document = db_session.query(Document).filter(Document.id == uploaded["id"]).one()
    document.processing_status = "completed"
    db_session.add_all(
        [
            DocumentChunk(
                document_id=document.id,
                chunk_index=0,
                content="First chunk.",
            ),
            DocumentChunk(
                document_id=document.id,
                chunk_index=1,
                content="Second chunk.",
            ),
        ]
    )
    db_session.commit()

    response = client.delete(
        f"{upload_url(startup['id'])}/{uploaded['id']}",
        headers=headers,
    )

    assert response.status_code == 204
    assert (
        db_session.query(DocumentChunk)
        .filter(DocumentChunk.document_id == uploaded["id"])
        .count()
        == 0
    )


@pytest.mark.parametrize(
    "cleanup_error",
    [
        OSError("Permission denied"),
        ValueError("Cannot delete a file outside the document storage directory."),
    ],
)
def test_delete_document_storage_failure_returns_204(
    client,
    document_storage,
    mock_celery,
    db_session,
    monkeypatch,
    cleanup_error,
):
    headers = register_user(client, f"del-storage-{type(cleanup_error).__name__}@example.com")
    startup = create_startup(client, headers)
    uploaded = upload_test_txt(client, headers, startup["id"])

    def failing_delete_file(self, storage_path):
        raise cleanup_error

    monkeypatch.setattr(DocumentStorage, "delete_file", failing_delete_file)

    response = client.delete(
        f"{upload_url(startup['id'])}/{uploaded['id']}",
        headers=headers,
    )

    assert response.status_code == 204
    assert db_session.query(Document).filter(Document.id == uploaded["id"]).first() is None


def test_delete_document_repeated_returns_404(
    client,
    document_storage,
    mock_celery,
):
    headers = register_user(client, "del-repeat@example.com")
    startup = create_startup(client, headers)
    uploaded = upload_test_txt(client, headers, startup["id"])

    first = client.delete(
        f"{upload_url(startup['id'])}/{uploaded['id']}",
        headers=headers,
    )
    second = client.delete(
        f"{upload_url(startup['id'])}/{uploaded['id']}",
        headers=headers,
    )

    assert first.status_code == 204
    assert second.status_code == 404


def test_queued_task_after_delete_cannot_recreate_records(
    client,
    document_storage,
    mock_celery,
    db_session,
):
    headers = register_user(client, "del-queued@example.com")
    startup = create_startup(client, headers)
    uploaded = upload_test_txt(client, headers, startup["id"])
    document_id = uploaded["id"]

    delete_response = client.delete(
        f"{upload_url(startup['id'])}/{document_id}",
        headers=headers,
    )
    assert delete_response.status_code == 204

    service = DocumentProcessingService(
        storage=DocumentStorage(storage_dir=document_storage),
        extraction_service=None,
        chunking_service=None,
        chunk_persistence_service=DocumentChunkPersistenceService(),
        embedding_service=None,
    )

    with pytest.raises(DocumentNotFoundError):
        service.process_document(db=db_session, document_id=document_id)

    assert db_session.query(Document).filter(Document.id == document_id).first() is None
    assert (
        db_session.query(DocumentChunk)
        .filter(DocumentChunk.document_id == document_id)
        .count()
        == 0
    )


def test_stale_worker_cannot_persist_chunks_after_deletion(
    client,
    document_storage,
    mock_celery,
    db_session,
):
    headers = register_user(client, "del-stale@example.com")
    startup = create_startup(client, headers)
    uploaded = upload_test_txt(client, headers, startup["id"])
    document_id = uploaded["id"]
    stale_token = uuid4()

    document = db_session.query(Document).filter(Document.id == document_id).one()
    database_now = db_session.query(func.now()).scalar()
    document.processing_status = "processing"
    document.processing_started_at = database_now - timedelta(
        seconds=settings.document_processing_lease_seconds + 60
    )
    document.processing_claim_token = stale_token
    db_session.commit()

    delete_response = client.delete(
        f"{upload_url(startup['id'])}/{document_id}",
        headers=headers,
    )
    assert delete_response.status_code == 204

    persistence_service = DocumentChunkPersistenceService()
    with pytest.raises(DocumentLeaseOwnershipError):
        persistence_service.persist_document_chunks(
            db=db_session,
            document_id=document_id,
            claim_token=stale_token,
            chunks=[
                DocumentChunkData(
                    chunk_index=0,
                    content="Stale worker chunk.",
                    page_number=1,
                    source_location="Page 1",
                )
            ],
        )

    assert (
        db_session.query(DocumentChunk)
        .filter(DocumentChunk.document_id == document_id)
        .count()
        == 0
    )


def test_startup_deletion_unblocked_after_deleting_document(
    client,
    document_storage,
    mock_celery,
):
    headers = register_user(client, "del-startup-flow@example.com")
    startup = create_startup(client, headers)
    uploaded = upload_test_txt(client, headers, startup["id"])

    blocked = client.delete(
        f"/api/v1/startups/{startup['id']}",
        headers=headers,
    )
    assert blocked.status_code == 409

    deleted_doc = client.delete(
        f"{upload_url(startup['id'])}/{uploaded['id']}",
        headers=headers,
    )
    assert deleted_doc.status_code == 204

    deleted_startup = client.delete(
        f"/api/v1/startups/{startup['id']}",
        headers=headers,
    )
    assert deleted_startup.status_code == 204


def retry_url(startup_id, document_id):
    return f"{upload_url(startup_id)}/{document_id}/retry"


def test_retry_failed_document_succeeds(
    client,
    document_storage,
    mock_celery,
    db_session,
):
    headers = register_user(client, "retry-failed@example.com")
    startup = create_startup(client, headers)
    uploaded = upload_test_txt(client, headers, startup["id"])
    document_id = uploaded["id"]

    mock_celery.clear()

    document = db_session.query(Document).filter(Document.id == document_id).one()
    document.processing_status = "failed"
    document.processing_error = "Temporary outage"
    document.processing_started_at = None
    document.processing_claim_token = None
    db_session.commit()

    response = client.post(retry_url(startup["id"], document_id), headers=headers)

    assert response.status_code == 202
    data = response.json()
    assert data["id"] == document_id
    assert data["processing_status"] == "pending"
    assert data["processing_error"] is None
    assert "storage_path" not in data
    assert "processing_claim_token" not in data
    assert mock_celery == [document_id]


@pytest.mark.parametrize("use_null_started_at", [False, True])
def test_retry_expired_lease_clears_token_and_preserves_chunks(
    client,
    document_storage,
    mock_celery,
    db_session,
    use_null_started_at,
):
    headers = register_user(client, f"retry-expired-{use_null_started_at}@example.com")
    startup = create_startup(client, headers)
    uploaded = upload_test_txt(client, headers, startup["id"])
    document_id = uploaded["id"]
    stale_token = uuid4()

    mock_celery.clear()

    document = db_session.query(Document).filter(Document.id == document_id).one()
    database_now = db_session.query(func.now()).scalar()
    document.processing_status = "processing"
    document.processing_started_at = (
        None
        if use_null_started_at
        else database_now
        - timedelta(seconds=settings.document_processing_lease_seconds + 60)
    )
    document.processing_claim_token = stale_token
    document.processing_error = None
    db_session.add(
        DocumentChunk(
            document_id=document.id,
            chunk_index=0,
            content="Preserved chunk from earlier run.",
        )
    )
    db_session.commit()

    response = client.post(retry_url(startup["id"], document_id), headers=headers)

    assert response.status_code == 202
    assert response.json()["processing_status"] == "pending"
    assert mock_celery == [document_id]

    db_session.expire_all()
    refreshed = db_session.get(Document, document_id)
    assert refreshed.processing_status == "pending"
    assert refreshed.processing_started_at is None
    assert refreshed.processing_claim_token is None
    assert (
        db_session.query(DocumentChunk)
        .filter(DocumentChunk.document_id == document_id)
        .count()
        == 1
    )

    with pytest.raises(DocumentLeaseOwnershipError):
        lock_and_validate_document_lease(
            db=db_session,
            document_id=document_id,
            claim_token=stale_token,
        )


def test_retry_active_lease_returns_409(
    client,
    document_storage,
    mock_celery,
    db_session,
):
    headers = register_user(client, "retry-active@example.com")
    startup = create_startup(client, headers)
    uploaded = upload_test_txt(client, headers, startup["id"])
    document_id = uploaded["id"]
    active_token = uuid4()

    mock_celery.clear()

    document = db_session.query(Document).filter(Document.id == document_id).one()
    document.processing_status = "processing"
    document.processing_started_at = db_session.query(func.now()).scalar()
    document.processing_claim_token = active_token
    db_session.commit()

    response = client.post(retry_url(startup["id"], document_id), headers=headers)

    assert response.status_code == 409
    assert mock_celery == []

    db_session.expire_all()
    refreshed = db_session.get(Document, document_id)
    assert refreshed.processing_status == "processing"
    assert refreshed.processing_claim_token == active_token


@pytest.mark.parametrize("status_value", ["pending", "completed"])
def test_retry_ineligible_status_returns_409(
    client,
    document_storage,
    mock_celery,
    db_session,
    status_value,
):
    headers = register_user(client, f"retry-ineligible-{status_value}@example.com")
    startup = create_startup(client, headers)
    uploaded = upload_test_txt(client, headers, startup["id"])
    document_id = uploaded["id"]

    mock_celery.clear()

    document = db_session.query(Document).filter(Document.id == document_id).one()
    document.processing_status = status_value
    db_session.commit()

    response = client.post(retry_url(startup["id"], document_id), headers=headers)

    assert response.status_code == 409
    assert mock_celery == []


def test_retry_requires_authentication(client):
    response = client.post(
        retry_url(
            "00000000-0000-0000-0000-000000000001",
            "00000000-0000-0000-0000-000000000002",
        )
    )
    assert response.status_code == 401


def test_retry_other_user_document_returns_404(
    client,
    document_storage,
    mock_celery,
    db_session,
):
    owner_headers = register_user(client, "retry-owner@example.com")
    other_headers = register_user(client, "retry-other@example.com")
    startup = create_startup(client, owner_headers)
    uploaded = upload_test_txt(client, owner_headers, startup["id"])
    document_id = uploaded["id"]

    mock_celery.clear()

    document = db_session.query(Document).filter(Document.id == document_id).one()
    document.processing_status = "failed"
    db_session.commit()

    response = client.post(retry_url(startup["id"], document_id), headers=other_headers)

    assert response.status_code == 404
    assert mock_celery == []


def test_retry_wrong_startup_returns_404(
    client,
    document_storage,
    mock_celery,
    db_session,
):
    headers = register_user(client, "retry-cross-startup@example.com")
    startup_one = create_startup(client, headers, "Startup One")
    startup_two = create_startup(client, headers, "Startup Two")
    uploaded = upload_test_txt(client, headers, startup_one["id"])
    document_id = uploaded["id"]

    mock_celery.clear()

    document = db_session.query(Document).filter(Document.id == document_id).one()
    document.processing_status = "failed"
    db_session.commit()

    response = client.post(retry_url(startup_two["id"], document_id), headers=headers)

    assert response.status_code == 404
    assert mock_celery == []


def test_retry_nonexistent_document_returns_404(client, mock_celery):
    headers = register_user(client, "retry-missing@example.com")
    startup = create_startup(client, headers)

    response = client.post(
        retry_url(startup["id"], str(uuid4())),
        headers=headers,
    )

    assert response.status_code == 404
    assert mock_celery == []


def test_retry_enqueue_failure_reverts_pending_to_failed_and_hides_details(
    client,
    document_storage,
    mock_celery,
    monkeypatch,
    db_session,
):
    headers = register_user(client, "retry-enqueue-fail@example.com")
    startup = create_startup(client, headers)
    uploaded = upload_test_txt(client, headers, startup["id"])
    document_id = uploaded["id"]

    document = db_session.query(Document).filter(Document.id == document_id).one()
    document.processing_status = "failed"
    document.processing_error = "Old error"
    db_session.commit()

    def fail_to_enqueue(_document_id):
        raise RuntimeError("redis://internal-secret-host:6379 down")

    monkeypatch.setattr(documents_api.process_document, "delay", fail_to_enqueue)

    response = client.post(retry_url(startup["id"], document_id), headers=headers)

    assert response.status_code == 503
    detail = response.json()["detail"]
    assert "internal-secret-host" not in detail
    assert "redis" not in detail.lower()

    db_session.expire_all()
    refreshed = db_session.get(Document, document_id)
    assert refreshed.processing_status == "failed"
    assert refreshed.processing_error == "Unable to enqueue document processing task."


def test_retry_enqueue_failure_does_not_overwrite_worker_claim(
    client,
    document_storage,
    mock_celery,
    monkeypatch,
    db_session,
):
    headers = register_user(client, "retry-ambiguous-enqueue@example.com")
    startup = create_startup(client, headers)
    uploaded = upload_test_txt(client, headers, startup["id"])
    document_id = uploaded["id"]

    document = db_session.query(Document).filter(Document.id == document_id).one()
    document.processing_status = "failed"
    db_session.commit()

    worker_token = uuid4()

    def ambiguous_enqueue(_document_id):
        doc = db_session.query(Document).filter(Document.id == document_id).one()
        doc.processing_status = "processing"
        doc.processing_started_at = db_session.query(func.now()).scalar()
        doc.processing_claim_token = worker_token
        db_session.commit()
        raise TimeoutError("broker ack timed out after worker picked up task")

    monkeypatch.setattr(documents_api.process_document, "delay", ambiguous_enqueue)

    response = client.post(retry_url(startup["id"], document_id), headers=headers)

    assert response.status_code == 503
    db_session.expire_all()
    refreshed = db_session.get(Document, document_id)
    assert refreshed.processing_status == "processing"
    assert refreshed.processing_claim_token == worker_token


def test_concurrent_retries_enqueue_exactly_once(
    test_engine,
    tmp_path,
    monkeypatch,
):
    SessionFactory = sessionmaker(bind=test_engine, expire_on_commit=False)

    user_id = None
    startup_id = None
    document_id = None
    dispatched = []
    dispatched_lock = Lock()
    barrier = Barrier(2)

    storage = DocumentStorage(storage_dir=tmp_path)
    stored = storage.save_file(
        filename="concurrent_retry.txt",
        content=b"Concurrent retry integration test content.",
    )

    def fake_delay(doc_id):
        with dispatched_lock:
            dispatched.append(doc_id)

    monkeypatch.setattr(documents_api.process_document, "delay", fake_delay)

    def override_get_db():
        with SessionFactory() as session:
            yield session

    app.dependency_overrides[get_db] = override_get_db

    try:
        with SessionFactory() as setup_db:
            user = User(
                email=f"concurrent-retry-{uuid4()}@example.test",
                password_hash="test-hash",
            )
            setup_db.add(user)
            setup_db.flush()

            startup = Startup(
                owner_id=user.id,
                name="Concurrent Retry Startup",
            )
            setup_db.add(startup)
            setup_db.flush()

            document = Document(
                startup_id=startup.id,
                filename="concurrent_retry.txt",
                file_type="txt",
                storage_path=stored.storage_path,
                processing_status="failed",
                processing_error="Previous failure",
            )
            setup_db.add(document)
            setup_db.commit()

            user_id = user.id
            startup_id = startup.id
            document_id = document.id

        token = create_access_token(user_id)
        headers = {"Authorization": f"Bearer {token}"}

        def send_retry():
            with TestClient(app) as thread_client:
                barrier.wait(timeout=10)
                return thread_client.post(
                    retry_url(str(startup_id), str(document_id)),
                    headers=headers,
                )

        with ThreadPoolExecutor(max_workers=2) as executor:
            futures = [executor.submit(send_retry) for _ in range(2)]
            statuses = sorted(future.result(timeout=20).status_code for future in futures)

        assert statuses == [202, 409]
        assert dispatched == [str(document_id)]

        with SessionFactory() as verify_db:
            final_doc = verify_db.get(Document, document_id)
            assert final_doc is not None
            assert final_doc.processing_status == "pending"

    finally:
        app.dependency_overrides.pop(get_db, None)

        if document_id is not None:
            with SessionFactory() as cleanup_db:
                cleanup_db.execute(
                    delete(DocumentChunk).where(DocumentChunk.document_id == document_id)
                )
                cleanup_db.execute(delete(Document).where(Document.id == document_id))
                cleanup_db.commit()

        if startup_id is not None:
            with SessionFactory() as cleanup_db:
                cleanup_db.execute(delete(Startup).where(Startup.id == startup_id))
                cleanup_db.commit()

        if user_id is not None:
            with SessionFactory() as cleanup_db:
                cleanup_db.execute(delete(User).where(User.id == user_id))
                cleanup_db.commit()

        storage.delete_file(stored.storage_path)
