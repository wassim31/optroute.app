from fastapi.testclient import TestClient

from app.api.auth import Auth, hash_password, parse_users, verify_password
from app.api.main import create_app

PASSWORD = "correct horse battery"


def _client(enabled=True):
    users = {"boss@example.com": hash_password(PASSWORD)} if enabled else {}
    return TestClient(create_app(auth=Auth(users=users, secret="test-secret")))


def test_password_hash_roundtrip():
    stored = hash_password("s3cret-pass")
    assert verify_password("s3cret-pass", stored)
    assert not verify_password("other", stored)
    assert not verify_password("s3cret-pass", "garbage")


def test_parse_users():
    stored = hash_password("x")
    assert parse_users(f"A@b.com:{stored}, c@d.com:{stored}") == {"a@b.com": stored, "c@d.com": stored}
    assert parse_users("") == {}


def test_auth_disabled_when_no_users():
    client = _client(enabled=False)
    assert client.get("/config").status_code == 200
    assert client.get("/auth/me").json() == {"email": None, "authRequired": False}


def test_protected_routes_require_login():
    client = _client()
    assert client.get("/config").status_code == 401
    assert client.post("/optimize", json={}).status_code == 401
    assert client.post("/addresses/validate", json={}).status_code == 401
    assert client.get("/auth/me").status_code == 401


def test_login_logout_flow():
    client = _client()
    assert client.post("/auth/login", json={"email": "boss@example.com", "password": "nope"}).status_code == 401
    assert client.post("/auth/login", json={"email": "ghost@example.com", "password": PASSWORD}).status_code == 401

    res = client.post("/auth/login", json={"email": " Boss@Example.com ", "password": PASSWORD})
    assert res.status_code == 200
    assert "httponly" in res.headers["set-cookie"].lower()
    assert client.get("/config").status_code == 200
    assert client.get("/auth/me").json()["email"] == "boss@example.com"

    client.post("/auth/logout")
    assert client.get("/config").status_code == 401


def test_tampered_and_expired_tokens_rejected():
    auth = Auth(users={"boss@example.com": hash_password(PASSWORD)}, secret="s")
    token = auth.make_token("boss@example.com")
    assert auth.read_token(token) == "boss@example.com"
    assert auth.read_token(token[:-2] + "xx") is None
    assert auth.read_token("a." + token.split(".")[1]) is None
    other = Auth(users=auth.users, secret="different")
    assert other.read_token(token) is None
    import app.api.auth as mod
    real = mod.time.time
    mod.time.time = lambda: real() + mod.SESSION_SECONDS + 10
    try:
        assert auth.read_token(token) is None
    finally:
        mod.time.time = real


def test_login_is_rate_limited():
    client = _client()
    for _ in range(5):
        assert client.post("/auth/login", json={"email": "boss@example.com", "password": "bad"}).status_code == 401
    assert client.post("/auth/login", json={"email": "boss@example.com", "password": PASSWORD}).status_code == 429
