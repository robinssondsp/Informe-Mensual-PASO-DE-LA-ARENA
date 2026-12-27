import base64, re, logging
from fastapi.responses import Response
from fastapi.exceptions import RequestValidationError
from starlette.exceptions import HTTPException as StarletteHTTPException
from zeta import ReportError
import os, json, sqlite3, secrets, hmac, hashlib, time, calendar
from collections import defaultdict
from decimal import Decimal
from contextlib import contextmanager,asynccontextmanager
from datetime import date,datetime,timedelta
from zoneinfo import ZoneInfo
from pathlib import Path
from dotenv import load_dotenv
from fastapi import FastAPI, Request, HTTPException, Depends, Form
from fastapi.responses import FileResponse, RedirectResponse, HTMLResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from starlette.concurrency import run_in_threadpool
from zeta import pair,number,parse,daily_totals
from local_channels import local_channels
from security import Security, EphemeralStore, SCHEMA, ABSOLUTE, decode_secret
load_dotenv()
url=os.getenv('DATABASE_URL')
prod=bool(os.getenv('RENDER') or os.getenv('PRODUCTION'))
key=os.environ['SECRET_KEY'].encode()
encoded=os.environ['PASSWORD_HASH']
pending=prod and not url
mfa_secret=decode_secret(os.getenv('MFA_TOTP_SECRET',''))
auth_store=os.getenv('AUTH_STORE','database')
if auth_store not in ('database','ephemeral'):
    raise RuntimeError('AUTH_STORE inválido')
if (os.getenv('MFA_REQUIRED')=='1' or mfa_secret) and (mfa_secret is None or auth_store!='database'):
    raise RuntimeError('MFA requiere semilla y almacenamiento persistente')
auth_log=logging.getLogger('uvicorn.error')

class PrivateAccessLog(logging.Filter):
    def filter(self,record):
        # Uvicorn access tuple: address, method, target, version, status.
        if isinstance(record.args,tuple) and len(record.args)==5:
            _,method,target,version,status=record.args
            path=str(target).split('?',1)[0]
            if path not in {'/','/api','/health','/login','/logout','/annual','/calendar',
                            '/comparison','/upload','/validate-upload','/photos','/sellers'}:
                path='/static' if path.startswith('/static/') else '/other'
            record.args=('private',method,path,version,status)
        return True

logging.getLogger('uvicorn.access').addFilter(PrivateAccessLog())
# Parser warnings can include fragments of submitted form data.
logging.getLogger('python_multipart.multipart').setLevel(logging.CRITICAL)
logging.getLogger('multipart.multipart').setLevel(logging.CRITICAL)
if len(key)<32: raise RuntimeError('Revisar SECRET_KEY y DATABASE_URL')
zone=ZoneInfo('America/Montevideo')
def today():return datetime.now(zone).date()

@contextmanager
def db():
    if pending:raise HTTPException(503,'Servicio temporalmente no disponible.')
    if url:
        import psycopg
        opts={'sslmode':'require','options':'-c search_path=informes'}
        if os.getenv('PGSSLROOTCERT'):opts.update(sslmode='verify-full',sslrootcert=os.environ['PGSSLROOTCERT'])
        con=psycopg.connect(url,connect_timeout=10,**opts)
    else:con=sqlite3.connect(os.getenv('DB_FILE','ventas.db'),timeout=10)
    try:
        with con:
            yield lambda sql,*args:con.execute(sql.replace('?', '%s') if url else sql,args)
    finally:con.close()

ephemeral=EphemeralStore() if auth_store=='ephemeral' else None
security=Security(ephemeral.db if ephemeral else db,key,encoded,mfa_secret)

