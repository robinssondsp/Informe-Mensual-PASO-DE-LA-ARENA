import os, tempfile, unittest, io, calendar
from datetime import date
from pathlib import Path
from openpyxl import Workbook
from fastapi.testclient import TestClient
from setup_local import hash_password
tmp=tempfile.TemporaryDirectory()
os.environ.update(DB_FILE=str(Path(tmp.name)/'test.db'),PASSWORD_HASH=hash_password('clave-de-prueba'),SECRET_KEY='x'*40,DATABASE_URL='',PRODUCTION='',RENDER='')
import app

def book(m,day,items):
    w=Workbook()
    s=w.active
    s.append(['Ventas por Artículo' if items else 'Ventas por Vendedor'])
    s.append([f'Período: 01/{m}/25 al {day}/{m}/25'])
    s.append(['Importes con IVA incluido expresados en $'])
    s.append(['ARTICULO' if items else 'VENDEDOR','NOMBRE','CANTIDAD' if items else 'COMPROBANTES','Total $'])
    for i,n in enumerate([1,3,6,5,4,8]):
        s.append(['COD'+str(i%5),'Producto '+str(i%5),n,100.15])
    s.append([None,None,27,600.90])
    out=io.BytesIO()
    w.save(out)
    return out.getvalue()

def files(day,prev=True):
    return {k:(k+'.xlsx',book(m,d,'items' in k.lower())) for k,m,d in [('sales','02',day),('items','02',day)]+([('previousSales','01',31),('previousItems','01',31)] if prev else [])}

class Test(unittest.TestCase):
 def test_flow(self):
    with TestClient(app.app) as c:
        self.assertEqual(c.get('/api').status_code,401)
        c.headers.update({'X-Total':'1'})
        self.assertEqual(c.post('/login',data=dict(user='Vendedor',password='incorrecta')).status_code,401)
        self.assertEqual(c.post('/login',data=dict(user='Vendedor',password='clave-de-prueba')).status_code,200)
        data=dict(month='2025-02',goal='1000',previousGoal='950',version='0')
        def send(f):return c.post('/upload',files=f,data=data)
        self.assertEqual(send(files(7,False)).status_code,422)
        x=send(files(7)).json()
        self.assertEqual(x['sales'],60090)
        self.assertEqual([v['qty'] for v in x['top']],['9','6','5','4'])
        data.update(version=str(x['id']),goal='1200')
        bad=files(14,False)
        bad['items']=files(7,False)['items']
        self.assertEqual(send(bad).status_code,422)
        y=send(files(14,False)).json()
        self.assertEqual((y['initial'],y['goal']),(100000,120000))
        data.update(version=str(y['id']))
        self.assertEqual(send(files(14,False)).json()['id'],y['id'])
        self.assertEqual(send(files(7,False)).status_code,422)
        self.assertEqual(len(c.get('/api').json()['rows']),3)
        self.assertIsNone(c.get('/api').json()['rows'][0]['comparison'])
        ref=dict(report=str(y['id']),goal='950')
        def compare(day):
            return c.post('/comparison',data=ref,files={'sales':('ventas.xlsx',book('01',day,False))})
        self.assertEqual(compare(13).status_code,422)
        self.assertEqual(compare(14).status_code,200)
        self.assertEqual(compare(14).status_code,422)
        rows=c.get('/api').json()['rows']
        self.assertEqual(len(rows),3)
        self.assertEqual(rows[0]['comparison'],dict(sales=60090,goal=95000,cut='2025-01-14'))
        self.assertIsNone(rows[1]['comparison'])
        from unittest.mock import patch
        with patch('app.time.time',return_value=app.time.time()+9*3600):
            response=c.get('/api')
            self.assertEqual(response.status_code,200)
            self.assertIn('Max-Age=31536000',response.headers['set-cookie'])
        c.post('/logout')
        self.assertEqual(c.get('/api').status_code,401)

 def test_dates(self):
    self.assertEqual(app.matching_cut('2026-01-15'),'2025-12-15')
    self.assertEqual(app.matching_cut('2024-03-29'),'2024-02-29')
    self.assertIsNone(app.matching_cut('2026-03-29'))
    rows=app.with_comparisons([dict(id=i,cut=d,goal=g,sales=0) for i,d,g in [(3,'2025-02-08',250),(2,'2025-01-08',180),(1,'2025-01-08',150)]])
    self.assertEqual(rows[0]['comparison']['goal'],180)

 def test_catalog(self):
    import base64
    with tempfile.TemporaryDirectory() as td:
        from unittest.mock import patch
        raw=base64.b64decode('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA')
        encoded=base64.b64encode(raw).decode()
        with patch.dict(os.environ,{'DB_FILE':td+'/photos.db','SKU_IMAGE_TEST01':encoded}):
            for _ in range(2):
                with TestClient(app.app) as c:
                    self.assertEqual(c.get('/photos/1').status_code,401)
                    c.headers.update({'X-Total':'1'})
                    c.post('/login',data=dict(user='Vendedor',password='clave-de-prueba'))
                    data=c.get('/api').json()
                    self.assertEqual(data['rows'],[])
                    self.assertEqual(data['catalog']['TEST01'],1)
                    self.assertEqual(c.get('/photos/1').content,raw)
                    if not _:
                        payload=dict(sku=' test02 ',version=0,image=encoded)
                        self.assertEqual(c.post('/photos',data=payload).status_code,200)
                        self.assertEqual(c.post('/photos',data=payload).status_code,422)
                        payload['version']=2
                        self.assertEqual(c.post('/photos',data=payload).status_code,200)
                    self.assertEqual(c.get('/api').json()['catalog']['TEST02'],3)
