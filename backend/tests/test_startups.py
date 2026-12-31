
import pytest

from fastapi.testclient import TestClient

from app.db.models.conversation import Conversation
from app.db.models.document import Document
from app.db.models.financial_record import FinancialRecord
from app.db.session import get_db
from app.main import app


@pytest.fixture
def client(db_session):
    def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db

    with TestClient(app) as test_client:
        yield test_client

    app.dependency_overrides.pop(get_db, None)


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
        json={
            "name": name,
            "description": "A test startup",
            "industry": "SaaS",
            "stage": "Seed",
            "website": "https://demotech.example.com",
        },
    )
    assert response.status_code == 201
    return response.json()


def test_create_startup(client):
    headers = register_user(client, "owner@example.com")

    response = client.post(
        "/api/v1/startups",
        headers=headers,
        json={"name": "DemoTech", "industry": "SaaS"},
    )

    assert response.status_code == 201

    data = response.json()
    assert data["name"] == "DemoTech"
    assert data["industry"] == "SaaS"
    assert "id" in data
    assert "owner_id" not in data


def test_startup_endpoints_require_authentication(client):
    responses = [
        client.post(
            "/api/v1/startups",
            json={"name": "DemoTech"},
        ),
        client.get("/api/v1/startups"),
    ]

    for response in responses:
        assert response.status_code == 401


def test_list_startups_only_returns_owned_startups(client):
    owner_headers = register_user(client, "owner@example.com")
    other_headers = register_user(client, "other@example.com")

    create_startup(client, owner_headers, "Owner Startup")
    create_startup(client, other_headers, "Other Startup")

    response = client.get(
        "/api/v1/startups",
        headers=owner_headers,
    )

    assert response.status_code == 200

    startups = response.json()
    assert len(startups) == 1
    assert startups[0]["name"] == "Owner Startup"


def test_get_startup_details(client):
    headers = register_user(client, "owner@example.com")
    startup = create_startup(client, headers)

    response = client.get(
        f"/api/v1/startups/{startup['id']}",
        headers=headers,
    )

    assert response.status_code == 200
    assert response.json()["name"] == "DemoTech"


def test_update_startup(client):
    headers = register_user(client, "owner@example.com")
    startup = create_startup(client, headers)

    response = client.patch(
        f"/api/v1/startups/{startup['id']}",
        headers=headers,
        json={"description": "Updated description"},
    )

    assert response.status_code == 200
    assert response.json()["description"] == "Updated description"
    assert response.json()["name"] == "DemoTech"


def test_update_startup_can_clear_optional_fields(client):
    headers = register_user(client, "owner@example.com")
    startup = create_startup(client, headers)

    response = client.patch(
        f"/api/v1/startups/{startup['id']}",
        headers=headers,
        json={"website": None, "description": None},
    )

    assert response.status_code == 200
    assert response.json()["website"] is None
    assert response.json()["description"] is None


def test_empty_startup_update_is_rejected(client):
    headers = register_user(client, "owner@example.com")
    startup = create_startup(client, headers)

    response = client.patch(
        f"/api/v1/startups/{startup['id']}",
        headers=headers,
        json={},
    )

    assert response.status_code == 422


def test_other_user_cannot_get_startup(client):
    owner_headers = register_user(client, "owner@example.com")
    other_headers = register_user(client, "other@example.com")

    startup = create_startup(client, owner_headers)

    response = client.get(
        f"/api/v1/startups/{startup['id']}",
        headers=other_headers,
    )

    assert response.status_code == 404


def test_other_user_cannot_update_startup(client):
    owner_headers = register_user(client, "owner@example.com")
    other_headers = register_user(client, "other@example.com")

    startup = create_startup(client, owner_headers)

    response = client.patch(
        f"/api/v1/startups/{startup['id']}",
        headers=other_headers,
        json={"name": "Hijacked Startup"},
    )

    assert response.status_code == 404


def test_other_user_cannot_delete_startup(client):
    owner_headers = register_user(client, "owner@example.com")
    other_headers = register_user(client, "other@example.com")

    startup = create_startup(client, owner_headers)

    response = client.delete(
        f"/api/v1/startups/{startup['id']}",
        headers=other_headers,
    )

    assert response.status_code == 404

    # The actual owner must still be able to retrieve it.
    owner_response = client.get(
        f"/api/v1/startups/{startup['id']}",
        headers=owner_headers,
    )
    assert owner_response.status_code == 200


def test_get_nonexistent_startup_returns_404(client):
    headers = register_user(client, "owner@example.com")

    response = client.get(
        "/api/v1/startups/00000000-0000-0000-0000-000000000001",
        headers=headers,
    )

    assert response.status_code == 404


def test_delete_startup_without_linked_records(client):
    headers = register_user(client, "owner@example.com")
    startup = create_startup(client, headers)

    response = client.delete(
        f"/api/v1/startups/{startup['id']}",
        headers=headers,
    )

    assert response.status_code == 204

    detail_response = client.get(
        f"/api/v1/startups/{startup['id']}",
        headers=headers,
    )
    assert detail_response.status_code == 404


def test_delete_startup_with_document_returns_conflict(
    client,
    db_session,
):
    headers = register_user(client, "owner@example.com")
    startup = create_startup(client, headers)

    document = Document(
        startup_id=startup["id"],
        filename="due_diligence.pdf",
        file_type="pdf",
        storage_path="test/due_diligence.pdf",
    )
    db_session.add(document)
    db_session.flush()

    response = client.delete(
        f"/api/v1/startups/{startup['id']}",
        headers=headers,
    )

    assert response.status_code == 409

    detail_response = client.get(
        f"/api/v1/startups/{startup['id']}",
        headers=headers,
    )
    assert detail_response.status_code == 200


def test_delete_startup_with_financial_record_returns_conflict(
    client,
    db_session,
):
    headers = register_user(client, "owner@example.com")
    startup = create_startup(client, headers)

    record = FinancialRecord(
        startup_id=startup["id"],
        fiscal_year=2026,
    )
    db_session.add(record)
    db_session.flush()

    response = client.delete(
        f"/api/v1/startups/{startup['id']}",
        headers=headers,
    )

    assert response.status_code == 409


def test_delete_startup_with_conversation_returns_conflict(
    client,
    db_session,
):
    headers = register_user(client, "owner-conv@example.com")
    startup = create_startup(client, headers)

    conversation = Conversation(startup_id=startup["id"])
    db_session.add(conversation)
    db_session.flush()

    response = client.delete(
        f"/api/v1/startups/{startup['id']}",
        headers=headers,
    )

    assert response.status_code == 409

    detail_response = client.get(
        f"/api/v1/startups/{startup['id']}",
        headers=headers,
    )
    assert detail_response.status_code == 200
