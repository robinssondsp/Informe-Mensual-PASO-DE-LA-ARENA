"""Additional defensive checks; only in-process synthetic data."""
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from fastapi.testclient import TestClient
from test_app import app
from security import Security, EphemeralStore
from zeta import read
from io import BytesIO
from zipfile import ZipFile

class AuditTest(unittest.TestCase):
    def setUp(self):
        td=tempfile.TemporaryDirectory()
        self.addCleanup(td.cleanup)
        self.store=EphemeralStore()
        env=patch.dict("os.environ",{"DB_FILE":str(Path(td.name)/"audit.db")})
        env.start()
        self.addCleanup(env.stop)
        secure=patch.object(app,"security",Security(self.store.db,app.key,app.encoded))
        secure.start()
        self.addCleanup(secure.stop)
        self.client=TestClient(app.app)
        self.client.__enter__()
        self.addCleanup(self.client.__exit__,None,None,None)
        self.client.headers.update({"X-Total":"1"})
    def test_all_private_reads(self):
        for path in ("/api","/annual?year=2026","/photos/1"):
            with self.subTest(path=path):
                response=self.client.get(path)
                self.assertEqual(response.status_code,401)
                self.assertEqual(response.headers["cache-control"],"no-store")
    def test_all_private_writes(self):
        for path in ("/calendar","/comparison","/sellers","/upload","/photos","/annual"):
            with self.subTest(path=path):
                self.assertEqual(self.client.post(path).status_code,401)
    def test_headers_and_origin(self):
        response=self.client.get("/")
        self.assertEqual(response.headers["x-frame-options"],"DENY")
        self.assertEqual(response.headers["x-content-type-options"],"nosniff")
        self.assertIn("frame-ancestors 'none'",response.headers["content-security-policy"])
        self.assertEqual(response.headers["referrer-policy"],"no-referrer")
        self.assertEqual(self.client.post("/login",headers={"Origin":"https://example.invalid"}).status_code,403)
    def test_malformed_length(self):
        self.assertEqual(self.client.post("/login",headers={"Content-Length":"invalid"}).status_code,400)
        self.assertEqual(self.client.post("/login",headers={"Content-Length":"-1"}).status_code,400)
        self.assertEqual(self.client.post("/login",headers={"Content-Length":str(43*1024**2)}).status_code,413)
    def test_docs_not_exposed(self):
        for path in ("/docs","/redoc","/openapi.json","/app.py","/.env"):
            self.assertEqual(self.client.get(path).status_code,404)
    def test_bad_upload(self):
        for content in (b"not an excel file",b"x"*(10*1024**2+1)):
            with self.assertRaises(ValueError):
                read(content)
