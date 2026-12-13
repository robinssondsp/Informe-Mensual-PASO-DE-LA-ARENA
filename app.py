import os, json, sqlite3, secrets, hmac, hashlib, time, calendar
from collections import defaultdict
from contextlib import contextmanager,asynccontextmanager
from datetime import date,datetime,timedelta
from zoneinfo import ZoneInfo
from pathlib import Path
from dotenv import load_dotenv
from fastapi import FastAPI, Request, HTTPException, Depends, Form
from fastapi.responses import FileResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from starlette.concurrency import run_in_threadpool
from zeta import pair,number
load_dotenv()
url=os.getenv('DATABASE_URL')
prod=bool(os.getenv('RENDER') or os.getenv('PRODUCTION'))
key=os.environ['SECRET_KEY'].encode()
encoded=os.environ['PASSWORD_HASH']
pending=prod and not url
if len(key)<32: raise RuntimeError('Revisar SECRET_KEY y DATABASE_URL')
zone=ZoneInfo('America/Montevideo')
def today():return datetime.now(zone).date()

@contextmanager
def db():
    if pending:raise HTTPException(503,'Falta conectar la base de datos.')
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
    yield
app=FastAPI(lifespan=lifespan,docs_url=None,redoc_url=None,openapi_url=None)
app.mount('/static',StaticFiles(directory='static'))
attempts=defaultdict(list)

@app.middleware('http')
async def headers(req,call):
    if req.method=='POST':
        if req.headers.get('sec-fetch-site','same-origin')!='same-origin' or req.headers.get('x-total')!='1':
            from fastapi.responses import JSONResponse
            return JSONResponse({'detail':'Origen no permitido.'},403)
        if int(req.headers.get('content-length','0'))>42*1024**2:
            from fastapi.responses import JSONResponse
            return JSONResponse({'detail':'Máximo 10 MB por archivo.'},413)
    res=await call(req)
    res.headers.update({'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"})
    return res

def sign(value):return hmac.new(key,(value+encoded).encode(),hashlib.sha256).hexdigest()
def auth(req:Request):
    value,_,sig=req.cookies.get('sesion','').partition('.')
    if not value.isascii() or not sig.isascii() or not hmac.compare_digest(sign(value),sig) or int(value.split('-')[0])<time.time():raise HTTPException(401,'Ingresá nuevamente.')

@app.post('/login')
def login(req:Request,user:str=Form(),password:str=Form()):
    ip=req.client.host if req.client else 'local'
    now=time.time()
    attempts[ip]=[t for t in attempts[ip] if t>now-300]
    if len(attempts[ip])>=8:raise HTTPException(429,'Esperá cinco minutos para volver a intentar.')
    attempts[ip].append(now)
    salt,digest=encoded.split(':')
    if not hmac.compare_digest(hashlib.pbkdf2_hmac('sha256',password.encode(),salt.encode(),600000).hex(),digest) or user!='Vendedor':
        raise HTTPException(401,'Usuario o clave incorrectos.')
    attempts.pop(ip,None)
    token=str(int(now)+28800)+'-'+secrets.token_hex(12)
    res=RedirectResponse('/',303)
    res.set_cookie('sesion',token+'.'+sign(token),httponly=True,secure=prod,samesite='strict',max_age=28800)
    return res

@app.post('/logout')
def logout():
    res=RedirectResponse('/',303)
    res.delete_cookie('sesion')
    return res
@app.get('/')
def index(req:Request):
    try:auth(req)
    except HTTPException:return FileResponse('login.html')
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
def closed(x):
    if not x:return False
    d=date.fromisoformat(x['cut'])
    return d.day==calendar.monthrange(d.year,d.month)[1]
@app.get('/api',dependencies=[Depends(auth)])
def dashboard():
    if pending:return dict(today=str(today()),rows=[],pending=True)
    with db() as q:
        rows=[dict(json.loads(s),id=i) for i,s in q('SELECT id,datos FROM total_informes ORDER BY mes DESC,id DESC').fetchall()]
    return dict(today=str(today()),rows=rows)

def save(m,form,files):
    now=today()
    first=date.fromisoformat(m+'-01')
    if first>now or first.year<2000:raise ValueError('Revisá el mes seleccionado.')
    prev=previous(m)
    current=pair(*files[:2],m,False,now)
    prior=pair(*files[2:],prev,True,now) if all(files[2:]) else None
    with db() as q:
        if url:q('SELECT pg_advisory_xact_lock(2596190, 174)')
        else:q('BEGIN IMMEDIATE')
        def store(x,old,field,parent):
            goal=int(number(form.get(field,''))*100)
            if goal<=0:raise ValueError('La meta debe ser positiva.')
            if old and x['cut']<old['cut']:raise ValueError('El corte es anterior al último guardado.')
            x.update(goal=goal,initial=old['initial'] if old else goal,parent=parent)
            if old and all(old[k]==v for k,v in x.items()):return old
            x['saved']=datetime.now(zone).isoformat(timespec='seconds')
            q('INSERT INTO total_informes(mes,datos) VALUES(?,?)',x['month'],json.dumps(x,ensure_ascii=False))
            return latest(q,x['month'])
        old=latest(q,prev)
        cur=latest(q,m)
        if str(cur['id'] if cur else 0)!=form.get('version'):raise ValueError('El informe cambió. Actualizá la página.')
        if not closed(old):
            if not prior:raise ValueError('Falta el cierre del mes anterior.')
            old=store(prior,old,'previousGoal',old['parent'] if old else None)
        elif prior:raise ValueError('Ya existe un cierre anterior. Actualizá la página.')
        return store(current,cur,'goal',old['id'])

@app.post('/upload',dependencies=[Depends(auth)])
async def upload(req:Request):
    try:
        async with req.form(max_files=4,max_fields=8) as form:
            files=[]
            for k in ['sales','items','previousSales','previousItems']:
                f=form.get(k)
                files.append(await f.read(10485761) if getattr(f,'filename',None) else b'')
            return await run_in_threadpool(save,form.get('month',''),form,files)
    except ValueError as e:raise HTTPException(422,str(e))
