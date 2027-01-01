from datetime import date, datetime, timedelta, timezone
from uuid import uuid4

import pytest

from app.models.curriculum import Grade
from app.models.family import FamilyInvite, ParentProfile, StudentProfile
from app.models.user import User
from app.routers.family import digest_code


def register_and_login(client, email, password="StrongPass123!"):
    response = client.post(
        "/auth/register",
        json={"full_name": email.split("@")[0], "email": email, "password": password},
    )
    assert response.status_code in (201, 200), response.text
    response = client.post("/auth/login", json={"email": email, "password": password})
    assert response.status_code == 200, response.text
    return response.json()["access_token"]


def auth(token):
    return {"Authorization": f"Bearer {token}"}


def create_parent_account(client, db_session, email):
    token = register_and_login(client, email)
    user = db_session.query(User).filter_by(email=email).one()
    user.role = "parent"
    db_session.add(ParentProfile(user_id=user.id, name="Test Parent", phone=None))
    db_session.commit()
    # Registration token contains student role, so re-login to obtain
    # the updated role token.
    token = client.post(
        "/auth/login", json={"email": email, "password": "StrongPass123!"}
    ).json()["access_token"]
    return user.id, token


def create_student_profile(client, db_session, email, grade_id, dob=date(2012, 1, 1)):
    token = register_and_login(client, email)
    user = db_session.query(User).filter_by(email=email).one()
    response = client.post(
        "/profiles/student",
        headers=auth(token),
        json={
            "name": "Student Name",
            "grade_id": str(grade_id),
            "school": "Test School",
            "exam_date": "2027-03-01",
            "preferred_language": "Urdu",
            "date_of_birth": dob.isoformat() if dob else None,
        },
    )
    assert response.status_code == 201, response.text
    return user.id, token


def create_grade(db_session):
    grade = Grade(name="Test Grade")
    db_session.add(grade)
    db_session.commit()
    db_session.refresh(grade)
    return grade.id


def test_parent_can_link_student_and_read_profile(client, db_session):
    grade_id = create_grade(db_session)
    student_id, student_token = create_student_profile(
        client, db_session, "student1@example.com", grade_id
    )
    parent_id, parent_token = create_parent_account(
        client, db_session, "parent1@example.com"
    )

    invite = client.post("/family/invites", headers=auth(student_token))
    assert invite.status_code == 201, invite.text
    code = invite.json()["code"]
    assert len(code) == 6

    linked = client.post(
        "/family/link", headers=auth(parent_token), json={"code": code}
    )
    assert linked.status_code == 201, linked.text
    assert linked.json()["parent_id"] == parent_id
    assert linked.json()["student_id"] == student_id

    read = client.get(f"/family/children/{student_id}", headers=auth(parent_token))
    assert read.status_code == 200
    assert read.json()["name"] == "Student Name"


def test_unlinked_parent_cannot_read_student(client, db_session):
    grade_id = create_grade(db_session)
    student_id, _ = create_student_profile(
        client, db_session, "student2@example.com", grade_id
    )
    _, parent_token = create_parent_account(client, db_session, "parent2@example.com")
    response = client.get(f"/family/children/{student_id}", headers=auth(parent_token))
    assert response.status_code == 403


def test_expired_invite_rejected(client, db_session):
    grade_id = create_grade(db_session)
    student_id, student_token = create_student_profile(
        client, db_session, "student3@example.com", grade_id
    )
    _, parent_token = create_parent_account(client, db_session, "parent3@example.com")
    invite_response = client.post("/family/invites", headers=auth(student_token))
    code = invite_response.json()["code"]
    invite = (
        db_session.query(FamilyInvite).filter_by(code_digest=digest_code(code)).one()
    )
    invite.expires_at = datetime.now(timezone.utc) - timedelta(seconds=1)
    db_session.commit()
    response = client.post(
        "/family/link", headers=auth(parent_token), json={"code": code}
    )
    assert response.status_code == 400


def test_parent_consent_timestamp_saved(client, db_session):
    grade_id = create_grade(db_session)
    student_id, student_token = create_student_profile(
        client, db_session, "student4@example.com", grade_id
    )
    _, parent_token = create_parent_account(client, db_session, "parent4@example.com")
    code = client.post("/family/invites", headers=auth(student_token)).json()["code"]
    assert (
        client.post(
            "/family/link", headers=auth(parent_token), json={"code": code}
        ).status_code
        == 201
    )
    consent = client.post(
        f"/family/children/{student_id}/consent",
        headers=auth(parent_token),
        json={"consent_given": True},
    )
    assert consent.status_code == 200, consent.text
    profile = db_session.get(StudentProfile, student_id)
    assert profile.parent_consent_given is True
    assert profile.parent_consent_date is not None
    assert profile.consent_parent_id is not None


