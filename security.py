"""Persistent server-side sessions and RFC 6238 TOTP. No commercial data."""
import base64
import hashlib
import hmac
import re
import secrets
import struct
import sqlite3
import threading
from contextlib import contextmanager

ABSOLUTE = 8 * 3600
IDLE = 30 * 60
WINDOW = 300
SCHEMA = (
    "CREATE TABLE IF NOT EXISTS auth_sessions (token_hash TEXT PRIMARY KEY, expires BIGINT NOT NULL, idle_until BIGINT NOT NULL)",
    "CREATE TABLE IF NOT EXISTS auth_limits (scope TEXT PRIMARY KEY, window_start BIGINT NOT NULL, attempts INTEGER NOT NULL)",
    "CREATE TABLE IF NOT EXISTS auth_totp (account TEXT PRIMARY KEY, last_step BIGINT NOT NULL)",
)

def decode_secret(raw):
    if not raw:
        return None
    value = raw.strip().replace(" ", "").upper().rstrip("=")
    try:
        secret = base64.b32decode(value + "=" * (-len(value) % 8), casefold=True)
    except Exception as exc:
        raise RuntimeError("MFA_TOTP_SECRET inválido") from exc
    if len(secret) < 20:
        raise RuntimeError("MFA_TOTP_SECRET debe contener al menos 160 bits")
    return secret

def totp(secret, step):
    digest = hmac.new(secret, struct.pack(">Q", step), hashlib.sha1).digest()
    off = digest[-1] & 15
    value = struct.unpack(">I", digest[off:off+4])[0] & 0x7fffffff
    return str(value % 1000000).zfill(6)

def matching_step(secret, code, now):
    if not re.fullmatch(r"[0-9]{6}", code or ""):
        return None
    step = now // 30
    for candidate in (step, step-1, step+1):
        if candidate >= 0 and hmac.compare_digest(totp(secret, candidate), code):
            return candidate
    return None

class EphemeralStore:
    """Single-process store: every restart invalidates all existing sessions."""
    def __init__(self):
        self.connection = sqlite3.connect(":memory:", check_same_thread=False)
        self.lock = threading.RLock()
        with self.db() as q:
            for statement in SCHEMA:
                q(statement)

    @contextmanager
    def db(self):
        with self.lock, self.connection:
            yield lambda sql, *args: self.connection.execute(sql, args)

class Security:
    def __init__(self, db, key, password_hash, secret=None):
        self.db = db
        self.secret = secret
        self.key = hmac.new(key, b"total-auth-v3:" + password_hash.encode() + b":" + (secret or b""), hashlib.sha256).digest()
        self.account = hmac.new(self.key, b"totp:Vendedor", hashlib.sha256).hexdigest()

    def digest(self, value):
        return hmac.new(self.key, value.encode(), hashlib.sha256).hexdigest()

    def allow_attempt(self, ip, now):
        scopes = (("ip:" + self.digest(ip), 8), ("global", 40))
        with self.db() as q:
            q("DELETE FROM auth_limits WHERE window_start<?", now-WINDOW*2)
            for scope, limit in scopes:
                q("""INSERT INTO auth_limits(scope,window_start,attempts) VALUES(?,?,1)
                  ON CONFLICT(scope) DO UPDATE SET
                  attempts=CASE WHEN auth_limits.window_start<=? THEN 1 ELSE auth_limits.attempts+1 END,
                  window_start=CASE WHEN auth_limits.window_start<=? THEN excluded.window_start ELSE auth_limits.window_start END""",
                  scope, now, now-WINDOW, now-WINDOW)
                count = q("SELECT attempts FROM auth_limits WHERE scope=?", scope).fetchone()[0]
                if count > limit:
                    return False
        return True

    def issue(self, code, now):
        # A replay and the corresponding session creation are one transaction.
        step = matching_step(self.secret, code, now) if self.secret else None
        if self.secret and step is None:
            return None
        token = secrets.token_hex(32)
        with self.db() as q:
            if self.secret:
                changed = q("""INSERT INTO auth_totp(account,last_step) VALUES(?,?)
                    ON CONFLICT(account) DO UPDATE SET last_step=excluded.last_step
                    WHERE auth_totp.last_step<excluded.last_step""", self.account, step)
                if changed.rowcount != 1:
                    return None
            q("DELETE FROM auth_sessions WHERE expires<=? OR idle_until<=?", now, now)
            q("INSERT INTO auth_sessions(token_hash,expires,idle_until) VALUES(?,?,?)",
              self.digest(token), now+ABSOLUTE, now+IDLE)
        return token

    def valid(self, token, now):
        if not re.fullmatch(r"[a-f0-9]{64}", token or ""):
            return False
        with self.db() as q:
            changed = q("""UPDATE auth_sessions SET idle_until=?
                WHERE token_hash=? AND expires>? AND idle_until>?""",
                now+IDLE, self.digest(token), now, now)
            return changed.rowcount == 1

    def revoke(self, token):
        if re.fullmatch(r"[a-f0-9]{64}", token or ""):
            with self.db() as q:
                q("DELETE FROM auth_sessions WHERE token_hash=?", self.digest(token))
