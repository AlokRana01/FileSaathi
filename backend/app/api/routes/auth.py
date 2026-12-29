from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import APIRouter, Body, Depends, HTTPException, Request, Response, status
from sqlalchemy.orm import Session

from app.core.auth import (
    COOKIE_REFRESH,
    clear_auth_cookies,
    create_access_token,
    create_csrf_token,
    create_refresh_token,
    get_current_user,
    hash_password,
    hash_token,
    set_auth_cookies,
    utcnow,
    verify_csrf_if_cookie_auth,
    verify_password,
)
from app.core.config import settings
from app.core.rate_limit import enforce_auth_rate_limit
from app.db.models import RefreshSession, User, UserSetting
from app.db.session import get_db
from app.schemas.auth import AuthResponse, LoginRequest, RefreshRequest, RegisterRequest, UserOut

router = APIRouter(prefix="/auth", tags=["Authentication"])


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def _issue_session_response(db: Session, response: Response, user: User) -> AuthResponse:
    raw_refresh, refresh_hash = create_refresh_token()
    session_row = RefreshSession(
        user_id=user.id,
        token_hash=refresh_hash,
        expires_at=utcnow() + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS),
    )
    db.add(session_row)
    db.commit()
    db.refresh(user)

    access_token = create_access_token(user)
    csrf_token = create_csrf_token()
    set_auth_cookies(response, access_token, raw_refresh, csrf_token)
    return AuthResponse(
        user=UserOut.model_validate(user),
        access_token=access_token,
        refresh_token=raw_refresh,
        csrf_token=csrf_token,
    )


@router.post("/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED, dependencies=[Depends(enforce_auth_rate_limit)])
def register(req: RegisterRequest, response: Response, db: Session = Depends(get_db)) -> AuthResponse:
    email_norm = str(req.email).lower().strip()
    existing = db.query(User).filter(User.email == email_norm).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    user = User(
        email=email_norm,
        display_name=req.display_name,
        password_hash=hash_password(req.password),
        role="user",
        is_active=True,
    )
    db.add(user)
    db.flush()
    db.add(UserSetting(user_id=user.id))
    return _issue_session_response(db, response, user)


@router.post("/login", response_model=AuthResponse, dependencies=[Depends(enforce_auth_rate_limit)])
def login(req: LoginRequest, response: Response, db: Session = Depends(get_db)) -> AuthResponse:
    email_norm = str(req.email).lower().strip()
    user = db.query(User).filter(User.email == email_norm).first()
    ok = verify_password(req.password, user.password_hash if user else "")
    if not user or not ok or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return _issue_session_response(db, response, user)


@router.post("/refresh", response_model=AuthResponse, dependencies=[Depends(enforce_auth_rate_limit)])
def refresh(
    request: Request,
    response: Response,
    body: Optional[RefreshRequest] = Body(default=None),
    db: Session = Depends(get_db),
) -> AuthResponse:
    raw_token = body.refresh_token if body and body.refresh_token else request.cookies.get(COOKIE_REFRESH)
    used_cookie = not (body and body.refresh_token) and bool(request.cookies.get(COOKIE_REFRESH))
    verify_csrf_if_cookie_auth(request, used_cookie=used_cookie)

    if not raw_token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Refresh token required.")

    tok_hash = hash_token(raw_token)
    sess = db.query(RefreshSession).filter(RefreshSession.token_hash == tok_hash).first()
    now = utcnow()
    if not sess or sess.revoked_at is not None or _ensure_utc(sess.expires_at) <= now:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired refresh session.")

    user = db.get(User, sess.user_id)
    if not user or not user.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User account unavailable.")

    # Rotate refresh token cleanly
    sess.revoked_at = now
    return _issue_session_response(db, response, user)


@router.post("/logout")
def logout(
    request: Request,
    response: Response,
    body: Optional[RefreshRequest] = Body(default=None),
    logout_all: bool = False,
    db: Session = Depends(get_db),
) -> dict:
    raw_token = body.refresh_token if body and body.refresh_token else request.cookies.get(COOKIE_REFRESH)
    used_cookie = not (body and body.refresh_token) and bool(request.cookies.get(COOKIE_REFRESH))
    verify_csrf_if_cookie_auth(request, used_cookie=used_cookie)
    if raw_token:
        sess = db.query(RefreshSession).filter(RefreshSession.token_hash == hash_token(raw_token)).first()
        if sess:
            now = utcnow()
            sess.revoked_at = now
            if logout_all:
                user = db.get(User, sess.user_id)
                if user:
                    user.token_version += 1
                    db.query(RefreshSession).filter(
                        RefreshSession.user_id == user.id,
                        RefreshSession.revoked_at.is_(None),
                    ).update({"revoked_at": now})
            db.commit()
    clear_auth_cookies(response)
    return {"logged_out": True}


@router.get("/me", response_model=UserOut)
def me(current_user: User = Depends(get_current_user)) -> UserOut:
    return UserOut.model_validate(current_user)
