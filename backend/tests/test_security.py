
import pytest

from app.core.security import hash_password, verify_password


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
