"""Isolated regression checks. Never use a production database or credentials."""
import ast, base64, hashlib, importlib.util, os, tempfile, unittest
from pathlib import Path
from unittest.mock import patch
from fastapi.testclient import TestClient
from security import totp
import time

class BoundaryTest(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.secret=os.urandom(20)
        self.origin='https://testserver'
        env=dict(DB_FILE=tmp.name+'/test.db', SECRET_KEY='x'*40,
                 PASSWORD_HASH='test:'+hashlib.pbkdf2_hmac('sha256',b'sample',b'test',600000).hex(),
                 TOTAL_EDGE_ONLY='1',TOTAL_EDGE_KEY='a'*40,APP_ORIGIN=self.origin,
                 MFA_REQUIRED='1',MFA_TOTP_SECRET=base64.b32encode(self.secret).decode())
        self.enterContext(patch('dotenv.load_dotenv'))
        self.enterContext(patch.dict(os.environ,env,clear=True))
        spec=importlib.util.spec_from_file_location('isolated_app','app.py')
        module=importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        self.client=self.enterContext(TestClient(module.app,base_url=self.origin))
        self.h={'x-total-edge':'a'*40,'origin':self.origin,'x-total':'1'}
    def test_access(self):
        c=self.client
        self.assertEqual(c.get('/health').json(),{'ok':True,'storage':True})
        self.assertEqual(c.get('/').status_code,403)
        for route in ('/api','/photos/1','/annual?year=2026'):
            self.assertEqual(c.get(route,headers=self.h).status_code,401)
        page=c.get('/',headers=self.h)
        self.assertIn('name="otp"',page.text)
        self.assertIn('no-store',page.headers['cache-control'])
        self.assertIn("script-src-attr 'none'",page.headers['content-security-policy'])
    def test_limits(self):
        for h in ({'origin':'https://other.invalid'},{'origin':''},{'sec-fetch-site':'cross-site'}):
            self.assertEqual(self.client.post('/login',headers=self.h|h).status_code,403)
        for body in (b'x'*17000,iter([b'x'*8000,b'x'*9000])):
            r=self.client.post('/login',headers=self.h|{'content-type':'application/x-www-form-urlencoded'},content=body)
            self.assertEqual(r.status_code,413,r.text)
    def test_login_logout(self):
        c=self.client
        data={'user':'Vendedor','password':'sample'}
        self.assertEqual(c.post('/login',headers=self.h,data=data).status_code,401)
        data['otp']=totp(self.secret,int(time.time())//30)
        r=c.post('/login',headers=self.h,files={k:(None,v) for k,v in data.items()},follow_redirects=False)
        self.assertEqual(r.status_code,303,r.text)
        self.assertIn('HttpOnly',r.headers['set-cookie'])
        self.assertIn('samesite=strict',r.headers['set-cookie'].lower())
        self.assertEqual(c.get('/api',headers=self.h).status_code,200)
        self.assertEqual(c.post('/logout',headers=self.h,follow_redirects=False).status_code,303)
        self.assertEqual(c.get('/api',headers=self.h).status_code,401)
        self.assertEqual(c.post('/login',headers=self.h,data=data).status_code,401)
    def test_sql_templates(self):
        for file in ('app.py','security.py'):
            for call in ast.walk(ast.parse(Path(file).read_text())):
                if isinstance(call,ast.Call) and getattr(call.func,'id',None)=='q':
                    query=call.args[0]
                    self.assertTrue(isinstance(query,ast.Constant) or getattr(query,'id',None)=='statement',call.lineno)
