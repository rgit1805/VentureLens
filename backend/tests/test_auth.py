
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from datetime import datetime, timedelta, timezone
from uuid import UUID

import jwt

from app.core.config import settings
from app.core.security import (
    create_access_token,
    decode_access_token,
    verify_password,
)

from app.db.models.user import User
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

def register_test_user(client):
    return client.post(
        "/api/v1/auth/register",
        json={
            "email": "analyst@example.com",
            "password": "StrongPassword@123",
            "full_name": "Test Analyst",
        },
    )


def test_register_user_successfully(client, db_session):
    response = client.post(
        "/api/v1/auth/register",
        json={
            "email": "Analyst@example.com",
            "password": "StrongPassword@123",
            "full_name": "Test Analyst",
        },
    )

    assert response.status_code == 201

    data = response.json()

    assert data["email"] == "analyst@example.com"
    assert data["full_name"] == "Test Analyst"
    assert data["is_active"] is True

    # Sensitive information must never appear in the response.
    assert "password_hash" not in data
    assert "password" not in data

    user = db_session.scalar(
        select(User).where(User.email == "analyst@example.com")
    )

    assert user is not None
    assert user.password_hash != "StrongPassword@123"
    assert verify_password(
        "StrongPassword@123",
        user.password_hash,
    )


def test_register_duplicate_email_returns_conflict(client):
    payload = {
        "email": "analyst@example.com",
        "password": "StrongPassword@123",
    }

    first_response = client.post(
        "/api/v1/auth/register",
        json=payload,
    )

    second_response = client.post(
        "/api/v1/auth/register",
        json=payload,
    )

    assert first_response.status_code == 201
    assert second_response.status_code == 409


def test_register_email_case_insensitive(client):
    first_response = client.post(
        "/api/v1/auth/register",
        json={
            "email": "analyst@example.com",
            "password": "StrongPassword@123",
        },
    )

    second_response = client.post(
        "/api/v1/auth/register",
        json={
            "email": "ANALYST@example.com",
            "password": "AnotherPassword@123",
        },
    )

    assert first_response.status_code == 201
    assert second_response.status_code == 409


@pytest.mark.parametrize(
    "payload",
    [
        {
            "email": "not-an-email",
            "password": "StrongPassword@123",
        },
        {
            "email": "analyst@example.com",
            "password": "short",
        },
        {
            "email": "analyst@example.com",
            "password": "",
        },
    ],
)
def test_register_invalid_input_returns_validation_error(
    client,
    payload,
):
    response = client.post(
        "/api/v1/auth/register",
        json=payload,
    )

    assert response.status_code == 422

def test_login_successfully(client):
    register_response = register_test_user(client)
    assert register_response.status_code == 201

    response = client.post(
        "/api/v1/auth/login",
        json={
            "email": "analyst@example.com",
            "password": "StrongPassword@123",
        },
    )

    assert response.status_code == 200

    data = response.json()

    assert data["token_type"] == "bearer"
    assert isinstance(data["access_token"], str)
    assert len(data["access_token"]) > 0
    assert data["expires_in"] == settings.access_token_expire_minutes * 60

    # Verify the actual JWT claims.
    payload = decode_access_token(data["access_token"])

    assert payload["sub"] == register_response.json()["id"]
    assert "iat" in payload
    assert "exp" in payload
    assert payload["exp"] - payload["iat"] == data["expires_in"]

@pytest.mark.parametrize(
    ("email", "password"),
    [
        ("analyst@example.com", "WrongPassword@123"),
        ("unknown@example.com", "StrongPassword@123"),
    ],
)
def test_login_invalid_credentials(client, email, password):
    register_test_user(client)

    response = client.post(
        "/api/v1/auth/login",
        json={
            "email": email,
            "password": password,
        },
    )

    assert response.status_code == 401
    assert response.json()["detail"] == "Invalid email or password."
    assert response.headers["www-authenticate"] == "Bearer"

def test_login_rejects_inactive_user(client, db_session):
    register_response = register_test_user(client)
    assert register_response.status_code == 201

    user = db_session.scalar(
        select(User).where(
            User.email == "analyst@example.com"
        )
    )

    user.is_active = False
    db_session.flush()

    response = client.post(
        "/api/v1/auth/login",
        json={
            "email": "analyst@example.com",
            "password": "StrongPassword@123",
        },
    )

    assert response.status_code == 401
    assert response.json()["detail"] == "Invalid email or password."

def test_login_email_case_insensitive(client):
    register_test_user(client)

    response = client.post(
        "/api/v1/auth/login",
        json={
            "email": "ANALYST@EXAMPLE.COM",
            "password": "StrongPassword@123",
        },
    )

    assert response.status_code == 200
    assert response.json()["token_type"] == "bearer"


def test_get_current_user_successfully(client):
    register_response = register_test_user(client)
    assert register_response.status_code == 201

    user_id = UUID(register_response.json()["id"])
    token = create_access_token(user_id)

    response = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 200
    data = response.json()
    assert data["id"] == str(user_id)
    assert data["email"] == "analyst@example.com"
    assert data["is_active"] is True
    assert "password_hash" not in data


def test_get_current_user_without_token(client):
    response = client.get("/api/v1/auth/me")

    assert response.status_code == 401
    assert response.headers["www-authenticate"] == "Bearer"


def test_get_current_user_with_invalid_token(client):
    response = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": "Bearer invalid.token.value"},
    )

    assert response.status_code == 401
    assert response.headers["www-authenticate"] == "Bearer"


def test_get_current_user_with_expired_token(client):
    register_response = register_test_user(client)
    assert register_response.status_code == 201

    user_id = register_response.json()["id"]
    now = datetime.now(timezone.utc)

    expired_payload = {
        "sub": user_id,
        "iat": now - timedelta(minutes=10),
        "exp": now - timedelta(minutes=5),
    }

    expired_token = jwt.encode(
        expired_payload,
        settings.jwt_secret_key.get_secret_value(),
        algorithm=settings.jwt_algorithm,
    )

    response = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {expired_token}"},
    )

    assert response.status_code == 401


def test_get_current_user_rejects_inactive_user(client, db_session):
    register_response = register_test_user(client)
    assert register_response.status_code == 201

    user_id = UUID(register_response.json()["id"])
    token = create_access_token(user_id)

    user = db_session.get(User, user_id)
    assert user is not None

    user.is_active = False
    db_session.flush()

    response = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 401

def test_get_current_user_rejects_nonexistent_user(client):
    nonexistent_user_id = UUID(
        "00000000-0000-0000-0000-000000000001"
    )
    token = create_access_token(nonexistent_user_id)

    response = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 401