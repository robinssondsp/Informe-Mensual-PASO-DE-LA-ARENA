import os, tempfile, unittest, io, calendar
from datetime import date
from pathlib import Path
from openpyxl import Workbook
from fastapi.testclient import TestClient
from setup_local import hash_password
tmp=tempfile.TemporaryDirectory()
os.environ.update(DB_FILE=str(Path(tmp.name)/'test.db'),PASSWORD_HASH=hash_password('clave-de-prueba'),SECRET_KEY='x'*40,DATABASE_URL='',PRODUCTION='',RENDER='',MFA_TOTP_SECRET='',MFA_REQUIRED='0',AUTH_STORE='database')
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
        c.headers.update({'X-Total':'1','Origin':'http://testserver'})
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
        token=c.cookies.get('sesion')
        with patch('app.time.time',return_value=app.time.time()+9*3600):
            self.assertEqual(c.get('/api').status_code,401)
        c.post('/logout')
        self.assertEqual(c.get('/api',headers={'Cookie':'sesion='+token}).status_code,401)
        self.assertEqual(c.get('/api').status_code,401)

 def test_mfa_http(self):
    from unittest.mock import patch
    from security import Security,totp
    secret=b'12345678901234567890'
    now=1800000000
    otp=totp(secret,now//30)
    with tempfile.TemporaryDirectory() as td,patch.dict(os.environ,{'DB_FILE':td+'/auth.db'}),patch.object(app,'security',Security(app.db,app.key,app.encoded,secret)),patch('app.time.time',return_value=now):
        with TestClient(app.app) as c:
            c.headers.update({'X-Total':'1','Origin':'http://testserver'})
            data=dict(user='Vendedor',password='clave-de-prueba')
            self.assertEqual(c.post('/login',data=data,follow_redirects=False).status_code,401)
            self.assertEqual(c.post('/login',data=dict(data,otp='xxxxxx'),follow_redirects=False).status_code,401)
            response=c.post('/login',data=dict(data,otp=otp),follow_redirects=False)
            self.assertEqual(response.status_code,303)
            self.assertIn('HttpOnly',response.headers['set-cookie'])
            self.assertIn('Max-Age=28800',response.headers['set-cookie'])
            token=c.cookies.get('sesion')
            self.assertEqual(c.get('/api').status_code,200)
            self.assertEqual(c.post('/logout',follow_redirects=False).status_code,303)
            self.assertEqual(c.get('/api',headers={'Cookie':'sesion='+token}).status_code,401)
            self.assertEqual(c.post('/login',data=dict(data,otp=otp),follow_redirects=False).status_code,401)
            self.assertEqual(c.get('/api').status_code,401)

 def test_ephemeral_http(self):
    from unittest.mock import patch
    from security import EphemeralStore, Security
    store=EphemeralStore()
    with patch.object(app,'security',Security(store.db,app.key,app.encoded)):
        with TestClient(app.app) as c:
            self.assertNotIn('name="otp"',c.get('/').text)
            self.assertEqual(c.get('/api').status_code,401)
            data=dict(user='Vendedor',password='clave-de-prueba')
            self.assertEqual(c.post('/login',data=data).status_code,403)
            c.headers.update({'X-Total':'1','Origin':'http://testserver'})
            blocked=c.post('/login',data=data,headers={'Origin':'https://other.invalid'})
            self.assertEqual(blocked.status_code,403)
            self.assertEqual(blocked.headers['X-Frame-Options'],'DENY')
            self.assertEqual(c.post('/login',data=data).status_code,200)
            token=c.cookies.get('sesion')
            self.assertEqual(c.get('/api').status_code,200)
            c.post('/logout')
            self.assertEqual(c.get('/api',headers={'Cookie':'sesion='+token}).status_code,401)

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
                    c.headers.update({'X-Total':'1','Origin':'http://testserver'})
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

 def test_executive(self):
    from unittest.mock import patch
    def daily(month,count,total=600.90):
        w=Workbook()
        w.active.append(['Fecha','Total $'])
        for day in range(1,count+1):w.active.append([date(2025,month,day),total if day==1 else 0])
        b=io.BytesIO()
        w.save(b)
        return ('daily.xlsx',b.getvalue())
    with tempfile.TemporaryDirectory() as td,patch.dict(os.environ,{'DB_FILE':td+'/metrics.db'}):
        with TestClient(app.app) as c:
            c.headers.update({'X-Total':'1','Origin':'http://testserver'})
            c.post('/login',data=dict(user='Vendedor',password='clave-de-prueba'))
            form=dict(month='2025-02',goal='1000',previousGoal='950',version='0',days='6',counter='on')
            payload=dict(files(7),daily=daily(2,7,123),priorDaily=daily(1,31))
            def save():return c.post('/upload',data=form,files=payload)
            self.assertEqual(save().status_code,422)
            payload['daily']=daily(2,6)
            self.assertEqual(save().status_code,422)
            payload['daily']=daily(2,7)
            form['days']='8'
            self.assertEqual(save().status_code,422)
            self.assertFalse(c.get('/api').json()['rows'])
            form['days']='6'
            x=save().json()
            self.assertNotIn('units',x)
            self.assertEqual(x['channels'],{'counter':60090})
            self.assertEqual(x['days'],6)
            self.assertEqual(sum(x['daily']),60090)
            self.assertEqual(len(x['priorDaily']),31)
            ref={'sales':('sales.xlsx',book('01',7,False)),'items':('items.xlsx',book('01',7,True))}
            self.assertEqual(c.post('/comparison',data=dict(report=x['id'],goal='950'),files=ref).status_code,200)
            data=c.get('/api').json()
            self.assertEqual(data['cuts']['2025-01-07'],60090)
            self.assertEqual(data['rows'][0]['sameUnits']['COD0'],'9')
            self.assertEqual(data['rows'][0]['priorUnits']['COD0'],'9')
            self.assertNotIn('units',data['rows'][0])
            self.assertIn('Presentar informe',c.get('/').text)

 def test_sku_history(self):
    p=dict(id=1,cut='2025-01-31',goal=100,sales=120,top=[dict(code='A',qty='8')])
    x=dict(id=2,cut='2025-02-07',goal=100,sales=90,parent=1,top=[dict(code='B',qty='5')])
    self.assertIsNone(app.with_comparisons([x,p])[0]['priorUnits']['B'])
    p['units']={'A':'8','B':'3'}
    self.assertEqual(app.with_comparisons([x,p])[0]['priorUnits']['B'],'3')

 def test_seller_import(self):
    from zeta import parse
    w=Workbook()
    s=w.active
    s.append(['Ventas por Vendedor'])
    s.append(['Período: 01/02/25 al 07/02/25'])
    s.append(['Importes con IVA incluido expresados en $'])
    s.append(['VENDEDOR','NOMBRE','ARTÍCULOS','COMPROBANTES','Total $'])
    for i,name in enumerate(['MercadoLibre','Mercado Libre Paso de la Arena','DISTRIBUCIÓN','Vendedor A','Vendedor B','Tienda oficial','Sin Vendedor']):
        s.append([str(i),name,2,1,10 if i<6 else 0])
    s.append([None,None,14,7,60])
    out=io.BytesIO()
    w.save(out)
    ch,sellers={},[]
    _,cents,_=parse(out.getvalue(),False,ch,sellers)
    self.assertEqual(len(sellers),7)
    self.assertEqual(ch['ml'],2000)
    self.assertEqual(sellers[3]['name'],'Vendedor A')
    self.assertEqual(sellers[4]['items'],'2')
    self.assertEqual(sellers[6]['sales'],0)
    self.assertEqual(sum(row['sales'] for row in sellers),cents)
    report=app.with_comparisons([dict(id=1,cut='2025-02-07',goal=10000,sales=cents,sellers=sellers,top=[])])[0]
    self.assertEqual(report['sales'],6000)
    self.assertEqual(report['localChannels']['total'],6000)
    self.assertEqual(report['localChannels']['selectedTotal'],5000)
    self.assertEqual(report['localChannels']['channels']['other'],1000)

 def test_attach_historical_sellers(self):
    from unittest.mock import patch
    import json
    with tempfile.TemporaryDirectory() as td,patch.dict(os.environ,{'DB_FILE':td+'/history.db'}):
        with TestClient(app.app) as c:
            c.headers.update({'X-Total':'1','Origin':'http://testserver'})
            c.post('/login',data=dict(user='Vendedor',password='clave-de-prueba'))
            data=dict(month='2025-02',cut='2025-02-07',goal=100000,sales=60090,top=[])
            with app.db() as q:
                q('INSERT INTO total_informes(mes,datos) VALUES(?,?)',data['month'],json.dumps(data))
            def send(day):
                return c.post('/sellers',data={'report':'1'},files={'sales':('sales.xlsx',book('02',day,False))})
            self.assertEqual(send(6).status_code,422)
            self.assertEqual(send(7).status_code,200)
            self.assertEqual(send(7).status_code,422)
            result=c.get('/api').json()
            self.assertEqual(len(result['rows']),1)
            self.assertEqual(len(result['rows'][0]['sellers']),6)
            self.assertEqual(result['rows'][0]['sales'],60090)
            with app.db() as q:
                self.assertEqual(json.loads(q('SELECT datos FROM total_informes WHERE id=1').fetchone()[0]),data)

 def test_partial_hours(self):
    from datetime import datetime
    now=datetime(2026,12,5,11,30,tzinfo=app.zone)
    row={'cut':'2026-12-05'}
    for value in ('24:00','11:31','12:80','x'):
        with self.assertRaises(ValueError):app.validate_time(row,value,now)
    app.validate_time(row,'11:30',now)
    self.assertEqual(app.report_time(row),'11:30')
    self.assertFalse(app.closed(dict(cut='2026-10-31',cutTime='12:59')))
    self.assertTrue(app.closed(dict(cut='2026-10-31',cutTime='13:00')))
    self.assertTrue(app.closed(dict(cut='2026-05-31',cutTime='09:00')))
    self.assertFalse(app.closed(dict(cut='2026-12-31',saved='2026-12-31T17:30:00-03:00')))
    self.assertTrue(app.closed(dict(cut='2026-12-31',saved='2027-01-01T07:00:00-03:00')))

 def test_prior_close(self):
    prev=dict(id=1,cut='2026-12-04',goal=1000,sales=100,cutTime='17:59')
    current=dict(id=2,cut='2026-12-05',goal=1000,sales=120)
    self.assertNotIn('priorClose',app.with_comparisons([current,prev])[0])
    prev['cutTime']='18:00'
    self.assertEqual(app.with_comparisons([current,prev])[0]['priorClose'],100)
    current['cut']='2026-12-07'
    self.assertNotIn('priorClose',app.with_comparisons([current,prev])[0])

 def test_calendar_config(self):
    from unittest.mock import patch
    import json
    with tempfile.TemporaryDirectory() as td,patch.dict(os.environ,{'DB_FILE':td+'/cal.db'}):
        with TestClient(app.app) as c:
            c.headers.update({'X-Total':'1','Origin':'http://testserver'})
            def save(changes,version=0):
                return c.post('/calendar',data={'month':'2026-12','version':version,'changes':json.dumps(changes)})
            self.assertEqual(save({}).status_code,401)
            c.post('/login',data=dict(user='Vendedor',password='clave-de-prueba'))
            self.assertEqual(save({'2026-11-03':[]}).status_code,422)
            self.assertEqual(save({'2026-12-02':['18:00','10:00']}).status_code,422)
            self.assertEqual(save({'2026-12-25':[],'2026-12-13':['10:00','14:30']}).status_code,200)
            self.assertEqual(save({}).status_code,422)
            data=c.get('/api').json()
            self.assertFalse(data['rows'])
            cal=data['calendars']['2026-12']
            self.assertEqual(cal['exceptions']['2026-12-13'],[600,870])
            self.assertTrue(app.finished({'cut':'2026-12-25','cutTime':'12:00'},cal['exceptions']))
            self.assertFalse(app.finished({'cut':'2026-12-13','cutTime':'13:00'},cal['exceptions']))
            self.assertEqual(save({},cal['id']).status_code,200)
            self.assertEqual(c.get('/api').json()['calendars']['2026-12']['exceptions'],{})

 def test_sellers_both_months(self):
    from unittest.mock import patch
    with tempfile.TemporaryDirectory() as td,patch.dict(os.environ,{'DB_FILE':td+'/both.db'}):
        with TestClient(app.app) as c:
            c.headers.update({'X-Total':'1','Origin':'http://testserver'})
            c.post('/login',data=dict(user='Vendedor',password='clave-de-prueba'))
            x=c.post('/upload',files=files(7),data=dict(month='2025-02',goal='1000',previousGoal='950',version='0')).json()
            data=c.get('/api').json()['rows']
            self.assertEqual(data[0]['parent'],data[1]['id'])
            self.assertEqual([len(r['sellers']) for r in data],[6,6])
            self.assertIsNone(data[0]['comparison'])
            self.assertEqual(c.post('/comparison',data=dict(report=x['id'],goal='950'),files={'sales':('sales.xlsx',book('01',7,False))}).status_code,200)
            data=c.get('/api').json()['rows']
            self.assertEqual(len(data[0]['comparisonSellers']),6)
            self.assertNotEqual(data[0]['comparisonId'],data[1]['id'])

 def test_annual_rollover(self):
    from unittest.mock import patch
    with tempfile.TemporaryDirectory() as td,patch.dict(os.environ,{'DB_FILE':td+'/year.db'}):
        with TestClient(app.app) as c:
            self.assertEqual(c.get('/annual?year=2025').status_code,401)
            c.headers.update({'X-Total':'1','Origin':'http://testserver'})
            c.post('/login',data=dict(user='Vendedor',password='clave-de-prueba'))
            def report(m,d):
                return {key:(key+'.xlsx',book(m,d,key=='items')) for key in ('sales','items')}
            data=dict(month='2025-02',version='0')
            first=c.post('/upload',files=files(7),data=data).json()
            self.assertIsNone(first['goal'])
            data.update(version=first['id'],goal='1000')
            second=c.post('/upload',files=files(14,False),data=data).json()
            self.assertEqual(second['initial'],100000)
            march=c.post('/upload',files=report('03',7),data=dict(month='2025-03',version=0)).json()
            self.assertEqual(march['parent'],second['id'])
            self.assertEqual(c.post('/comparison',data=dict(report=march['id'],goal='900'),files={'sales':report('02',7)['sales']}).status_code,422)
            def year():return c.get('/annual?year=2025').json()
            totals=year()
            self.assertEqual(totals['sales'],3*60090)
            self.assertEqual(float(totals['units']),81)
            self.assertEqual(float(totals['top'][0]['qty']),27)
            self.assertEqual(sum(s['sales'] for s in totals['sellers']),3*60090)
            self.assertFalse(totals['periods'][1]['complete'])
            self.assertTrue(totals['periods'][0]['complete'])
            self.assertEqual(c.get('/annual?year=2024').json()['sales'],0)
            args=dict(month='2025-02',version=second['id'])
            self.assertEqual(c.post('/annual',data=args,files=report('02',22)).status_code,422)
            self.assertEqual(c.post('/annual',data=args,files=report('02',28)).status_code,200)
            self.assertEqual(c.post('/annual',data=args,files=report('02',28)).status_code,422)
            self.assertTrue(year()['periods'][1]['complete'])
            self.assertEqual(year()['sales'],3*60090)
            self.assertEqual(c.post('/annual',data=dict(month='2025-06',version=0),files=report('06',30)).status_code,200)
            self.assertEqual(year()['sales'],4*60090)

 def test_special_store_days(self):
    from unittest.mock import patch
    import json
    with tempfile.TemporaryDirectory() as td,patch.dict(os.environ,{'DB_FILE':td+'/hours.db'}):
        with TestClient(app.app) as c:
            c.headers.update({'X-Total':'1','Origin':'http://testserver'})
            c.post('/login',data=dict(user='Vendedor',password='clave-de-prueba'))
            def calendars():return c.get('/api').json()['calendars']
            data=calendars()
            for m,expected in [('2026-12',200),('2027-01',196)]:
                shifts=[app.schedule(date.fromisoformat(f'{m}-{i:02}'),data[m]['exceptions']) for i in range(1,32)]
                self.assertEqual(sum(end-start for start,end in filter(bool,shifts)),expected*60)
            self.assertEqual(data['2026-12']['exceptions']['2026-12-31'],[540,780])
            self.assertNotIn('2027-12',data)
            self.assertTrue(app.closed({'cut':'2026-12-31','cutTime':'13:00'},data['2026-12']['exceptions']))
            def write(kinds,version=0):
                return c.post('/calendar',data=dict(month='2027-01',changes=json.dumps(kinds),version=version))
            self.assertEqual(write({'2027-01-01':'unknown'}).status_code,422)
            self.assertEqual(write({f'2027-01-{i:02}':'holiday' for i in range(1,32)}).status_code,422)
            changed={'2027-01-01':'agreement','2027-01-02':'holiday'}
            self.assertEqual(write(changed).status_code,200)
            cal=calendars()['2027-01']
            self.assertEqual(cal['kinds'],changed)
            self.assertEqual(write({}).status_code,422)
            self.assertEqual(write({},cal['id']).status_code,200)
            self.assertEqual(calendars()['2027-01']['exceptions'],{})
            self.assertEqual(calendars()['2026-12'],data['2026-12'])
