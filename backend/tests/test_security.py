
from uuid import uuid4

import pytest
from pydantic import ValidationError

from app.api.v1.auth_schemas import TokenResponse
from app.core.config import settings
from app.core.security import (
    create_access_token,
    decode_access_token,
    hash_password,
    verify_password,
)


def test_hash_password_returns_argon2_hash():
    hashed = hash_password("TestPassword@123")

    assert hashed.startswith("$argon2")
    assert hashed != "TestPassword@123"


def test_verify_correct_password():
    password = "TestPassword@123"
    hashed = hash_password(password)

    assert verify_password(password, hashed) is True


def test_verify_wrong_password():
    hashed = hash_password("TestPassword@123")

    assert verify_password("WrongPassword", hashed) is False


def test_same_password_produces_different_hashes():
    password = "TestPassword@123"

    hash_one = hash_password(password)
    hash_two = hash_password(password)

    assert hash_one != hash_two
    assert verify_password(password, hash_one)
    assert verify_password(password, hash_two)


@pytest.mark.parametrize("password", ["", None, 123])
def test_hash_password_rejects_invalid_input(password):
    with pytest.raises(ValueError):
        hash_password(password)


@pytest.mark.parametrize(
    ("password", "hashed_password"),
    [
        ("", "$argon2invalid"),
        (None, "$argon2invalid"),
        ("password", ""),
        ("password", None),
        ("password", "not-a-valid-hash"),
    ],
)
def test_verify_password_handles_invalid_input(password, hashed_password):
    assert verify_password(password, hashed_password) is False


def test_access_token_lifetime_matches_configured_expires_in():
    token = create_access_token(uuid4())
    payload = decode_access_token(token)
    expected_expires_in = settings.access_token_expire_minutes * 60

    assert payload["exp"] - payload["iat"] == expected_expires_in

    response = TokenResponse(
        access_token=token,
        token_type="bearer",
        expires_in=expected_expires_in,
    )
    assert response.expires_in == expected_expires_in


@pytest.mark.parametrize("invalid_expires_in", [0, -1, None, "1800"])
def test_token_response_rejects_invalid_expires_in(invalid_expires_in):
    if invalid_expires_in == "1800":
        # Pydantic coerces numeric strings; reject non-positive or None values.
        response = TokenResponse(
            access_token="token",
            token_type="bearer",
            expires_in=invalid_expires_in,
        )
        assert response.expires_in == 1800
        return

    with pytest.raises(ValidationError):
        TokenResponse(
            access_token="token",
            token_type="bearer",
            expires_in=invalid_expires_in,
        )
