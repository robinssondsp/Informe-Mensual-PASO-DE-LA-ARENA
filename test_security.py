import contextlib
import sqlite3
import tempfile
import unittest
from pathlib import Path
from security import Security, EphemeralStore, SCHEMA, ABSOLUTE, IDLE, decode_secret, totp

class SecurityTest(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        path=Path(self.tmp.name)/"test.db"
        @contextlib.contextmanager
        def db():
            con=sqlite3.connect(path)
            try:
                with con:yield lambda sql,*args:con.execute(sql,args)
            finally:con.close()
        self.db=db
        with db() as q:
            for sql in SCHEMA:q(sql)
        self.secret=b"12345678901234567890"
        self.s=Security(db,b"x"*32,"synthetic",self.secret)
        self.now=1800000000
    def issue(self,now=None):
        now=self.now if now is None else now
        return self.s.issue(totp(self.secret,now//30),now)
    def test_rfc_vector(self):
        self.assertEqual(totp(self.secret,1),"287082")
    def test_session_and_revocation(self):
        token=self.issue()
        self.assertTrue(self.s.valid(token,self.now+1))
        self.assertFalse(self.s.valid("f"*64,self.now+1))
        self.assertFalse(self.s.valid("v2-legacy",self.now+1))
        other=Security(self.db,b"x"*32,"synthetic",self.secret)
        self.assertTrue(other.valid(token,self.now+2))
        other.revoke(token)
        self.assertFalse(self.s.valid(token,self.now+3))
    def test_ephemeral_restart(self):
        a,b=EphemeralStore(),EphemeralStore()
        first=Security(a.db,b"x"*32,"synthetic")
        next_process=Security(b.db,b"x"*32,"synthetic")
        token=first.issue("",self.now)
        self.assertTrue(first.valid(token,self.now))
        self.assertFalse(next_process.valid(token,self.now))
        first.revoke(token)
        self.assertFalse(first.valid(token,self.now))
    def test_idle(self):
        token=self.issue()
        self.assertFalse(self.s.valid(token,self.now+IDLE))
    def test_absolute_even_with_activity(self):
        token=self.issue()
        for offset in range(600,ABSOLUTE,600):
            self.assertTrue(self.s.valid(token,self.now+offset))
        self.assertFalse(self.s.valid(token,self.now+ABSOLUTE))
    def test_mfa_replay(self):
        self.assertIsNone(self.s.issue("abc",self.now))
        self.assertTrue(self.issue())
        self.assertIsNone(self.issue())
        self.assertTrue(self.issue(self.now+30))
    def test_credentials_rotation(self):
        token=self.issue()
        self.assertFalse(Security(self.db,b"x"*32,"changed",self.secret).valid(token,self.now))
        self.assertFalse(Security(self.db,b"x"*32,"synthetic",b"z"*20).valid(token,self.now))
    def test_rate_limit(self):
        for _ in range(8):self.assertTrue(self.s.allow_attempt("test-ip",self.now))
        self.assertFalse(self.s.allow_attempt("test-ip",self.now))
        for _ in range(50):self.assertFalse(self.s.allow_attempt("test-ip",self.now))
        self.assertTrue(self.s.allow_attempt("another-ip",self.now))
        self.assertTrue(self.s.allow_attempt("test-ip",self.now+300))
    def test_secret_validation(self):
        self.assertIsNone(decode_secret(""))
        with self.assertRaises(RuntimeError):decode_secret("MZXW6===")
        self.assertEqual(decode_secret("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"),self.secret)
