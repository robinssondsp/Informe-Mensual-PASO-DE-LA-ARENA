import os, tempfile, secrets, hashlib, logging, io, sqlite3
from unittest.mock import patch
from fastapi.testclient import TestClient
from openpyxl import Workbook
from zipfile import ZipFile
from security import Security, EphemeralStore, IDLE, ABSOLUTE, totp
import zeta

def run():
    password=secrets.token_hex(18)
    edge=secrets.token_hex(32)
    origin='https://example.invalid'
    digest=hashlib.pbkdf2_hmac('sha256',password.encode(),b'test',600000).hex()
    with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ,dict(
            SECRET_KEY=secrets.token_hex(32),PASSWORD_HASH='test:'+digest,
            TOTAL_EDGE_KEY=edge,TOTAL_EDGE_ONLY='1',APP_ORIGIN=origin,
            AUTH_STORE='ephemeral',DB_FILE=os.path.join(tmp,'test.db')),clear=True),patch('dotenv.load_dotenv'):
        import app
        assert not app.url
        sink=io.StringIO()
        app.auth_log.setLevel(logging.INFO)
        app.auth_log.addHandler(logging.StreamHandler(sink))
        with TestClient(app.app,base_url=origin,follow_redirects=False) as c:
            app.prod=True
            assert c.get('/').status_code==403
            c.headers.update({'x-total-edge':edge,'origin':origin,'x-total':'1','sec-fetch-site':'same-origin'})
            assert c.get('/api').status_code==401
            assert c.get('/health').json()['storage']
            for h in [{'origin':'https://other.invalid'},{'x-total':'0'},{'sec-fetch-site':'cross-site'}]:
                assert c.post('/login',headers=h).status_code==403
            r=c.post('/login',data={'password':password})
            assert r.status_code==422 and password not in r.text
            r=c.post('/login',data={'user':'Vendedor','password':password})
            assert r.status_code==303
            assert all(k in r.headers['set-cookie'].lower() for k in ['httponly','secure','samesite=strict'])
            token=c.cookies['sesion']
            assert c.get('/api').status_code==200
            r=c.get('/annual',params={'year':password})
            assert r.status_code==422 and password not in r.text
            assert password not in app.invalid_report(ValueError(password)).detail
            assert app.invalid_report(zeta.ReportError('Revisá la fecha')).detail=='Revisá la fecha'
            with patch.object(app,'db',side_effect=RuntimeError(password)):
                r=c.get('/health')
                assert r.status_code==500 and password not in r.text and r.headers['cache-control']=='no-store'
            assert c.post('/logout').status_code<400
            c.cookies.set('sesion',token)
            assert c.get('/api').status_code==401
            for i in range(7):
                assert c.post('/login',data={'user':'test','password':'x'*1025}).status_code==401
            assert c.post('/login',data={'user':'test','password':'bad'}).status_code==429
            assert all(x not in sink.getvalue() for x in [password,edge,token])
            rec=logging.makeLogRecord({'args':('address','GET','/api?q='+password,'1.1',200)})
            assert app.PrivateAccessLog().filter(rec) and rec.args==('private','GET','/api','1.1',200)
    secret=secrets.token_bytes(20)
    s=Security(EphemeralStore().db,b'x'*32,'fake',secret)
    code=totp(secret,100)
    t=s.issue(code,3000)
    assert t and not s.issue(code,3000)
    assert not s.valid(t,3000+IDLE)
    s=Security(EphemeralStore().db,b'x'*32,'fake')
    t=s.issue('',100)
    for i in range(0,ABSOLUTE,900):assert s.valid(t,100+i)
    assert not s.valid(t,100+ABSOLUTE)
    wb=Workbook()
    wb.active.append(['Prueba',42])
    data=io.BytesIO()
    wb.save(data)
    assert zeta.read(data.getvalue())[0][1]==42
    for name in ['xl/embeddings/test.bin','xl/activeX/example.bin','xl/vbaProject.bin']:
        b=io.BytesIO(data.getvalue())
        with ZipFile(b,'a') as f:f.writestr(name,b'placeholder')
        try:zeta.read(b.getvalue())
        except zeta.ReportError:continue
        raise AssertionError()
    print('OK')

if __name__=='__main__':
    run()
