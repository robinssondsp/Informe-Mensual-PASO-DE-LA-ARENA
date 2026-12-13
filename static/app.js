const $=s=>document.querySelector(s), form=$('form'), login=$('#login')
const post=(path,data)=>fetch(path,{method:'POST',headers:{'X-Total':'1'},body:data})
const money=n=>'$ '+(n/100).toLocaleString('es-UY',{minimumFractionDigits:2,maximumFractionDigits:2})
const pct=x=>(x*100).toLocaleString('es-UY',{minimumFractionDigits:2,maximumFractionDigits:2})+' %'
const change=x=>(x>0?'+':'')+pct(x)
const month=m=>new Date(m+'-01T12:00:00').toLocaleDateString('es-UY',{month:'long',year:'numeric'})
const date=d=>d.split('-').reverse().join('/')
const safe=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
let rows=[],today=''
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
function ranking(x,label){
 return '<article class="card"><div class="tag">'+label+'</div><h2>'+month(x.month)+'</h2><small>Del 01 al '+date(x.cut)+' · Unidades netas</small>'+
 (x.top.map((v,i)=>'<div class="product"><b>0'+(i+1)+'</b><div><strong>'+safe(v.code)+'</strong><small>'+safe(v.name)+'</small><progress max="'+Number(x.top[0].qty)+'" value="'+Number(v.qty)+'"></progress></div><strong>'+Number(v.qty).toLocaleString('es-UY')+'</strong></div>').join('')||'<p>Sin unidades positivas</p>')+'</article>'
}
function render(id){
 const x=rows.find(v=>v.id==id), p=rows.find(v=>v.id===x?.parent)
 if(!x){$('#report').innerHTML='<article class="card empty"><div class="tag">PRIMER INFORME</div><h2>Cargá tus ventas para comenzar</h2><p>Necesitás las ventas por vendedor y por artículo del mes anterior y del mes en curso.</p><button id="start">Subir datos</button></article>';$('#start').onclick=()=>$('#open').click();return}
 const adj=x.goal/x.initial-1,ratio=x.sales/x.goal,delta=x.goal-x.sales
 const kpi=(a,b,c)=>'<article class="card stat"><div class="tag">'+a+'</div><div class="number">'+b+'</div><small>'+c+'</small></article>'
 $('#report').innerHTML='<h2>'+month(x.month)+' · Corte al '+date(x.cut)+'</h2><div class="grid">'+
 kpi('FACTURACIÓN CON IVA',money(x.sales),'Acumulado desde el día 1')+kpi('META MENSUAL',money(x.goal),'Objetivo vigente')+
 kpi(delta>=0?'POR ALCANZAR':'SOBRE LA META',money(Math.abs(delta)),delta>0?'Saldo hasta la meta':'Meta alcanzada')+'</div>'+
 '<article class="card runway"><div class="line"><strong>Avance mensual</strong><b>'+pct(ratio)+'</b></div><progress max="1" value="'+Math.max(0,ratio)+'"></progress><div class="line"><small>0 %</small><small>100 %</small></div></article>'+
 '<div class="duo">'+(p? kpi('META FRENTE A '+month(p.month).toUpperCase(),change(x.goal/p.goal-1),money(p.goal)+' → '+money(x.goal)):'')+
 kpi('REAJUSTE DEL MES',adj?change(adj):'Sin variación','Meta inicial '+money(x.initial)+' · Diferencia '+money(x.goal-x.initial))+'</div>'+
 '<h2 class="heading">Los 4 artículos más vendidos</h2><div class="duo">'+(p?ranking(p,'MES ANTERIOR'):'')+ranking(x,'MES DEL INFORME')+'</div>'+
 '<footer>Zeta Software · Ventas por vendedor con IVA y artículos por cantidad · Guardado el '+date(x.saved.slice(0,10))+' a las '+x.saved.slice(11,19)+'</footer>'
}
function configure(){
 const f=form.elements,m=f.month.value;if(!m)return
 const d=new Date(m+'-01T12:00:00');d.setDate(0)
 const prev=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')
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
 const data=await r.json();rows=data.rows;today=data.today
 if(data.pending){$('#report').innerHTML='<article class="card empty"><div class="tag">CONFIGURACIÓN INICIAL</div><h2>Falta conectar la base de datos</h2><p>La carga de informes se habilitará cuando esté disponible el almacenamiento permanente.</p></article>';return}
 const select=$('#history');select.replaceChildren()
 for(const x of rows)select.add(new Option(date(x.cut)+' · #'+x.id,x.id))
 if(id)select.value=id
 select.hidden=$('#print').hidden=!rows.length
 select.onchange=()=>render(select.value)
 $('#open').disabled=false;render(select.value)
}
if(!login){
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
