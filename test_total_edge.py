"""Run in a fresh Python process with httpx installed. Only temporary SQLite."""
import os, tempfile, hashlib, secrets, sqlite3
from io import BytesIO
from openpyxl import Workbook
from fastapi.testclient import TestClient

def sheet(items=False, day=10):
    w=Workbook()
    s=w.active
    kind='ARTICULO' if items else 'VENDEDOR'
    s.append([f'VENTAS POR {kind} IVA INCLUIDO EXPRESADOS EN $ 01/01/2024 {day}/01/2024'])
    s.append([kind,'NOMBRE','TOTAL $','CANTIDAD' if items else 'COMPROBANTES'])
    s.append(['1','Prueba',100,2])
    s.append([None,None,100,2])
    buf=BytesIO()
    w.save(buf)
    return buf.getvalue()

def run():
    with tempfile.TemporaryDirectory() as d:
        edge=secrets.token_hex(32)
        pw=secrets.token_hex(16)
        env=dict(DATABASE_URL='',RENDER='',PRODUCTION='',DB_FILE=d+'/test.db',
            SECRET_KEY=secrets.token_hex(32),TOTAL_EDGE_KEY=edge,TOTAL_EDGE_ONLY='0',
            MFA_REQUIRED='0',MFA_TOTP_SECRET='',AUTH_STORE='database',APP_ORIGIN='http://testserver',
            PASSWORD_HASH='test:'+hashlib.pbkdf2_hmac('sha256',pw.encode(),b'test',600000).hex())
        os.environ.update(env)
        import app
        assert not app.url and not app.prod
        with TestClient(app.app) as c:
            h={'x-total':'1','origin':'http://testserver'}
            assert c.get('/').status_code==200
            app.edge_only=True
            assert c.get('/').status_code==403
            assert c.post('/login',headers=h).status_code==403
            assert c.get('/health').json()['storage']
            h['x-total-edge']=edge
            assert c.post('/validate-upload',headers=h).status_code==401
            assert c.post('/login',headers=h,data={'user':'Vendedor','password':pw},follow_redirects=False).status_code==303
            assert c.get('/api',headers=h).status_code==200
            def check(b):
                return c.post('/validate-upload',headers=h,data={'month':'2024-01'},
                    files={'sales':('v.xlsx',sheet()),'items':('a.xlsx',b)})
            for path in ('/upload?validate=1','/upload'):
                preview=c.post(path,headers=h,data={'previewMonth':'2024-01'},
                    files={'sales':('v.xlsx',sheet()),'items':('a.xlsx',sheet(True))})
                assert preview.status_code==200 and preview.json()['saved'] is False,preview.text
            r=check(sheet(True))
            assert r.status_code==200 and r.json()['saved']==False and r.json()['sales']==10000,r.text
            for data in (b'not excel',sheet(True,11),sheet(),b'PKbroken'):
                assert check(data).status_code==422
            with sqlite3.connect(env['DB_FILE']) as db:
                assert db.execute('SELECT COUNT(*) FROM total_informes').fetchone()[0]==0
            assert c.post('/logout',headers=h,follow_redirects=False).status_code==303
            assert c.get('/api',headers=h).status_code==401
            print('OK - session, origin, Excel validation, zero reports, logout')

if __name__=='__main__':
    run()