def test_invite_code_is_single_use(client, db_session):
    grade_id = create_grade(db_session)
    _, student_token = create_student_profile(
        client, db_session, "student5@example.com", grade_id
    )
    _, parent_token = create_parent_account(client, db_session, "parent5@example.com")
    code = client.post("/family/invites", headers=auth(student_token)).json()["code"]
    first = client.post("/family/link", headers=auth(parent_token), json={"code": code})
    assert first.status_code == 201
    second = client.post(
        "/family/link", headers=auth(parent_token), json={"code": code}
    )
    assert second.status_code == 400


def test_student_cannot_change_assigned_grade(client, db_session):
    from uuid import uuid4

    first_grade_id = create_grade(db_session)
    other_grade = Grade(name=f"Other Grade {uuid4()}")
    db_session.add(other_grade)
    db_session.commit()
    db_session.refresh(other_grade)

    _, token = create_student_profile(
        client, db_session, "grade-change-student@example.com", first_grade_id
    )
    response = client.patch(
        "/profiles/student/me",
        headers=auth(token),
        json={"grade_id": str(other_grade.id)},
    )

    assert response.status_code == 403


def test_family_link_rate_limit(client, db_session):
    _, parent_token = create_parent_account(
        client, db_session, "rate-limit-parent@example.com"
    )

    headers = auth(parent_token)

    for _ in range(5):
        response = client.post(
            "/family/link",
            headers=headers,
            json={"code": "ABC234"},
        )
        assert response.status_code == 400

    response = client.post(
        "/family/link",
        headers=headers,
        json={"code": "ABC234"},
    )

    assert response.status_code == 429
    assert response.headers["retry-after"] == "60"


def test_student_profile_creation_rejects_null_name(client, db_session):
    grade_id = create_grade(db_session)
    token = register_and_login(client, "null-name-student@example.com")

    response = client.post(
        "/profiles/student",
        headers=auth(token),
        json={"name": None, "grade_id": str(grade_id)},
    )

    assert response.status_code == 422


@pytest.mark.parametrize("name", ["", "   "])
def test_student_profile_creation_rejects_empty_name(client, db_session, name):
    grade_id = create_grade(db_session)
    token = register_and_login(
        client,
        f"empty-name-{uuid4()}@example.com",
    )

    response = client.post(
        "/profiles/student",
        headers=auth(token),
        json={"name": name, "grade_id": str(grade_id)},
    )

    assert response.status_code == 422


def test_parent_cannot_grant_consent_to_adult_student(client, db_session):
    grade_id = create_grade(db_session)
    student_id, _ = create_student_profile(
        client,
        db_session,
        "adult-student@example.com",
        grade_id,
        dob=date(2000, 1, 1),
    )
    parent_id, parent_token = create_parent_account(
        client, db_session, "adult-student-parent@example.com"
    )

    invite = client.post(
        "/family/invites",
        headers=auth(
            client.post(
                "/auth/login",
                json={
                    "email": "adult-student@example.com",
                    "password": "StrongPass123!",
                },
            ).json()["access_token"]
        ),
    )
    assert invite.status_code == 201, invite.text

    linked = client.post(
        "/family/link",
        headers=auth(parent_token),
        json={"code": invite.json()["code"]},
    )
    assert linked.status_code == 201, linked.text

    response = client.post(
        f"/family/children/{student_id}/consent",
        headers=auth(parent_token),
        json={"consent_given": True},
    )
    assert response.status_code == 400
    assert "only required for students under 18" in response.json()["detail"]

    profile = db_session.get(StudentProfile, student_id)
    assert profile.parent_consent_given is False
    assert profile.parent_consent_date is None
    assert profile.consent_parent_id is None