@asynccontextmanager
async def lifespan(app):
    if pending:
        yield
        return
    with db() as q:
        if url:
            ready=q("""SELECT current_database()='total_informes'
                       AND has_table_privilege(current_user,'informes.total_informes','SELECT')
                       AND has_table_privilege(current_user,'informes.total_informes','INSERT')
                       AND has_sequence_privilege(current_user,'informes.total_informes_id_seq','USAGE')""").fetchone()
            if not ready[0]:raise RuntimeError('Revisar base de informes y permisos')
            q('SELECT id,mes,datos FROM total_informes LIMIT 0')
        else:
            q('CREATE TABLE IF NOT EXISTS total_informes (id INTEGER PRIMARY KEY, mes TEXT NOT NULL, datos TEXT NOT NULL)')
            q('CREATE INDEX IF NOT EXISTS informes_mes ON total_informes(mes,id)')
        if url and not ephemeral:
            for table in ('auth_sessions','auth_limits','auth_totp'):
                ready=q("SELECT has_table_privilege(current_user,?, 'SELECT') AND has_table_privilege(current_user,?, 'INSERT') AND has_table_privilege(current_user,?, 'UPDATE') AND has_table_privilege(current_user,?, 'DELETE')", *(['informes.'+table]*4)).fetchone()
                if not ready[0]:raise RuntimeError('Ejecutar security_migration.sql con el rol correcto')
        elif not ephemeral:
            for statement in SCHEMA:q(statement)
        seed_photos(q)
    yield
app=FastAPI(lifespan=lifespan,docs_url=None,redoc_url=None,openapi_url=None)
app.mount('/static',StaticFiles(directory='static'))

# No existing origin is blocked unless explicitly enabled after provisioning.
edge_key=os.getenv('TOTAL_EDGE_KEY','').encode()
edge_only=os.getenv('TOTAL_EDGE_ONLY','0')=='1'
if (edge_key or edge_only) and (len(edge_key)<32 or not re.fullmatch(rb'[A-Za-z0-9_-]+',edge_key)):
    raise RuntimeError('Revisar TOTAL_EDGE_KEY')

def body_limit(path):
    return {'/login':16384, '/logout':4096, '/calendar':262144,
            '/photos':2*1024**2, '/sellers':11*1024**2,
            '/comparison':21*1024**2, '/annual':21*1024**2}.get(path,42*1024**2)

class BodyLimit:
    """Count actual bytes even when the proxy streams the request."""
    def __init__(self,app):
        self.app=app

    async def __call__(self,scope,receive,send):
        if scope['type']!='http' or scope['method']!='POST':
            return await self.app(scope,receive,send)
        remaining=body_limit(scope['path'])
        async def limited():
            nonlocal remaining
            message=await receive()
            remaining-=len(message.get('body',b''))
            if remaining<0:
                raise HTTPException(413,'Solicitud demasiado grande.')
            return message
        await self.app(scope,limited,send)

app.add_middleware(BodyLimit)

