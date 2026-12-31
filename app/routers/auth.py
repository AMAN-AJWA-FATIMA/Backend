from datetime import UTC, datetime

from fastapi import APIRouter, Cookie, Depends, HTTPException, Request, Response, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.core.security import (
    create_access_token,
    create_refresh_token,
    hash_password,
    hash_refresh_token,
    verify_password,
)
from app.dependencies.authentication import get_current_user
from app.models.family import ParentProfile
from app.models.refresh_token import RefreshToken
from app.models.user import User
from app.schemas.auth import (
    LoginRequest,
    LogoutRequest,
    RefreshRequest,
    RegisterRequest,
    TokenResponse,
    UserProfile,
)

router = APIRouter(prefix="/auth", tags=["Authentication"])


REFRESH_COOKIE = "tutor_refresh"


def set_refresh_cookie(response: Response, request: Request, token: str) -> None:
    response.set_cookie(
        key=REFRESH_COOKIE,
        value=token,
        max_age=settings.refresh_token_expire_days * 86400,
        path="/auth",
        secure=request.url.scheme == "https",
        httponly=True,
        samesite="lax",
    )


def clear_refresh_cookie(response: Response, request: Request) -> None:
    response.delete_cookie(
        key=REFRESH_COOKIE,
        path="/auth",
        secure=request.url.scheme == "https",
        httponly=True,
        samesite="lax",
    )


def issue_tokens(
    db: Session, user: User, response: Response, request: Request
) -> TokenResponse:
    access_token, access_expires = create_access_token(user.id)
    raw_refresh, refresh_digest, refresh_expires = create_refresh_token()
    db.add(
        RefreshToken(
            user_id=user.id,
            token_hash=refresh_digest,
            expires_at=refresh_expires,
        )
    )
    db.commit()
    set_refresh_cookie(response, request, raw_refresh)
    return TokenResponse(
        access_token=access_token,
        expires_in=access_expires,
        refresh_expires_in=settings.refresh_token_expire_days * 86400,
    )


@router.post(
    "/register",
    response_model=UserProfile,
    status_code=status.HTTP_201_CREATED,
)
def register(
    payload: RegisterRequest,
    db: Session = Depends(get_db),
) -> UserProfile:
    existing_user = db.scalar(
        select(User).where(func.lower(User.email) == str(payload.email).lower())
    )
    if existing_user:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    user = User(
        full_name=payload.full_name,
        email=str(payload.email),
        password_hash=hash_password(payload.password),
        role=payload.role,
    )
    db.add(user)
    try:
        db.flush()
        if payload.role == "parent":
            db.add(
                ParentProfile(
                    user_id=user.id,
                    name=user.full_name,
                    phone=None,
                )
            )
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        ) from None
    db.refresh(user)
    return user


@router.post("/login", response_model=TokenResponse)
def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> TokenResponse:
    user = db.scalar(
        select(User).where(func.lower(User.email) == str(payload.email).lower())
    )
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password.",
        )
    return issue_tokens(db, user, response, request)


@router.post("/refresh", response_model=TokenResponse)
def refresh(
    request: Request,
    response: Response,
    payload: RefreshRequest | None = None,
    refresh_cookie: str | None = Cookie(default=None, alias=REFRESH_COOKIE),
    db: Session = Depends(get_db),
) -> TokenResponse:
    # Retain JSON support for older clients; the web app uses only the cookie.
    raw_token = (payload.refresh_token if payload else None) or refresh_cookie
    if not raw_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token is missing.",
        )

    digest = hash_refresh_token(raw_token)
    stored_token = db.scalar(
        select(RefreshToken).where(RefreshToken.token_hash == digest).with_for_update()
    )
    now = datetime.now(UTC)

    if stored_token is None or stored_token.revoked_at is not None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token is invalid or revoked.",
        )

    expires_at = stored_token.expires_at
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=UTC)
    if expires_at <= now:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token has expired.",
        )

    user = db.get(User, stored_token.user_id)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token is invalid.",
        )

    stored_token.revoked_at = now
    access_token, access_expires = create_access_token(user.id)
    raw_refresh, refresh_digest, refresh_expires = create_refresh_token()
    db.add(
        RefreshToken(
            user_id=user.id,
            token_hash=refresh_digest,
            expires_at=refresh_expires,
        )
    )
    db.commit()
    set_refresh_cookie(response, request, raw_refresh)

    return TokenResponse(
        access_token=access_token,
        expires_in=access_expires,
        refresh_expires_in=settings.refresh_token_expire_days * 86400,
    )


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(
    request: Request,
    response: Response,
    payload: LogoutRequest | None = None,
    refresh_cookie: str | None = Cookie(default=None, alias=REFRESH_COOKIE),
    db: Session = Depends(get_db),
) -> Response:
    raw_token = (payload.refresh_token if payload else None) or refresh_cookie
    if raw_token:
        digest = hash_refresh_token(raw_token)
        stored_token = db.scalar(
            select(RefreshToken).where(RefreshToken.token_hash == digest)
        )
        if stored_token is not None and stored_token.revoked_at is None:
            stored_token.revoked_at = datetime.now(UTC)
            db.commit()
    clear_refresh_cookie(response, request)
    response.status_code = status.HTTP_204_NO_CONTENT
    return response


@router.get("/me", response_model=UserProfile)
def get_me(
    current_user: User = Depends(get_current_user),
) -> UserProfile:
    return current_user
