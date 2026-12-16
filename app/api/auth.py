"""User authentication: accounts come from the AUTH_USERS environment variable,
sessions are HMAC-signed tokens kept in an HttpOnly cookie.

AUTH_USERS   comma-separated "email:password_hash" entries (see `python -m app.api.auth`).
AUTH_SECRET  secret used to sign session tokens (set it, so sessions survive restarts).

If AUTH_USERS is empty, authentication is disabled (local development).
"""

import base64
import getpass
import hashlib
import hmac
import json
import os
import secrets
import sys
import time
from typing import Dict, Optional

from fastapi import HTTPException, Request
from pydantic import BaseModel

COOKIE_NAME = "optroute_session"
SESSION_SECONDS = 7 * 24 * 3600
MAX_FAILURES = 5
LOCKOUT_SECONDS = 300

_N, _R, _P = 2**14, 8, 1


def _b64e(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()


def _b64d(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, n=_N, r=_R, p=_P, dklen=32)
    return f"scrypt${_N}${_R}${_P}${_b64e(salt)}${_b64e(digest)}"


def verify_password(password: str, stored: str) -> bool:
    try:
        scheme, n, r, p, salt, digest = stored.split("$")
        if scheme != "scrypt":
            return False
        expected = _b64d(digest)
        actual = hashlib.scrypt(
            password.encode(), salt=_b64d(salt), n=int(n), r=int(r), p=int(p), dklen=len(expected)
        )
        return hmac.compare_digest(actual, expected)
    except (ValueError, TypeError):
        return False


def parse_users(raw: str) -> Dict[str, str]:
    users = {}
    for entry in (raw or "").split(","):
        entry = entry.strip()
        if not entry:
            continue
        email, _, stored = entry.partition(":")
        if email and stored:
            users[email.strip().lower()] = stored.strip()
    return users


class LoginRequest(BaseModel):
    email: str
    password: str


class Auth:
    def __init__(self, users: Optional[Dict[str, str]] = None, secret: Optional[str] = None):
        if users is None:
            users = parse_users(os.environ.get("AUTH_USERS", ""))
        self.users = users
        self.secret = (secret or os.environ.get("AUTH_SECRET") or secrets.token_hex(32)).encode()
        self.enabled = bool(users)
        self._failures: Dict[str, list] = {}
        # Verified against when the email is unknown, so timing doesn't reveal which emails exist.
        self._dummy = hash_password(secrets.token_hex(8))

    # ── tokens ──
    def make_token(self, email: str) -> str:
        payload = _b64e(json.dumps({"sub": email, "exp": int(time.time()) + SESSION_SECONDS}).encode())
        sig = _b64e(hmac.new(self.secret, payload.encode(), hashlib.sha256).digest())
        return f"{payload}.{sig}"

    def read_token(self, token: Optional[str]) -> Optional[str]:
        if not token or "." not in token:
            return None
        payload, _, sig = token.partition(".")
        expected = _b64e(hmac.new(self.secret, payload.encode(), hashlib.sha256).digest())
        if not hmac.compare_digest(sig, expected):
            return None
        try:
            data = json.loads(_b64d(payload))
        except ValueError:
            return None
        if data.get("exp", 0) < time.time() or data.get("sub") not in self.users:
            return None
        return data["sub"]

    # ── login with brute-force protection ──
    def _key(self, request: Request, email: str) -> str:
        ip = (request.headers.get("x-forwarded-for") or (request.client.host if request.client else "")).split(",")[0].strip()
        return f"{ip}|{email}"

    def check_login(self, request: Request, email: str, password: str) -> str:
        email = email.strip().lower()
        key = self._key(request, email)
        count, first = self._failures.get(key, (0, 0.0))
        if count >= MAX_FAILURES and time.time() - first < LOCKOUT_SECONDS:
            raise HTTPException(status_code=429, detail="Too many attempts, try again later")
        if time.time() - first >= LOCKOUT_SECONDS:
            count, first = 0, 0.0
        stored = self.users.get(email)
        ok = verify_password(password, stored or self._dummy) and stored is not None
        if not ok:
            self._failures[key] = (count + 1, first or time.time())
            raise HTTPException(status_code=401, detail="Invalid credentials")
        self._failures.pop(key, None)
        return email

    # ── dependency ──
    def current_user(self, request: Request) -> Optional[str]:
        if not self.enabled:
            return None
        email = self.read_token(request.cookies.get(COOKIE_NAME))
        if email is None:
            raise HTTPException(status_code=401, detail="Authentication required")
        return email


def cookie_secure(request: Request) -> bool:
    return request.headers.get("x-forwarded-proto", request.url.scheme) == "https"


def _cli() -> None:
    """python -m app.api.auth you@example.com  -> prints an AUTH_USERS entry."""
    email = sys.argv[1].strip().lower() if len(sys.argv) > 1 else input("Email: ").strip().lower()
    password = getpass.getpass("Password: ")
    if getpass.getpass("Repeat: ") != password or len(password) < 8:
        sys.exit("Passwords differ or are shorter than 8 characters.")
    print(f"{email}:{hash_password(password)}")


if __name__ == "__main__":
    _cli()