@app.middleware('http')
async def headers(req,call):
    res=None
    verified=bool(edge_key) and len(req.headers.getlist("x-total-edge"))==1 and hmac.compare_digest(edge_key,req.headers.get("x-total-edge","").encode())
    req.state.edge_verified=verified
    if edge_only and not verified and req.url.path!="/health":
        res=JSONResponse({"detail":"Usá el acceso de Cloudflare."},403)
    if req.method not in ('GET','HEAD','POST','OPTIONS'):
        res=JSONResponse({'detail':'Método no permitido.'},405)
    if req.method=='POST':
        origin=req.headers.get('origin')
        expected=os.getenv('APP_ORIGIN',str(req.base_url).rstrip('/'))
        if any(len(req.headers.getlist(k))>1 for k in ('origin','sec-fetch-site','x-total','content-length','content-type')):
            res=JSONResponse({'detail':'Solicitud inválida.'},400)
        elif req.headers.get('sec-fetch-site','same-origin')!='same-origin' or req.headers.get('x-total')!='1' or (origin is not None and origin!=expected) or (not origin and req.headers.get('sec-fetch-site')!='same-origin'):
            res=JSONResponse({'detail':'Origen no permitido.'},403)
        else:
            try:
                length=int(req.headers.get('content-length','0'))
                if length<0:raise ValueError()
            except ValueError:
                res=JSONResponse({'detail':'Longitud inválida.'},400)
            else:
                if length>body_limit(req.url.path):
                    res=JSONResponse({'detail':'Solicitud demasiado grande.'},413)
    if res is None:
        try:
            res=await call(req)
        except Exception:
            # Do not propagate private payloads or database details into logs.
            route=req.scope.get('route')
            auth_log.error('security event=internal_error route=%s edge=%s status=500',
                           getattr(route,'path','unknown'),verified)
            res=JSONResponse({'detail':'No se pudo completar la operación.'},500)
    if req.url.path in ('/login','/upload','/logout','/validate-upload','/calendar','/comparison','/sellers','/photos','/annual'):
        auth_log.info('security route=%s edge=%s status=%d',req.url.path,verified,res.status_code)
    res.headers.update({'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self'; script-src 'self'; script-src-attr 'none'; object-src 'none'; frame-src 'none'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"})
    res.headers['Permissions-Policy']='geolocation=(), microphone=(), payment=(), usb=(), display-capture=()'
    res.headers['Cross-Origin-Resource-Policy']='same-origin'
    res.headers['Cross-Origin-Opener-Policy']='same-origin'
    res.headers['X-Robots-Tag']='noindex, nofollow, noarchive'
    if req.url.path=='/logout' and res.status_code==303:
        res.headers['Clear-Site-Data']='"cache"'
    if prod:res.headers['Strict-Transport-Security']='max-age=31536000'
    return res

def remember(res,token):
    res.set_cookie('sesion',token,httponly=True,secure=prod,
                   samesite='strict',max_age=ABSOLUTE,path='/')

def auth(req:Request):
    if not security.valid(req.cookies.get('sesion',''),int(time.time())):
        raise HTTPException(401,'Ingresá nuevamente.')

def invalid_report(exc):
    message=str(exc) if isinstance(exc,ReportError) else 'Revisá los datos y el formato del archivo.'
    return HTTPException(422,message)

def audit_auth(req,event):
    # Correlate the event with the verified proxy without logging user input.
    auth_log.info('security event=%s edge=%s',event,req.state.edge_verified)

@app.exception_handler(RequestValidationError)
async def validation_error(req,exc):
    if req.url.path=='/login':
        return JSONResponse({'detail':'Revisá los campos de ingreso.'},422)
    return JSONResponse({'detail':'Revisá los campos y el formato de la solicitud.'},422)

@app.exception_handler(StarletteHTTPException)
async def safe_http_error(req,exc):
    # Multipart parser messages can include client-supplied field names.
    if exc.status_code==400:
        return JSONResponse({'detail':'Solicitud inválida.'},400)
    return JSONResponse({'detail':exc.detail},exc.status_code,headers=exc.headers)

@app.post('/login')
def login(req:Request,user:str=Form(),password:str=Form(),otp:str=Form(default='')):
    ip=req.client.host if req.client else 'local'
    now=int(time.time())
    if not security.allow_attempt(ip,now):
        audit_auth(req,'login_throttled')
        raise HTTPException(429,'Esperá cinco minutos para volver a intentar.')
    if len(password)>1024 or len(user)>128 or len(otp)>16:
        audit_auth(req,'login_failed')
        raise HTTPException(401,'Credenciales o código incorrectos.')
    salt,digest=encoded.split(':')
    correct=hmac.compare_digest(hashlib.pbkdf2_hmac('sha256',password.encode(),salt.encode(),600000).hex(),digest)
    if not correct or user!='Vendedor':
        audit_auth(req,'login_failed')
        raise HTTPException(401,'Credenciales o código incorrectos.')
    token=security.issue(otp,now)
    if not token:
        audit_auth(req,'login_failed')
        raise HTTPException(401,'Credenciales o código incorrectos.')
    security.revoke(req.cookies.get('sesion',''))
    res=RedirectResponse('/',303)
    remember(res,token)
    audit_auth(req,'login_success')
    return res

@app.post('/logout')
def logout(req:Request):
    security.revoke(req.cookies.get('sesion',''))
    res=RedirectResponse('/',303)
    res.delete_cookie('sesion',path='/',secure=prod,httponly=True,samesite='strict')
    audit_auth(req,'logout')
    return res

@app.get('/')
def index(req:Request):
    try:auth(req)
    except HTTPException as exc:
        if exc.status_code!=401:raise
        page=Path('login.html').read_text(encoding='utf-8')
        field='<label>Código de autenticación (6 dígitos)<input name="otp" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required></label>' if mfa_secret else ''
        return HTMLResponse(page.replace('<!-- MFA_FIELD -->',field))
    return FileResponse('panel.html')
@app.get('/health')
def health():
    if pending:return {'ok':True,'storage':False}
    with db() as q:q('SELECT id FROM total_informes LIMIT 0')
    return {'ok':True,'storage':True}

def previous(m):return (date.fromisoformat(m+'-01')-timedelta(days=1)).strftime('%Y-%m')
def latest(q,m):
    row=q('SELECT id,datos FROM total_informes WHERE mes=? ORDER BY id DESC LIMIT 1',m).fetchone()
    return dict(json.loads(row[1]),id=row[0]) if row else None
def report_time(x):
    # Los cortes de días ya terminados se consideran al cierre.
    if x.get('cutTime'):return x['cutTime']
    saved=x.get('saved','')
    if saved[:10]==x['cut'] and len(saved)>=16:return saved[11:16]
    return None

def validate_time(record,raw,now):
    if not raw:return
    if not re.fullmatch(r'(?:[01][0-9]|2[0-3]):[0-5][0-9]',raw):
        raise ReportError('Usá una hora de corte válida en formato HH:MM.')
    if record['cut']==now.date().isoformat() and raw>now.strftime('%H:%M'):
        raise ReportError('La hora del corte no puede ser futura en Uruguay.')
    record['cutTime']=raw

# Excepciones de la tienda para estas fechas concretas, sin repetición anual.
SPECIAL_DAYS={
    '2026-12':{'2026-12-24':'half','2026-12-25':'holiday','2026-12-26':'agreement','2026-12-31':'half'},
    '2027-01':{'2027-01-01':'holiday','2027-01-02':'agreement'}
}

def day_hours(kind):
    if kind not in ('holiday','agreement','half'):raise ReportError('Tipo de jornada inválido.')
    return [540,780] if kind=='half' else []

def initial_calendar(month):
    kinds=SPECIAL_DAYS.get(month,{})
    return dict(id=0,calendarMonth=month,kinds=kinds,exceptions={day:day_hours(kind) for day,kind in kinds.items()})

def month_calendar(q,month):
    result=latest(q,'cal:'+month)
    return (result or initial_calendar(month))['exceptions']

def minutes(raw):
    if not isinstance(raw,str) or not re.fullmatch(r'(?:[01]\d|2[0-3]):[0-5]\d',raw):
        raise ReportError('Horario inválido.')
    return int(raw[:2])*60+int(raw[3:])

def schedule(day,exceptions):
    custom=exceptions.get(day.isoformat())
    if custom is not None:return custom
    return [540,1080] if day.weekday()<5 else [540,780] if day.weekday()==5 else []

def finished(row,exceptions):
    clock=report_time(row)
    shift=schedule(date.fromisoformat(row['cut']),exceptions)
    return not clock or not shift or minutes(clock)>=shift[1]

@app.post('/calendar',dependencies=[Depends(auth)])
def save_calendar(month:str=Form(),changes:str=Form(),version:int=Form()):
    try:
        first=date.fromisoformat(month+'-01')
        if len(month)!=7 or first.year<2000 or len(changes)>5000:raise ReportError('Mes o calendario inválido.')
        entries=json.loads(changes)
        if not isinstance(entries,dict):raise ReportError('Revisá el calendario.')
        exceptions={}
        kinds={}
        for key,times in entries.items():
            day=date.fromisoformat(key)
            if day.isoformat()!=key or key[:7]!=month:raise ReportError('Fecha fuera del mes seleccionado.')
            if isinstance(times,str):
                exceptions[key]=day_hours(times)
                kinds[key]=times
                continue
            if not isinstance(times,list) or len(times) not in (0,2):raise ReportError('Faltan horarios.')
            period=[minutes(t) for t in times]
            if period and period[1]<=period[0]:raise ReportError('El cierre debe ser posterior a la apertura.')
            if period!=schedule(day,{}):exceptions[key]=period
        if not any(schedule(first.replace(day=i),exceptions) for i in range(1,calendar.monthrange(first.year,first.month)[1]+1)):
            raise ReportError('El mes debe tener horas operativas.')
        with db() as q:
            if url:q('SELECT pg_advisory_xact_lock(2596190, 174)')
            else:q('BEGIN IMMEDIATE')
            tag='cal:'+month
            base=latest(q,tag)
            if version!=(base['id'] if base else 0):raise ReportError('El calendario cambió. Actualizá la página.')
            current=base or initial_calendar(month)
            if current['exceptions']!=exceptions or current.get('kinds',{})!=kinds:
                record=dict(calendarMonth=month,exceptions=exceptions,kinds=kinds,saved=datetime.now(zone).isoformat(timespec='seconds'))
                q('INSERT INTO total_informes(mes,datos) VALUES(?,?)',tag,json.dumps(record))
                current=latest(q,tag)
        return {'ok':True,'calendar':current}
    except ValueError as exc:
        raise invalid_report(exc) from None

def closed(x,exceptions=None):
    if not x:return False
    d=date.fromisoformat(x['cut'])
    if not finished(x,exceptions or {}):return False
    return d.day==calendar.monthrange(d.year,d.month)[1]
@app.get('/api',dependencies=[Depends(auth)])
def dashboard():
    if pending:return dict(today=str(today()),rows=[],pending=True)
    with db() as q:
        rows=[dict(json.loads(s),id=i) for i,s in q("SELECT id,datos FROM total_informes WHERE substr(mes,1,5)<>'foto:' ORDER BY mes DESC,id DESC").fetchall()]
        catalog=photo_index(q)
    calendars={}
    for r in rows:
        if 'calendarMonth' in r:calendars.setdefault(r['calendarMonth'],r)
    for m in SPECIAL_DAYS:calendars.setdefault(m,initial_calendar(m))
    rows=[r for r in rows if 'calendarMonth' not in r]
    # Adjuntos de cortes antiguos sin modificar sus registros históricos.
    extras={r['detailOf']:r for r in rows if 'detailOf' in r}
    rows=[r for r in rows if 'detailOf' not in r]
    for r in rows:
        extra=extras.get(r['id'])
        if extra:
            r['sellers']=extra['sellers']
            r['channels']=extra['channels']
    cuts={}
    for r in sorted(rows,key=lambda row:row['id']):
        cuts[r['cut']]=r['sales']
    return dict(today=str(today()),rows=with_comparisons(rows,calendars),catalog=catalog,cuts=cuts,calendars=calendars)

def matching_cut(cut):
    current=date.fromisoformat(cut)
    last=current.replace(day=1)-timedelta(days=1)
    return last.replace(day=current.day).isoformat() if current.day<=last.day else None

def with_comparisons(records,calendars=None):
    by_day={}
    reports=[]
    by_id={r["id"]:r for r in records}
    sources={}
    for row in sorted(records,key=lambda x:x['id']):
        sources[row['cut']]=row
        by_day[row['cut']]=dict(cut=row['cut'],goal=row['goal'],sales=row['sales'])
        if report_time(row):by_day[row['cut']]['cutTime']=report_time(row)
    for row in records:
        if row.get('reference'):continue
        target=matching_cut(row['cut'])
        report=dict(row,compareCut=target,comparison=by_day.get(target))
        report.pop('units',None)
        report['localChannels']=local_channels(row)
        exceptions=(calendars or {}).get(row['cut'][:7],{}).get('exceptions',{})
        report['complete']=closed(row,exceptions)
        parent=by_id.get(row.get('parent'))
        same=sources.get(target)
        # Solo restar un cierre completo del día inmediatamente anterior.
        before=(date.fromisoformat(row['cut'])-timedelta(days=1))
        prior=sources.get(before.isoformat())
        if before.month==date.fromisoformat(row['cut']).month and prior and prior['id']<row['id']:
            if finished(prior,exceptions):
                report['priorClose']=prior['sales']
        if same:report['comparisonId']=same['id']
        if same and same.get('sellers'):report['comparisonSellers']=same['sellers']
        for key,base in [('sameUnits',same),('priorUnits',parent)]:
            if not base:continue
            known=base.get('units') or {v['code']:v['qty'] for v in base.get('top',[])}
            report[key]={v['code']:known.get(v['code']) for v in row.get('top',[])}
        reports.append(report)
    return reports

def add_reference(report_id,goal,data,items=None):
    sellers=[]
    dates,cents,_=parse(data,False,{},sellers)
    goal=int(number(goal)*100)
    if goal<=0:raise ReportError('La meta vigente al corte debe ser positiva.')
    with db() as q:
        if url:q('SELECT pg_advisory_xact_lock(2596190, 174)')
        else:q('BEGIN IMMEDIATE')
        row=q('SELECT datos FROM total_informes WHERE id=?',report_id).fetchone()
        if not row or not json.loads(row[0]).get('month'):raise ReportError('Informe inexistente.')
        target=matching_cut(json.loads(row[0])['cut'])
        if not target or dates[0]!=dates[1].replace(day=1) or dates[1].isoformat()!=target:
            raise ReportError('El archivo debe cubrir exactamente el período indicado, desde el día 1.')
        m=target[:7]
        for (raw,) in q('SELECT datos FROM total_informes WHERE mes IN (?,?)',m,'ref:'+m).fetchall():
            if json.loads(raw)['cut']==target:raise ReportError('Ya hay un corte para esa fecha. Actualizá la página.')
        record=dict(reference=True,sellers=sellers,cut=target,goal=goal,sales=cents,saved=datetime.now(zone).isoformat(timespec='seconds'))
        if items:
            period,_,skus=parse(items,True)
            if period!=dates:raise ReportError('Las fechas de artículos no coinciden con la comparación.')
            record['units']={k:str(v['qty']) for k,v in skus.items()}
        q('INSERT INTO total_informes(mes,datos) VALUES(?,?)','ref:'+m,json.dumps(record))
    return {'id':report_id}

@app.post('/comparison',dependencies=[Depends(auth)])
async def comparison(req:Request):
    try:
        async with req.form(max_files=2,max_fields=3) as form:
            f=form.get('sales')
            if not getattr(f,'filename',None):raise ReportError('Seleccioná Ventas por Vendedor.')
            items=form.get('items')
            raw=await items.read(10485761) if getattr(items,'filename',None) else None
            return await run_in_threadpool(add_reference,int(form.get('report','0')),form.get('goal',''),await f.read(10485761),raw)
    except ValueError as exc:
        raise invalid_report(exc) from None

def attach_sellers(report_id,data):
    channels,sellers={},[]
    dates,cents,_=parse(data,False,channels,sellers)
    with db() as q:
        if url:q('SELECT pg_advisory_xact_lock(2596190, 174)')
        else:q('BEGIN IMMEDIATE')
        record=q('SELECT datos FROM total_informes WHERE id=?',report_id).fetchone()
        r=json.loads(record[0]) if record else {}
        if r.get('reference'):r['month']=r['cut'][:7]
        if not r.get('month'):raise ReportError('Informe inexistente.')
        tag='vend:'+str(report_id)
        if r.get('sellers') or q('SELECT id FROM total_informes WHERE mes=?',tag).fetchone():
            raise ReportError('Este corte ya tiene desglose. Actualizá la página.')
        if dates!=[date.fromisoformat(r['month']+'-01'),date.fromisoformat(r['cut'])] or cents!=r['sales']:
            raise ReportError('Las fechas o el total con IVA no coinciden con el corte seleccionado.')
        if r.get('counterConfirmed'):
            channels['counter']=channels.get('counter',0)+channels.pop('sellers',0)
        extra=dict(detailOf=report_id,sellers=sellers,channels=channels)
        q('INSERT INTO total_informes(mes,datos) VALUES(?,?)',tag,json.dumps(extra,ensure_ascii=False))
    return {'id':report_id}

@app.post('/sellers',dependencies=[Depends(auth)])
async def sellers_file(req:Request):
    try:
        async with req.form(max_files=1,max_fields=1) as form:
            f=form.get('sales')
            if not getattr(f,'filename',None):raise ReportError('Seleccioná Ventas por Vendedor.')
            return await run_in_threadpool(attach_sellers,int(form.get('report','0')),await f.read(10485761))
    except ValueError as exc:
        raise invalid_report(exc) from None

def save(m,form,files,daily=None,prior_daily=None,archive=False,validate_only=False):
    now=today()
    first=date.fromisoformat(m+'-01')
    if first>now or first.year<2000:raise ReportError('Revisá el mes seleccionado.')
    prev=previous(m)
    if archive and m>=now.strftime('%Y-%m'):raise ReportError('Elegí un mes anterior para completar el año.')
    if any(files[2:]) and not all(files[2:]):raise ReportError('Adjuntá las dos planillas del mes anterior.')
    current=pair(*files[:2],m,archive,now)
    prior=pair(*files[2:],prev,True,now) if all(files[2:]) else None
    stamp=datetime.now(zone)
    validate_time(current,form.get('cutTime'),stamp)
    if daily:current['daily']=daily_totals(daily,current['cut'],current['sales'])
    if form.get('days'):
        days=int(form['days'])
        if not 1<=days<=int(current['cut'][-2:]):raise ReportError('Revisá la cantidad de días operativos al corte.')
        current['days']=days
    for report in (current,prior):
        if report and form.get('counter')=='on':
            ch=report['channels']
            ch['counter']=ch.get('counter',0)+ch.pop('sellers',0)
            report['counterConfirmed']=True
    if validate_only:
        return dict(valid=True,saved=False,cut=current['cut'],sales=current['sales'],previous=bool(prior))
    with db() as q:
        if url:q('SELECT pg_advisory_xact_lock(2596190, 174)')
        else:q('BEGIN IMMEDIATE')
        def store(x,old,field,parent):
            raw=form.get(field,'')
            goal=int(number(raw)*100) if raw else (old or {}).get('goal')
            if goal is not None and goal<=0:raise ReportError('La meta debe ser positiva.')
            if old and x['cut']<old['cut']:raise ReportError('El corte es anterior al último guardado.')
            x.update(goal=goal,initial=(old or {}).get('initial') or goal,parent=parent)
            if old and x['cut']==old['cut']:
                if x['sales']==old['sales'] and 'daily' in old:x.setdefault('daily',old['daily'])
                if 'days' in old:x.setdefault('days',old['days'])
            x['saved']=stamp.isoformat(timespec='seconds')
            if old and all(old.get(k)==v for k,v in x.items() if k!='saved'):
                if report_time(x)==report_time(old):return old
            q('INSERT INTO total_informes(mes,datos) VALUES(?,?)',x['month'],json.dumps(x,ensure_ascii=False))
            return latest(q,x['month'])
        old=latest(q,prev)
        cur=latest(q,m)
        if str(cur['id'] if cur else 0)!=form.get('version'):raise ReportError('El informe cambió. Actualizá la página.')
        if archive:
            if closed(cur,month_calendar(q,m)):raise ReportError('Este mes ya tiene un cierre guardado.')
            current['archive']=True
            if cur and cur.get('counterConfirmed'):
                ch=current['channels']
                ch['counter']=ch.get('counter',0)+ch.pop('sellers',0)
                current['counterConfirmed']=True
        elif prior:
            if closed(old,month_calendar(q,prev)):raise ReportError('Ya existe un cierre anterior. Actualizá la página.')
            old=store(prior,old,'previousGoal',old['parent'] if old else None)
        elif not old:
            raise ReportError('Para empezar, adjuntá también las dos planillas del mes anterior.')
        if prior_daily and not closed(old,month_calendar(q,prev)):raise ReportError('El detalle anterior requiere un cierre completo.')
        if prior_daily:
            current['priorDaily']=daily_totals(prior_daily,old['cut'],old['sales'])
        elif cur and 'priorDaily' in cur:current['priorDaily']=cur['priorDaily']
        result=store(current,cur,'goal',old['id'] if old else None)
        result.pop('units',None)
        return result

@app.post('/validate-upload',dependencies=[Depends(auth)])
@app.post('/upload',dependencies=[Depends(auth)])
async def upload(req:Request):
    validate_only=req.url.path=='/validate-upload' or 'validate' in req.query_params
    try:
        async with req.form(max_files=6,max_fields=10) as form:
            if 'previewMonth' in form:
                validate_only=True
            month=form.get('previewMonth',form.get('month',''))
            files=[]
            for k in ['sales','items','previousSales','previousItems','daily','priorDaily']:
                f=form.get(k)
                files.append(await f.read(10485761) if getattr(f,'filename',None) else b'')
            return await run_in_threadpool(save,month,form,files[:4],*files[4:],validate_only=validate_only)
    except ValueError as exc:
        raise invalid_report(exc) from None

# Photos use a separate prefix in the append-only store. Reports never include image bytes.
def photo_index(q):
    return {k[5:]:i for k,i in q("SELECT mes,MAX(id) FROM total_informes WHERE substr(mes,1,5)='foto:' GROUP BY mes").fetchall()}

def clean_sku(code):
    code=code.strip().upper()
    if not re.fullmatch(r'[A-Z0-9][A-Z0-9._/+ -]{0,63}',code):
        raise ReportError('Revisá el código SKU.')
    return code

def store_photo(q,code,raw):
    code=clean_sku(code)
    if len(raw)>900000 or raw[:4]!=b'RIFF' or raw[8:12]!=b'WEBP' or len(raw)<32:
        raise ReportError('Imagen inválida. Seleccioná otra foto.')
    payload=json.dumps({'webp':base64.b64encode(raw).decode('ascii')})
    q('INSERT INTO total_informes(mes,datos) VALUES(?,?)','foto:'+code,payload)

def seed_photos(q):
    initial={k[10:]:v for k,v in os.environ.items() if k.startswith('SKU_IMAGE_') and v}
    if not initial:return
    if url:q('SELECT pg_advisory_xact_lock(2596190, 175)')
    existing=photo_index(q)
    for code,data in initial.items():
        if code not in existing:store_photo(q,code,base64.b64decode(data,validate=True))
    logging.getLogger('uvicorn.error').info('Catalog verified: %d/%d',len(set(initial)&set(photo_index(q))),len(initial))

@app.get('/photos/{photo_id}',dependencies=[Depends(auth)])
def photo(photo_id:int):
    with db() as q:
        record=q("SELECT datos FROM total_informes WHERE id=? AND substr(mes,1,5)='foto:'",photo_id).fetchone()
    if not record:raise HTTPException(404,'Foto no disponible.')
    return Response(base64.b64decode(json.loads(record[0])['webp']),media_type='image/webp')

@app.post('/photos',dependencies=[Depends(auth)])
def upload_photo(sku:str=Form(),image:str=Form(),version:int=Form()):
    try:
        code=clean_sku(sku)
        raw=base64.b64decode(image,validate=True)
        with db() as q:
            if url:q('SELECT pg_advisory_xact_lock(2596190, 175)')
            else:q('BEGIN IMMEDIATE')
            if photo_index(q).get(code,0)!=version:
                raise ReportError('La foto ya cambió. Actualizá la página.')
            store_photo(q,code,raw)
            return {'catalog':photo_index(q)}
    except ValueError as exc:
        raise invalid_report(exc) from None

@app.get('/annual',dependencies=[Depends(auth)])
def annual(year:int):
    now=today()
    if not 2000<=year<=now.year:raise HTTPException(422,'Año inválido.')
    periods=[]
    units=defaultdict(Decimal)
    sellers=defaultdict(int)
    with db() as q:
        # Un solo registro por mes, sin incluir comparaciones ni sumar cortes anteriores.
        snapshots={m:dict(json.loads(raw),id=ident) for m,ident,raw in q(
            'SELECT mes,id,datos FROM total_informes WHERE id IN '
            '(SELECT MAX(id) FROM total_informes WHERE mes BETWEEN ? AND ? GROUP BY mes)',
            f'{year}-01',f'{year}-12').fetchall()}
        for i in range(1,(now.month if year==now.year else 12)+1):
            m=f'{year}-{i:02}'
            r=snapshots.get(m)
            if not r:
                periods.append(dict(month=m))
                continue
            detail=r.get('sellers')
            if not detail:
                extra=latest(q,'vend:'+str(r['id']))
                detail=(extra or {}).get('sellers')
            for item in detail or []:
                sellers[(item.get('code',''),item.get('name',''))]+=item['sales']
            values=r.get('units')
            n=None
            if values is not None:
                n=Decimal(0)
                for code,qty in values.items():
                    v=Decimal(qty)
                    units[code]+=v
                    n+=v
            periods.append(dict(month=m,id=r['id'],cut=r['cut'],complete=closed(r,month_calendar(q,m)),sales=r['sales'],
                    units=str(n) if n is not None else None,detail=bool(detail)))
    used=[r for r in periods if 'id' in r]
    top=sorted(((k,v) for k,v in units.items() if v>0),key=lambda pair:(-pair[1],pair[0]))[:4]
    return dict(year=year,periods=periods,sales=sum(r['sales'] for r in used),
        units=str(sum(units.values(),Decimal(0))),top=[dict(code=k,qty=str(v)) for k,v in top],
        sellers=[dict(code=k,name=n,sales=v) for (k,n),v in sorted(sellers.items(),key=lambda t:-t[1])])

@app.post('/annual',dependencies=[Depends(auth)])
async def archive_month(req:Request):
    try:
        async with req.form(max_files=2,max_fields=3) as form:
            data=[]
            for key in ('sales','items'):
                f=form.get(key)
                if not getattr(f,'filename',None):raise ReportError('Faltan planillas de Zeta.')
                data.append(await f.read(10485761))
            result=await run_in_threadpool(save,form.get('month',''),{'version':form.get('version')},data+[b'',b''],archive=True)
            return {'id':result['id']}
    except ValueError as exc:
        raise invalid_report(exc) from None
