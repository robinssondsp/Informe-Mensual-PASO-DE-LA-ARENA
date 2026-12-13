const symbols={
 sales:'M5 22V2l3 2 4-2 4 2 3-2v20l-3-2-4 2-4-2z M9 8h6m-6 4h6m-6 4h3',
 goal:'M22 12a10 10 0 1 1-10-10 M18 12a6 6 0 1 1-6-6 M12 12L22 2m-5 1v4h4',
 gap:'M5 3h14M5 21h14M7 3v4l10 10v4M17 3v4L7 17v4',
 check:'M3 12l6 6L21 5',up:'M2 18l7-8 5 4 8-10m-7 0h7v7',
 down:'M2 6l7 8 5-4 8 10m-7 0h7v-7',flat:'M4 9h16M4 15h16',
 adjust:'M3 7h5m4 0h9M3 17h10m4 0h4M8 4h4v6H8zM13 14h4v6h-4z',
 compare:'M3 7h18l-4-4M21 17H3l4 4',
 past:'M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v5l4 2',
 now:'M3 5h18v16H3zM7 3v5m10-5v5M3 10h18M8 15l3 3 5-5',
 chart:'M3 20V12h4v8zM10 20V4h4v16zM17 20V8h4v12z',
 box:'M12 2l10 5v10l-10 5-10-5V7zM2 7l10 5 10-5M12 12v10M7 5l10 5v4',
 pie:'M10 3a9 9 0 1 0 11 11H10zM14 2v8h8a9 9 0 0 0-8-8z'
}
const trend=v=>v==null?'compare':v>0?'up':v<0?'down':'flat'
const icon=k=>'<svg class="symbol" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="'+symbols[k]+'"/></svg>'
function ring(r){
 const v=Math.min(1,Math.max(0,r??0))
 return '<svg class="ring" aria-hidden="true" viewBox="0 0 120 120"><g fill="none" stroke-width="13"><circle cx="60" cy="60" r="49" stroke="#dcebef"/><circle cx="60" cy="60" r="49" pathLength="100" stroke="#2596be" stroke-dasharray="'+v*100+' 100" transform="rotate(-90 60 60)"/></g><path d="'+symbols[r>=1?'check':'goal']+'" transform="translate(39 39) scale(1.75)" fill="none" stroke="#006e87" stroke-linejoin="round" stroke-linecap="round" stroke-width="1.8"/></svg>'
}
const $=s=>document.querySelector(s), form=$('form'), login=$('#login')
const post=(path,data)=>fetch(path,{method:'POST',headers:{'X-Total':'1'},body:data})
const money=n=>'$ '+(n/100).toLocaleString('es-UY',{minimumFractionDigits:2,maximumFractionDigits:2})
const pct=x=>(x*100).toLocaleString('es-UY',{minimumFractionDigits:2,maximumFractionDigits:2})+' %'
const change=x=>(x>0?'+':'')+pct(x)
const month=m=>new Date(m+'-01T12:00:00').toLocaleDateString('es-UY',{month:'long',year:'numeric'})
const date=d=>d.split('-').reverse().join('/')
const safe=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
let rows=[],today='',catalog={}
form.onsubmit=async e=>{
 e.preventDefault()
 const b=form.querySelector('button:not([type])'),error=form.querySelector('[role=alert]')
 error.textContent=''; b.disabled=true;b.textContent=login?'Ingresando…':'Validando…'
 try{
  const r=await post(login?'/login':'/upload',new FormData(form))
  if(!login&&r.status===401)return location.reload()
  if(!r.ok){let d=(await r.json()).detail;throw Error(typeof d==='string'?d:'Revisá los campos.')}
  if(login)return location.reload()
  const x=await r.json();await load(x.id);$('dialog').close()
 }catch(e){error.textContent=e.message}finally{b.disabled=false;b.textContent=login?'Ingresar →':'Guardar corte'}
}
function previousMonth(m){
 const d=new Date(m+'-01T12:00:00')
 d.setDate(0)
 return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')
}
function photoId(code){return catalog[code.trim().toUpperCase()]}
function thumbnail(code){
 const id=photoId(code)
 return '<button type="button" class="frame" data-sku="'+safe(code).replaceAll('"','&quot;')+'" aria-label="Foto de '+safe(code).replaceAll('"','&quot;')+'">'+(id?'<img alt="" src="/photos/'+Number(id)+'">':'<span>+ Foto</span>')+'</button>'
}
function ranking(x,label,m){
 const list=x?x.top.map((v,i)=>'<div class="product has-photo"><b>0'+(i+1)+'</b>'+thumbnail(v.code)+'<div><strong>'+safe(v.code)+'</strong><small>'+safe(v.name)+'</small><progress max="'+Number(x.top[0].qty)+'" value="'+Number(v.qty)+'"></progress></div><strong class="quantity">'+icon('box')+Number(v.qty).toLocaleString('es-UY')+'</strong></div>').join('')||'<p>Sin unidades positivas</p>':
 [1,2,3,4].map(i=>'<div class="product placeholder"><b>0'+i+'</b><span></span><strong>—</strong></div>').join('')
 return '<article class="card"><div class="tag">'+icon(label==='MES ANTERIOR'?'past':'now')+label+'</div><h2>'+month(m)+'</h2><small>'+(x?'Del 01 al '+date(x.cut)+' · Unidades netas':'Sin datos de artículos')+'</small>'+list+'</article>'
}
function points(x){
 const n=Math.round(x*10000)/100
 return (n>0?'+':'')+n.toLocaleString('es-UY',{minimumFractionDigits:2,maximumFractionDigits:2})+' pp'
}
function comparisonCard(x){
 const ref=x?.comparison
 const progress=(record,label,key)=>'<div class="comp-col"><div class="tag">'+icon(key)+label+'</div><strong>'+(record?pct(record.sales/record.goal):'—')+'</strong>'+
 (record?'<progress aria-label="'+label+'" max="1" value="'+Math.max(0,record.sales/record.goal)+'"></progress><small>'+money(record.sales)+' de '+money(record.goal)+'</small>':'<div class="empty-track"></div>')+'</div>'
 const diff=ref?points(x.sales/x.goal-ref.sales/ref.goal):'—'
 const note=!x?'La comparación aparecerá al cargar las ventas.':!x.compareCut?'El mes anterior no tiene un día '+x.cut.slice(-2)+'.':!ref?'Falta el acumulado del 01 al '+date(x.compareCut)+'.': 'Diferencia en puntos porcentuales del avance sobre cada meta.'
 return '<article class="card comparison"><div class="line"><h2>'+icon('compare')+'Avance al mismo día</h2><b>'+icon(trend(ref?x.sales/x.goal-ref.sales/ref.goal:null))+' '+diff+'</b></div><div class="duo">'+
 progress(ref,'MES ANTERIOR'+(x?.compareCut?' · '+date(x.compareCut):''),'past')+progress(x,'MES DEL INFORME'+(x?' · '+date(x.cut):''),'now')+
 '</div><div class="line note"><small>'+note+'</small>'+(x?.compareCut&&!ref?'<button type="button" id="add-ref">Cargar corte anterior</button>':'')+'</div></article>'
}
function render(id){
 const x=rows.find(v=>v.id==id), p=rows.find(v=>v.id===x?.parent)
 const m=x?.month||today.slice(0,7), prev=p?.month||previousMonth(m)
 const adj=x?x.goal/x.initial-1:null,ratio=x?x.sales/x.goal:null,delta=x?x.goal-x.sales:null
 const kpi=(key,a,b,c)=>'<article class="card stat"><div class="tag">'+icon(key)+a+'</div><div class="number">'+(b??'—')+'</div><small>'+c+'</small></article>'
 $('#report').innerHTML='<h2>'+month(m)+(x?' · Corte al '+date(x.cut):' · Sin datos cargados')+'</h2><div class="grid">'+
 kpi('sales','FACTURACIÓN CON IVA',x?money(x.sales):null,'Acumulado desde el día 1')+kpi('goal','META MENSUAL',x?money(x.goal):null,'Objetivo vigente')+
 kpi(x&&delta<=0?'check':'gap',x&&delta<0?'SOBRE LA META':'POR ALCANZAR',x?money(Math.abs(delta)):null,x&&delta<=0?'Meta alcanzada':'Saldo hasta la meta')+'</div>'+
 '<article class="card runway">'+ring(ratio)+'<div><div class="line"><strong>'+icon('pie')+'Avance mensual</strong><b>'+(x?pct(ratio):'—')+'</b></div>'+
 (x?'<progress aria-label="Avance mensual" max="1" value="'+Math.max(0,ratio)+'"></progress>':'<div class="empty-track"></div>')+
 '<div class="line"><small>0 %</small><small>100 %</small></div></div></article>'+
 comparisonCard(x)+'<div class="duo">'+kpi(trend(p?x.goal-p.goal:null),'META FRENTE A '+month(prev).toUpperCase(),p?change(x.goal/p.goal-1):null,p?icon('past')+' '+money(p.goal)+' → '+icon('goal')+' '+money(x.goal):'Sin comparación disponible')+
 kpi('adjust','REAJUSTE DEL MES',x?(adj?change(adj):'Sin variación'):null,x?icon('goal')+' Inicial '+money(x.initial)+' · '+icon(trend(adj))+' Diferencia '+money(x.goal-x.initial):'Meta inicial y diferencia')+'</div>'+
 '<h2 class="heading">'+icon('chart')+'Los 4 artículos más vendidos</h2><div class="duo">'+ranking(p,'MES ANTERIOR',prev)+ranking(x,'MES DEL INFORME',m)+'</div>'+
 '<footer>'+(x?'Zeta Software · Ventas por vendedor con IVA y artículos por cantidad · Guardado el '+date(x.saved.slice(0,10))+' a las '+x.saved.slice(11,19):'Para crear el primer informe, usá Subir datos y adjuntá las ventas por vendedor y por artículo de ambos meses.')+'</footer>'
 if($('#add-ref'))$('#add-ref').onclick=()=>{
  const f=$('#reference');f.reset()
  f.elements.report.value=x.id
  f.elements.goal.value=p?p.goal/100:''
  f.querySelector('[role=alert]').textContent=''
  $('#period').textContent='Exportá de Zeta desde el 01/'+date(x.compareCut).slice(3)+' hasta el '+date(x.compareCut)+'.'
  $('#compare-dialog').showModal()
 }
 $('#download').onclick=()=>exportReport(x,p,Number($('#size').value))
}
function configure(){
 const f=form.elements,m=f.month.value;if(!m)return
 const d=new Date(m+'-01T12:00:00');d.setDate(0)
 const prev=previousMonth(m)
 const old=rows.find(x=>x.month===prev),cur=rows.find(x=>x.month===m)
 const done=old&&Number(old.cut.slice(-2))===d.getDate()
 $('#prev').disabled=$('#prev').hidden=!!done
 $('#prev legend').textContent='Cierre de '+month(prev)
 $('#ready').textContent=done?'✓ Cierre guardado de '+month(prev):old?'El corte anterior es parcial. Cargá el cierre completo.':''
 $('#current').textContent=month(m); f.version.value=cur?.id||0
 f.goal.value=cur?cur.goal/100:'';f.previousGoal.value=old?old.goal/100:''
 $('#hint').textContent=cur?'Meta inicial '+money(cur.initial)+'. Cambiar la vigente registra el reajuste.':'La primera meta guardada será la meta inicial.'
 for(const i of form.querySelectorAll('[type=file]'))i.value=''
}
async function load(id){
 const r=await fetch('/api');if(r.status===401)return location.reload()
 if(!r.ok)throw Error('No se pudo consultar el historial.')
 const data=await r.json();rows=data.rows;today=data.today;catalog=data.catalog||{}
 if(data.pending){$('#report').innerHTML='<article class="card empty"><div class="tag">CONFIGURACIÓN INICIAL</div><h2>Falta conectar la base de datos</h2><p>La carga de informes se habilitará cuando esté disponible el almacenamiento permanente.</p></article>';return}
 const select=$('#history');select.replaceChildren()
 for(const x of rows)select.add(new Option(date(x.cut)+' · #'+x.id,x.id))
 if(rows.length){
  const last=rows.reduce((a,b)=>a.id>b.id?a:b)
  select.value=String(id??last.id)
 }
 select.hidden=$('#print').hidden=$('#size').hidden=$('#download').hidden=!rows.length
 select.onchange=()=>render(select.value)
 $('#catalog-open').disabled=false;$('#open').disabled=false;render(select.value)
}
if(!login){
 $('#cancel-ref').onclick=()=>$('#compare-dialog').close()
 $('#reference').onsubmit=async e=>{
  e.preventDefault()
  const f=e.currentTarget,b=f.querySelector('button:not([type])'),error=f.querySelector('[role=alert]')
  b.disabled=true;error.textContent=''
  try{
   const r=await post('/comparison',new FormData(f))
   if(r.status===401)return location.reload()
   const data=await r.json()
   if(!r.ok)throw Error(data.detail||'No se pudo guardar el corte.')
   await load(data.id);$('#compare-dialog').close()
  }catch(err){error.textContent=err.message}finally{b.disabled=false}
 }
 $('#logout').onclick=async()=>{await post('/logout');location.reload()}
 $('#print').onclick=()=>window.print()
 $('#open').onclick=()=>{form.reset();form.querySelector('[role=alert]').textContent='';form.elements.month.value=form.elements.month.max=today.slice(0,7);configure();$('dialog').showModal()}
 $('#close').onclick=()=>$('dialog').close()
 form.elements.month.onchange=configure
 load().catch(e=>$('#error').textContent=e.message)
}

if(login){
 const password=$('#password'), toggle=$('#toggle-password')
 function showPassword(visible){
  password.type=visible?'text':'password'
  toggle.title=visible?'Ocultar contraseña':'Mostrar contraseña'
  toggle.setAttribute('aria-label',toggle.title)
 }
 toggle.addEventListener('click',()=>showPassword(password.type==='password'))
 login.addEventListener('submit',()=>showPassword(false))
 window.addEventListener('pagehide',()=>showPassword(false))
}
