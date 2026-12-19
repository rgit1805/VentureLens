
import pytest

from fastapi.testclient import TestClient

from app.api.v1 import documents as documents_api
from app.db.models.document import Document
from app.db.session import get_db
from app.main import app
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
