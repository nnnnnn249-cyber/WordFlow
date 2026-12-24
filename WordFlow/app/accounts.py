import hashlib
import hmac
import os
import secrets
from datetime import UTC, datetime, timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .database import get_db
from .imports import add_starter
from .models import Login, User
from .schemas import Credentials

router = APIRouter(prefix="/api", tags=["Пользователи"])
Db = Annotated[Session, Depends(get_db)]
COOKIE = "wf_session"
LIFETIME = timedelta(days=90)


def password_hash(password: str, salt: str) -> str:
    key = hashlib.scrypt(
        password.encode(),
        salt=bytes.fromhex(salt),
        n=2**15,
        r=8,
        p=3,
        maxmem=64 * 1024**2,
    )
    return salt + ":" + key.hex()


def digest(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def now() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


def find_user(request: Request, db: Db) -> User | None:
    token = request.cookies.get(COOKIE, "")
    login = db.get(Login, digest(token))
    if login and login.expires > now():
        return db.get(User, login.user_id)
    return None


def current_user(request: Request, db: Db) -> User:
    user = find_user(request, db)
    if not user:
        raise HTTPException(401, "Войдите в профиль ещё раз.")
    return user


Account = Annotated[User, Depends(current_user)]


def end_login(request: Request, db: Db):
    key = digest(request.cookies.get(COOKIE, ""))
    db.execute(delete(Login).where(Login.digest == key))


def begin_login(user: User, request: Request, response: Response, db: Db):
    token = secrets.token_urlsafe(32)
    end_login(request, db)
    db.execute(delete(Login).where(Login.expires < now()))
    db.add(
        Login(digest=digest(token), user_id=user.id, expires=now() + LIFETIME)
    )
    db.commit()
    response.set_cookie(
        COOKIE,
        token,
        httponly=True,
        samesite="lax",
        secure=os.getenv("SECURE_COOKIE") == "1",
        max_age=int(LIFETIME.total_seconds()),
    )
    return {"ok": True}


@router.post("/guest")
def guest(request: Request, response: Response, db: Db):
    if find_user(request, db):
        return {"ok": True}
    user = User()
    db.add(user)
    db.flush()
    add_starter(db, user.id)
    return begin_login(user, request, response, db)


@router.post("/register")
def register(data: Credentials, request: Request, response: Response, db: Db):
    previous = find_user(request, db)
    if previous and previous.name:
        raise HTTPException(409, "Сначала выйдите из профиля.")
    user = previous or User()
    user.name = data.name
    user.password_hash = password_hash(data.password, secrets.token_hex(16))
    db.add(user)
    try:
        db.flush()
    except IntegrityError as error:
        raise HTTPException(409, "Логин уже занят.") from error
    if data.starter:
        add_starter(db, user.id)
    return begin_login(user, request, response, db)


@router.post("/login")
def login(data: Credentials, request: Request, response: Response, db: Db):
    user = db.scalar(select(User).where(User.name == data.name))
    saved = user.password_hash if user else ""
    salt = saved.split(":")[0] if saved else secrets.token_hex(16)
    if not hmac.compare_digest(password_hash(data.password, salt), saved):
        raise HTTPException(401, "Неверный логин или пароль.")
    return begin_login(user, request, response, db)


@router.post("/logout")
def logout(request: Request, response: Response, db: Db):
    end_login(request, db)
    db.commit()
    response.delete_cookie(COOKIE)
    return {"ok": True}