def test_parent_cannot_grant_consent_without_student_date_of_birth(client, db_session):
    grade_id = create_grade(db_session)
    student_id, _ = create_student_profile(
        client, db_session, "no-dob-student@example.com", grade_id, dob=None
    )
    _, parent_token = create_parent_account(
        client, db_session, "no-dob-parent@example.com"
    )

    student_token = client.post(
        "/auth/login",
        json={
            "email": "no-dob-student@example.com",
            "password": "StrongPass123!",
        },
    ).json()["access_token"]

    invite = client.post("/family/invites", headers=auth(student_token))
    assert invite.status_code == 201, invite.text

    linked = client.post(
        "/family/link",
        headers=auth(parent_token),
        json={"code": invite.json()["code"]},
    )
    assert linked.status_code == 201, linked.text

    response = client.post(
        f"/family/children/{student_id}/consent",
        headers=auth(parent_token),
        json={"consent_given": True},
    )
    assert response.status_code == 400
    assert "date of birth is required" in response.json()["detail"]

    profile = db_session.get(StudentProfile, student_id)
    assert profile.parent_consent_given is False
    assert profile.parent_consent_date is None
    assert profile.consent_parent_id is None


def test_parent_can_revoke_consent_and_cannot_revoke_another_parents_consent(
    client, db_session
):
    grade_id = create_grade(db_session)
    student_id, student_token = create_student_profile(
        client, db_session, "revoke-student@example.com", grade_id
    )
    parent_id, parent_token = create_parent_account(
        client, db_session, "revoke-parent@example.com"
    )
    _, other_parent_token = create_parent_account(
        client, db_session, "other-revoke-parent@example.com"
    )

    invite = client.post("/family/invites", headers=auth(student_token))
    assert invite.status_code == 201, invite.text

    linked = client.post(
        "/family/link",
        headers=auth(parent_token),
        json={"code": invite.json()["code"]},
    )
    assert linked.status_code == 201, linked.text

    granted = client.post(
        f"/family/children/{student_id}/consent",
        headers=auth(parent_token),
        json={"consent_given": True},
    )
    assert granted.status_code == 200, granted.text
    assert granted.json()["consent_parent_id"] == parent_id

    denied = client.post(
        f"/family/children/{student_id}/consent/revoke",
        headers=auth(other_parent_token),
    )
    assert denied.status_code == 403

    revoked = client.post(
        f"/family/children/{student_id}/consent/revoke",
        headers=auth(parent_token),
    )
    assert revoked.status_code == 200, revoked.text
    assert revoked.json()["consent_given"] is False

    profile = db_session.get(StudentProfile, student_id)
    assert profile.parent_consent_given is False
    assert profile.parent_consent_date is None
    assert profile.consent_parent_id is None


def test_legacy_parent_without_profile_gets_profile_created(client, db_session):
    email = "legacy.parent@example.com"
    register_and_login(client, email)

    user = db_session.query(User).filter_by(email=email).one()
    user.role = "parent"
    db_session.commit()

    # Obtain a token after the role change. This account intentionally has
    # no ParentProfile, simulating an account created by the older frontend.
    token = client.post(
        "/auth/login",
        json={"email": email, "password": "StrongPass123!"},
    ).json()["access_token"]

    first = client.get("/profiles/parent/me", headers=auth(token))
    assert first.status_code == 200, first.text
    assert first.json()["name"] == user.full_name
    assert first.json()["phone"] is None

    second = client.get("/profiles/parent/me", headers=auth(token))
    assert second.status_code == 200, second.text
    assert second.json() == first.json()

    profiles = (
        db_session.query(ParentProfile).filter(ParentProfile.user_id == user.id).all()
    )
    assert len(profiles) == 1


def test_legacy_parent_profile_is_created_once(client, db_session):
    email = f"legacy-parent-{uuid4()}@example.com"
    register_and_login(client, email)

    user = db_session.query(User).filter_by(email=email).one()
    user.role = "parent"
    db_session.commit()

    # Simulate a legacy parent account created before automatic profiles.
    assert db_session.get(ParentProfile, user.id) is None

    login = client.post(
        "/auth/login",
        json={"email": email, "password": "StrongPass123!"},
    )
    assert login.status_code == 200, login.text
    headers = auth(login.json()["access_token"])

    first_response = client.get("/profiles/parent/me", headers=headers)
    assert first_response.status_code == 200, first_response.text
    assert first_response.json()["name"] == user.full_name
    assert first_response.json()["phone"] is None

    profile = db_session.get(ParentProfile, user.id)
    assert profile is not None
    assert profile.name == user.full_name
    assert profile.phone is None

    second_response = client.get("/profiles/parent/me", headers=headers)
    assert second_response.status_code == 200, second_response.text
    assert second_response.json() == first_response.json()

    profiles = db_session.query(ParentProfile).filter_by(user_id=user.id).all()
    assert len(profiles) == 1
