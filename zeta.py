import re, unicodedata, calendar
from datetime import datetime, date
from decimal import Decimal, InvalidOperation
from io import BytesIO
from zipfile import ZipFile
import openpyxl
import xlrd

class ReportError(ValueError):
    """Only curated messages may be shown to users."""

def norm(s):
    return ''.join(c for c in unicodedata.normalize('NFD',str(s or '').strip().upper()) if not unicodedata.combining(c))

def number(x):
    try:
        if isinstance(x,str) and ',' in x:
            x=x.replace('.','').replace(',','.')
        n=Decimal(str(x).replace('$','').strip())
        if not n.is_finite() or abs(n)>10**12 or n!=n.quantize(Decimal('.01')):
            raise ValueError
        return n
    except (InvalidOperation, ValueError):
        raise ReportError('Hay un importe o cantidad inválidos.')

def read(data):
    if len(data)>10*1024**2: raise ReportError('El archivo supera 10 MB.')
    try:
        if data.startswith(b'PK'):
            with ZipFile(BytesIO(data)) as z:
                entries=z.infolist()
                if len(entries)>2000: raise ValueError
                names={i.filename.casefold() for i in entries}
                if len(names)!=len(entries) or 'xl/workbook.xml' not in names: raise ValueError
                if any(i.flag_bits & 1 or i.filename.casefold().endswith('vbaproject.bin') for i in entries): raise ValueError
                if '[content_types].xml' not in names: raise ValueError
                if any(n.startswith(('/', 'xl/activex/', 'xl/embeddings/', 'xl/macrosheets/'))
                       or '\\' in n or '..' in n.split('/') for n in names): raise ValueError
                if sum(i.file_size for i in z.infolist())>60*1024**2: raise ValueError
                types=z.read('[Content_Types].xml').lower()
                if any(k in types for k in (b'macroenabled',b'vbaproject',b'activex')): raise ValueError
            w=openpyxl.load_workbook(BytesIO(data),data_only=True,read_only=True,keep_links=False)
            try:
                s=w.worksheets[0]
                if (s.max_row or 0)>50000 or (s.max_column or 0)>100: raise ValueError
                if not s.max_row or not s.max_column: s.calculate_dimension(force=True)
                if s.max_row>50000 or s.max_column>100: raise ValueError
                return list(s.iter_rows(max_row=s.max_row,max_col=s.max_column,values_only=True))
            finally: w.close()
        if not data.startswith(bytes.fromhex('d0cf11e0a1b11ae1')): raise ValueError
        book=xlrd.open_workbook(file_contents=data,on_demand=True)
        try:
            s=book.sheet_by_index(0)
            if s.nrows>50000 or s.ncols>100: raise ValueError
            return [s.row_values(i) for i in range(s.nrows)]
        finally:
            book.release_resources()
    except Exception:
        raise ReportError('Excel inválido o demasiado grande. Usá el XLSX o XLS original de Zeta.')

