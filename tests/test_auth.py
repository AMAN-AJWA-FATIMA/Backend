from datetime import UTC, datetime, timedelta

import jwt
from fastapi.testclient import TestClient

from app.core.config import settings
from app.main import app


def register_user(client, role="student"):
    response = client.post(
        "/auth/register",
        json={
            "full_name": "Test Account",
            "email": f"{role}.account@example.com",
            "password": "StrongPassword123!",
            "role": role,
        },
    )
    assert response.status_code == 201
    return response.json()


def login_user(client, email="student.account@example.com"):
    return client.post(
        "/auth/login",
        json={"email": email, "password": "StrongPassword123!"},
    )


def test_register_and_login(client):
    register_user(client)
    response = login_user(client)
    assert response.status_code == 200
    data = response.json()
    assert data["token_type"] == "bearer"
    assert data["expires_in"] == 900
    assert data["refresh_expires_in"] == 14 * 86400
    assert data["access_token"]
    assert "refresh_token" not in data
    cookie = response.headers["set-cookie"]
    assert "tutor_refresh=" in cookie
    assert "httponly" in cookie.lower()
    assert "samesite=lax" in cookie.lower()
    assert "path=/auth" in cookie.lower()


def test_wrong_password_is_rejected(client):
    register_user(client)
    response = client.post(
        "/auth/login",
        json={
            "email": "student.account@example.com",
            "password": "IncorrectPassword123!",
        },
    )
    assert response.status_code == 401


def test_me_returns_authenticated_user(client):
    register_user(client)
    tokens = login_user(client).json()
    response = client.get(
        "/auth/me",
        headers={"Authorization": f"Bearer {tokens['access_token']}"},
    )
    assert response.status_code == 200
    assert response.json()["role"] == "student"


def test_expired_access_token_is_rejected(client):
    register_user(client)
    expired_token = jwt.encode(
        {
            "sub": "1",
            "iat": datetime.now(UTC) - timedelta(minutes=20),
            "exp": datetime.now(UTC) - timedelta(minutes=1),
            "type": "access",
        },
        settings.jwt_secret_key.get_secret_value(),
        algorithm="HS256",
    )
    response = client.get(
        "/auth/me",
        headers={"Authorization": f"Bearer {expired_token}"},
    )
    assert response.status_code == 401


def test_refresh_rotation_and_logout_revoke_token(client):
    register_user(client)
    login_response = login_user(client)
    assert login_response.status_code == 200
    initial_cookie = client.cookies.get("tutor_refresh")
    assert initial_cookie

    refreshed_response = client.post("/auth/refresh")
    assert refreshed_response.status_code == 200
    rotated = refreshed_response.json()
    rotated_cookie = client.cookies.get("tutor_refresh")
    assert rotated_cookie and rotated_cookie != initial_cookie
    assert "refresh_token" not in rotated

    old_token_response = client.post(
        "/auth/refresh",
        json={"refresh_token": initial_cookie},
    )
    assert old_token_response.status_code == 401

    logout_response = client.post("/auth/logout")
    assert logout_response.status_code == 204
    assert client.cookies.get("tutor_refresh") is None

    revoked_response = client.post(
        "/auth/refresh",
        json={"refresh_token": rotated_cookie},
    )
    assert revoked_response.status_code == 401


def test_student_cannot_access_admin_endpoint(client):
    register_user(client, role="student")
    tokens = login_user(client).json()
    response = client.get(
        "/admin/dashboard",
        headers={"Authorization": f"Bearer {tokens['access_token']}"},
    )
    assert response.status_code == 403


def test_public_registration_creates_parent(client):
    registered = register_user(client, role="parent")
    assert registered["role"] == "parent"

    tokens = login_user(client, "parent.account@example.com").json()
    response = client.get(
        "/parent/dashboard",
        headers={"Authorization": f"Bearer {tokens['access_token']}"},
    )
    assert response.status_code == 200

    profile = client.get(
        "/profiles/parent/me",
        headers={"Authorization": f"Bearer {tokens['access_token']}"},
    )
    assert profile.status_code == 200, profile.text
    assert profile.json()["name"] == registered["full_name"]
    assert profile.json()["phone"] is None


def test_public_registration_cannot_create_admin(client):
    response = client.post(
        "/auth/register",
        json={
            "full_name": "Attempted Admin",
            "email": "attacker@example.com",
            "password": "StrongPassword123!",
            "role": "admin",
        },
    )
    assert response.status_code == 422


def test_email_registration_and_login_are_case_insensitive(client):
    response = client.post(
        "/auth/register",
        json={
            "full_name": "Case Test",
            "email": "CaseTest@example.com",
            "password": "StrongPassword123!",
            "role": "student",
        },
    )
    assert response.status_code == 201

    login = client.post(
        "/auth/login",
        json={
            "email": "CASETEST@EXAMPLE.COM",
            "password": "StrongPassword123!",
        },
    )
    assert login.status_code == 200


def test_duplicate_email_with_different_case_is_rejected(client):
    register_user(client)

    response = client.post(
        "/auth/register",
        json={
            "full_name": "Duplicate Account",
            "email": "STUDENT.ACCOUNT@EXAMPLE.COM",
            "password": "StrongPassword123!",
            "role": "student",
        },
    )
    assert response.status_code == 409


def test_login_rate_limit(client):
    register_user(client)

    for _ in range(5):
        response = client.post(
            "/auth/login",
            json={
                "email": "student.account@example.com",
                "password": "IncorrectPassword123!",
            },
        )
        assert response.status_code == 401

    response = client.post(
        "/auth/login",
        json={
            "email": "student.account@example.com",
            "password": "IncorrectPassword123!",
        },
    )
    assert response.status_code == 429
    assert response.headers["retry-after"] == "60"


def test_refresh_cookie_is_secure_over_https(client):
    with TestClient(app, base_url="https://testserver") as https_client:
        register_user(https_client)
        login_response = login_user(https_client)

        assert login_response.status_code == 200
        cookie = login_response.headers["set-cookie"].lower()

        assert "tutor_refresh=" in cookie
        assert "; secure" in cookie
        assert "httponly" in cookie
        assert "samesite=lax" in cookie
        assert "path=/auth" in cookie

        logout_response = https_client.post("/auth/logout")
        assert logout_response.status_code == 204

        clear_cookie = logout_response.headers["set-cookie"].lower()
        assert "tutor_refresh=" in clear_cookie
        assert "; secure" in clear_cookie
        assert "path=/auth" in clear_cookie