def parse(data, items, channels=None, sellers=None):
    rows=read(data)
    title=' '.join(norm(v) for r in rows[:4] for v in r)
    kind='ARTICULO' if items else 'VENDEDOR'
    if 'VENTAS POR '+kind not in title: raise ReportError('Se esperaba Ventas por '+('Artículo' if items else 'Vendedor')+'.')
    if not items and ('IVA INCLUIDO' not in title or 'EXPRESADOS EN $' not in title):
        raise ReportError('Exportá Ventas por Vendedor en pesos con IVA incluido.')
    ds=re.findall(r'\b\d{1,2}/\d{1,2}/(?:\d{4}|\d{2})\b',title)
    if len(ds)!=2: raise ReportError('No se pudo identificar el período de Zeta.')
    dates=[datetime.strptime(d,'%d/%m/%Y' if len(d.split('/')[-1])==4 else '%d/%m/%y').date() for d in ds]
    for i,r in enumerate(rows[:20]):
        h=list(map(norm,r))
        if {kind,'NOMBRE','TOTAL $','CANTIDAD' if items else 'COMPROBANTES'}<=set(h): break
    else: raise ReportError('Faltan columnas requeridas de Zeta.')
    total=Decimal(0)
    skus={}
    for j,row in enumerate(rows[i+1:],i+2):
        d=dict(zip(h,row))
        raw=d['TOTAL $']
        if not d[kind] and not d['NOMBRE']:
            if raw in (None,''):continue
            if total!=number(raw):raise ReportError('El detalle no coincide con el total de Zeta.')
            if items and sum(v['qty'] for v in skus.values())!=number(d['CANTIDAD']):
                raise ReportError('La suma de unidades difiere del total de Zeta.')
            break
        amount=number(raw)
        total+=amount
        if not items and channels is not None:
            name=' '.join(norm(d['NOMBRE']).split())
            if re.match(r'^(MERCADO ?LIBRE|MELI)($|[ -])',name):
                key='ml'
            elif re.match(r'^DISTRIBUCION($|[ -])',name):key='dist'
            elif name=='MOSTRADOR':key='counter'
            elif 'IMPORTADORES' in name or 'TIENDA OFICIAL' in name:key='official'
            elif not name or name=='SIN VENDEDOR':key='other'
            else:key='sellers'
            channels[key]=channels.get(key,0)+int(amount*100)
            if sellers is not None:
                def qty(field):
                    value=d.get(field)
                    return str(number(value)) if value not in ('',None) else None
                sellers.append(dict(code=str(d[kind] if d[kind] is not None else '').strip(),
                    name=str(d['NOMBRE'] or '').strip(),sales=int(amount*100),
                    items=qty('ARTICULOS'),receipts=qty('COMPROBANTES')))
        if items:
            code=str(d[kind] or '').strip().upper()
            if not code:raise ReportError(f'Falta el SKU en la fila {j}.')
            item=skus.setdefault(code,dict(code=code,name=str(d['NOMBRE'] or code).strip(),qty=Decimal(0)))
            item['qty']+=number(d['CANTIDAD'])
    else:raise ReportError('No se encontró la fila total de Zeta.')
    return dates,int(total*100),skus

def pair(sales,products,month,complete,today):
    channels={}
    sellers=[]
    dates,cents,_=parse(sales,False,channels,sellers)
    other,_,skus=parse(products,True)
    if dates!=other:raise ReportError('Las dos planillas deben tener las mismas fechas.')
    a,b=dates
    if a!=date.fromisoformat(month+'-01') or b<a or b.strftime('%Y-%m')!=month or b>today:
        raise ReportError('Exportá desde el día 1 hasta el corte del mismo mes, sin fechas futuras.')
    if complete and b.day!=calendar.monthrange(b.year,b.month)[1]:
        raise ReportError('El mes anterior debe incluir hasta el último día calendario.')
    best=sorted((v for v in skus.values() if v['qty']>0),key=lambda v:(-v['qty'],v['code']))[:4]
    return dict(month=month,cut=b.isoformat(),sales=cents,channels=channels,sellers=sellers,units={k:str(v['qty']) for k,v in skus.items()},top=[dict(x,qty=str(x['qty'])) for x in best])

def daily_totals(data,cut,sales):
    rows=read(data)
    end=date.fromisoformat(cut)
    values={}
    for i,row in enumerate(rows[:20]):
        h=list(map(norm,row))
        if 'FECHA' in h and 'TOTAL $' in h:break
    else:raise ReportError('El detalle diario necesita las columnas Fecha y Total $.')
    for row in rows[i+1:]:
        d=dict(zip(h,row))
        day=d.get('FECHA')
        if not day and d.get('TOTAL $') in ('',None):continue
        if isinstance(day,datetime):day=day.date()
        if not isinstance(day,date):
            try:day=datetime.strptime(str(day).strip(),'%d/%m/%Y').date()
            except ValueError:raise ReportError('Usá fechas DD/MM/AAAA en el detalle diario.')
        if not end.replace(day=1)<=day<=end or day.day in values:
            raise ReportError('El detalle diario tiene fechas repetidas o fuera del período.')
        values[day.day]=int(number(d.get('TOTAL $'))*100)
    if len(values)!=end.day:raise ReportError('Faltan días en el detalle diario. Incluí ceros para días sin ventas.')
    if sum(values.values())!=sales:raise ReportError('El detalle diario no coincide con la facturación con IVA.')
    return [values[d] for d in range(1,end.day+1)]
