const symbols={
 shop:'M3 10v11h18V10M2 10l2-7h16l2 7q-2 4-5 0-2 4-5 0-2 4-5 0-3 4-5 0M9 21v-6h6v6',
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
 deducted:'M20.8 13A9.5 9.5 0 1 0 13 21.3M11.5 6v6l3 2M15 19h7',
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
const safe=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
let rows=[],today='',catalog={}
const checkFilesOnly=!login && new URLSearchParams(location.search).get('validar')==='1'
if(checkFilesOnly) form.querySelector('button:not([type])').textContent='Validar sin guardar'
form.onsubmit=async e=>{
 e.preventDefault()
 const b=form.querySelector('button:not([type])'),error=form.querySelector('[role=alert]')
 error.textContent=''; b.disabled=true;b.textContent=login?'Ingresando…':'Validando…'
 try{
  const data=new FormData(form)
  if(checkFilesOnly){
   data.set('previewMonth',data.get('month'))
   data.delete('month')
   data.delete('version')
  }
  const r=await post(login?'/login':checkFilesOnly?'/upload?validate=1':'/upload',data)
  if(!login&&r.status===401)return location.reload()
  if(!r.ok){let d=(await r.json()).detail;throw Error(typeof d==='string'?d:'Revisá los campos.')}
  if(login)return location.reload()
  const x=await r.json()
  if(checkFilesOnly){
   if(!x.valid || x.saved!==false)throw Error('No se pudo confirmar la validación.')
   error.textContent='Planillas validadas · '+date(x.cut)+' · '+money(x.sales)+' · Sin guardar'
   return
  }
  await load(x.id);$('dialog').close()
 }catch(e){error.textContent=e.message}finally{b.disabled=false;b.textContent=login?'Ingresar →':checkFilesOnly?'Validar sin guardar':'Guardar corte'}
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
let cuts={},calendars={}
function shiftFor(day,exceptions=calendars[day.slice(0,7)]?.exceptions){
 if(exceptions?.[day])return exceptions[day]
 const weekday=new Date(day+'T12:00:00Z').getUTCDay()
 return weekday===0?[]:[540,weekday===6?780:1080]
}
const hues=['#057387','#af630e','#325392','#775699','#426675','#867263']
// El corte queda fijo en la hora local de la planilla o de su carga en Montevideo.
function workTime(cut,clock,exceptions=calendars[cut.slice(0,7)]?.exceptions){
 const [year,month,day]=cut.split('-').map(Number)
 const length=new Date(Date.UTC(year,month,0)).getUTCDate()
 const [h,min]=(clock||'23:59').split(':').map(Number)
 let total=0,used=0,days=0,shift=0,worked=0
 for(let i=1;i<=length;i++){
  const [start=0,end=0]=shiftFor(cut.slice(0,8)+String(i).padStart(2,'0'),exceptions)
  const minutes=end-start
  total+=minutes
  if(i>day)continue
  const part=i===day?Math.min(minutes,Math.max(0,h*60+min-start)):minutes
  used+=part
  if(part>0)days++
  if(i===day){shift=minutes;worked=part}
 }
 return {total,used,days,shift,worked,elapsed:total?used/total:0}
}
// Se compara el mismo mes completo, incluso si el corte es anterior a un feriado.
function deductedHours(m){
 const calendar=calendars[m]
 if(!Object.values(calendar?.kinds||{}).some(kind=>['holiday','agreement','half'].includes(kind)))return null
 const regular=workTime(m+'-01',null,{}).total
 const adjusted=workTime(m+'-01').total
 const minutes=Math.max(0,regular-adjusted)
 return {regular,adjusted,minutes,share:minutes/regular}
}
function cutClock(r){
 if(!r)return null
 return r.cutTime||(r.saved?.slice(0,10)===r.cut?r.saved.slice(11,16):null)||null
}
function timeLabel(r){
 const t=cutClock(r),w=workTime(r.cut,t)
 if(!w.shift)return 'Cerrado'
 if(w.worked===w.shift)return 'Cierre'
 return t+' h'
}
function hours(n){
 return Math.floor(n/60)+' h'+(n%60?' '+(n%60)+' min':'')
}
function montevideoNow(){
 const parts=new Intl.DateTimeFormat('es-UY',{timeZone:'America/Montevideo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date())
 const get=key=>parts.find(v=>v.type===key).value
 return {cut:get('year')+'-'+get('month')+'-'+get('day'),clock:get('hour')+':'+get('minute')}
}
function refreshWorkClock(){
 const node=$('#live-work')
 if(!node||!node.dataset?.cut)return
 const now=montevideoNow()
 const w=workTime(now.cut,now.clock)
 node.textContent=now.cut.slice(0,7)===node.dataset.cut.slice(0,7)&&w.used>Number(node.dataset.used)?
  'Ahora en Uruguay · '+pct(w.elapsed)+' del horario mensual. Ventas al corte guardado.':''
}
function metrics(x,p){
 if(!x)return {series:[[],[]],channels:[]}
 const day=Number(x.cut.slice(-2)),[year,m]=x.month.split('-').map(Number)
 const length=new Date(year,m,0).getDate()
 const work=workTime(x.cut,cutClock(x)),days=x.days??workTime(x.cut,cutClock(x),{}).days
 const target=x.goal*work.elapsed
 const goalLine=Array.from({length:x.goal?day:0},(_,i)=>{
  const d=x.month+'-'+String(i+1).padStart(2,'0')
  return [i+1,Math.round(x.goal*workTime(d,i+1===day?cutClock(x):null).elapsed)]
 })
 const achieved=target>0?x.sales/target:null
 const todaySales=x.daily?.[day-1]??(day===1?x.sales:x.priorClose!=null?x.sales-x.priorClose:null)
 const shiftTarget=x.goal*work.shift/work.total
 const dailyRate=todaySales!=null&&shiftTarget>0?todaySales/shiftTarget:null
 function series(r,detail){
  if(!r)return []
  if(detail){
   let sum=0
   return detail.map((value,i)=>[i+1,sum+=value])
  }
  const points=Object.entries(cuts).filter(([d])=>d.startsWith(r.month+'-')&&d<r.cut)
   .map(([d,v])=>[Number(d.slice(-2)),v])
  return [...points,[Number(r.cut.slice(-2)),r.sales]].sort((a,b)=>a[0]-b[0])
 }
 let prev=series(p,x.priorDaily||p?.daily)
 const cur=series(x,x.daily)
 const conflict=!!x.comparison&&prev.some(([d,v])=>d===day&&v!==x.comparison.sales)
 if(conflict)prev=series(p,null)
 if(x.comparison)prev=[...prev.filter(([d])=>d!==day),[day,x.comparison.sales]].sort((l,r)=>l[0]-r[0])
 const prior=x.comparison?.sales??prev.find(([d])=>d===day)?.[1]
 const diff=prior==null?null:x.sales-prior
 const names=x.localChannels?{counter:'Mostrador',dist:'Distribución',ml:'MeLi Paso de la Arena',official:'Tienda oficial',other:'Otros / excluidos'}:{counter:'Mostrador',dist:'Distribución',ml:'Mercado Libre',official:'Tienda oficial',sellers:'Vendedores',other:'Otros / sin asignar'}
 const source=x.localChannels?.channels??x.channels
 const channels=Object.keys(names).map((key,i)=>({key,name:names[key],color:hues[i],value:source?.[key]})).filter(a=>a.value!=null)
 const valid=x.sales>0&&channels.every(a=>a.value>=0)&&channels.reduce((total,a)=>total+a.value,0)===x.sales
 return {days,day,length,avg:days?money(x.sales/days):'—',elapsed:work.elapsed,work,target,achieved,shiftTarget,todaySales,dailyRate,ratio:x.goal?x.sales/x.goal:null,
  prior,diff,variation:prior>0?change(diff/prior):'—',channels,valid,series:[prev,cur,goalLine],gap:x.goal?x.sales-Math.round(target):null,
  conflict}
}
function skuChange(x,v){
 const same=x.sameUnits?.[v.code]
 const base=same??x.priorUnits?.[v.code]
 if(base==null)return 'Sin dato anterior'
 const period=same!=null?'mismo día':'mes anterior'
 return Number(base)>0?change(Number(v.qty)/Number(base)-1)+' vs. '+period:'Base no positiva · '+period
}
function ranking(x,label,m,scale,current){
 const list=x?x.top.map((v,i)=>`<div class="product has-photo"><b class="medal place${i+1}">${i+1}</b>${thumbnail(v.code)}<div><strong>${safe(v.code)}</strong><small>${safe(v.name)}</small><progress aria-label="Unidades frente al máximo de ambos períodos" max="${scale}" value="${Number(v.qty)}"></progress>${current?'<small class="sku-diff">'+skuChange(x,v)+'</small>':''}</div><strong class="quantity">${icon('box')}${Number(v.qty).toLocaleString('es-UY')}</strong></div>`).join('')||'<p>Sin unidades positivas</p>':
 [1,2,3,4].map(i=>'<div class="product placeholder"><b>0'+i+'</b><span></span><strong>—</strong></div>').join('')
 return '<article class="card"><div class="tag">'+icon(current?'now':'past')+label+'</div><h2>'+month(m)+'</h2><small>'+(x?'Del 01 al '+date(x.cut)+' · Unidades netas':'Sin datos de artículos')+'</small>'+list+'</article>'
}
function bounds(series){
 const all=series.flat()
 return {max:Math.max(1,...all.map(a=>a[1])),min:Math.min(0,...all.map(a=>a[1])),last:Math.max(2,...all.map(a=>a[0]))}
}
function lineChart(a){
 const {max,min,last}=bounds(a.series)
 const X=d=>88+(d-1)*384/(last-1),Y=n=>20+174*(max-n)/(max-min)
 const hues=['#576f86','#00788a','#aa5800']
 let svg='<svg viewBox="0 0 490 228" role="img" aria-label="Ventas acumuladas en pesos por día de corte">'
 for(let i=0;i<4;i++){
  const v=min+(max-min)*i/3
  svg+=`<path d="M88 ${Y(v)}H472" stroke="#b5cbd4"/><text text-anchor="end" x="80" y="${Y(v)+4}">${(v/100).toLocaleString('es-UY',{notation:'compact',maximumFractionDigits:1})}</text>`
 }
 for(const d of Array.from(new Set([1,Math.ceil(last/2),last])))svg+=`<text x="${X(d)}" y="218" text-anchor="middle">${d}</text>`
 a.series.forEach((data,i)=>{
  if(!data.length)return
  svg+=`<polyline points="${data.map(([d,v])=>X(d)+','+Y(v)).join(' ')}" stroke="${hues[i]}" stroke-width="${i?3:2.5}" stroke-dasharray="${['6 4','none','3 4'][i]}" fill="none"/>`
  for(const [d,v] of data)svg+=`<circle cx="${X(d)}" cy="${Y(v)}" r="${[5.5,4,2.4][i]}" stroke="white" fill="${hues[i]}"><title>${['Anterior','Actual','Meta proporcional'][i]} · Día ${d} · ${money(v)}</title></circle>`
 })
 return svg+'</svg>'
}
function analytics(x,a){
 const legend=a.series.slice(0,2).map((s,i)=>`<span class="key${i}">${i?'Actual':'Anterior'} · ${s.length} ${s.length===1?'corte':'cortes'}</span>`).join('')
 let slices='',offset=0
 const list=a.channels.map(ch=>{
  const share=a.valid?ch.value/x.sales:0
  if(share>0)slices+=`<circle cx="60" cy="60" r="48" pathLength="100" stroke="${ch.color}" stroke-dasharray="${share*100} 100" stroke-dashoffset="${-offset}" />`
  offset+=share*100
  return `<div class="channel"><svg width="12" height="12" aria-hidden="true"><circle r="6" cx="6" cy="6" fill="${ch.color}"/></svg><span>${ch.name}</span><b>${money(ch.value)}</b><strong>${a.valid?pct(share):'—'}</strong></div>`
 }).join('')
 const donut=a.valid?`<svg class="donut" viewBox="0 0 120 120" aria-hidden="true"><g fill="none" stroke-width="18" transform="rotate(-90 60 60)">${slices}</g><text x="60" y="65" text-anchor="middle">100 %</text></svg>`:''
 return `<div class="duo analytics"><article class="card"><h2>${icon('chart')} Facturación acumulada</h2><div class="legend">${legend}${x?.goal?'<span class="key2">Meta proporcional</span>':''}</div>
 ${x?lineChart(a):'<p>Sin cortes guardados</p>'}
 <small>Ventas acumuladas desde el día 1. La meta vigente se distribuye por horas de apertura hasta el corte.</small>
 ${a.conflict?'<small>El detalle anterior difiere del corte comparable. Se muestran solo los cortes de Zeta para ese mes.</small>':''}
 </article><article class="card"><h2>${icon('pie')} Participación por canal</h2>${donut}${list||'<p>Este corte no contiene desglose por canal.</p>'}
 ${list&&!a.valid?'<small>Sin porcentajes por importes negativos o total no positivo.</small>':''}
 ${a.channels.some(ch=>ch.key==='sellers')?'<small>Vendedores incluye importes sin confirmación de Mostrador.</small>':''}</article></div>`
}
function points(x){
 const n=Math.round(x*10000)/100
 return (n>0?'+':'')+n.toLocaleString('es-UY',{minimumFractionDigits:2,maximumFractionDigits:2})+' pp'
}
function sellerName(row){
 return row.name||('Código '+row.code)
}
function sellerList(data){
 return [...(data||[])].sort((a,b)=>b.sales-a.sales)
}
function sellerTable(data,total){
 const fmt=n=>n==null?'—':Number(n).toLocaleString('es-UY')
 const sum=k=>data.every(r=>r[k]!=null)?fmt(data.reduce((s,r)=>s+Math.round(Number(r[k])*100),0)/100):'—'
 const rows=sellerList(data).map(r=>`<tr><td>${safe(sellerName(r))}${r.code&&r.name?'<small>Cód. '+safe(r.code)+'</small>':''}</td><td>${fmt(r.items)}</td><td>${fmt(r.receipts)}</td><td>${ticket(r)}</td><td>${money(r.sales)}</td><td>${total>0?pct(r.sales/total):'—'}</td></tr>`).join('')
 return `<div class="seller-scroll" tabindex="0"><table class="seller-table"><thead><tr><th>Vendedor o canal</th><th>Artículos</th><th>Comprobantes</th><th>Ticket</th><th>Venta con IVA</th><th>Participación</th></tr></thead><tbody>${rows}</tbody><tfoot><tr><th>Total</th><td>${sum('items')}</td><td>${sum('receipts')}</td><td>—</td><td>${money(total)}</td><td>${total>0?'100 %':'—'}</td></tr></tfoot></table></div>`
}
function ticket(row){
 const count=Number(row.receipts)
 return Number.isInteger(count)&&count>0?money(row.sales/count):'—'
}
function groupedSales(r){
 const map=new Map()
 for(const line of r?.sellers||[]){
  const key=line.code?'code:'+line.code:'name:'+sellerName(line).trim().toUpperCase()
  if(!map.has(key))map.set(key,{...line})
  else{
   const prev=map.get(key)
   prev.sales+=line.sales
   for(const field of ['items','receipts'])prev[field]=prev[field]==null||line[field]==null?null:Number(prev[field])+Number(line[field])
  }
 }
 return map
}
function sellerPeriods(x,p){
 const ref=x.comparison
 const equivalent=ref&&((timeLabel(x)==='Cierre'||!workTime(x.cut,cutClock(x)).shift)&&(timeLabel(ref)==='Cierre'||!workTime(ref.cut,cutClock(ref)).shift)||cutClock(x)&&cutClock(x)===cutClock(ref))
 const same=ref?{...ref,id:x.comparisonId,sellers:x.comparisonSellers,month:ref.cut.slice(0,7)}:null
 const periods=[x,p,same].filter((r,i)=>r&&r.id!=null&&(i!==2||!p||p.id!==r.id))
 return {periods,same,equivalent}
}
function sellerComparison(x,p){
 const {same,equivalent}=sellerPeriods(x,p)
 const separate=same&&same.id!==p?.id
 const [current,previous,cut]=[x,p,same].map(groupedSales)
 const keys=[...new Set([...current.keys(),...previous.keys(),...cut.keys()])]
 const amount=r=>r?money(r.sales):'—'
 const title=r=>r?date(r.cut)+' · '+timeLabel(r):'Sin corte'
 const delta=(c,b)=>equivalent&&c&&b&&b.sales>0?change((c.sales-b.sales)/b.sales):'—'
 const cells=(c,b,r)=>`<td>${amount(b)}</td>${separate?'<td>'+amount(r)+'</td>':''}<td class="actual">${amount(c)}</td><td class="${equivalent&&c&&r&&r.sales>0?(c.sales>r.sales?'gain':c.sales<r.sales?'loss':''):''}">${delta(c,r)}</td><td>${c?ticket(c):'—'}</td>`
 keys.sort((a,b)=>(current.get(b)?.sales??-Infinity)-(current.get(a)?.sales??-Infinity))
 const lines=keys.map(k=>{
  const c=current.get(k),b=previous.get(k),r=cut.get(k),v=c||b||r
  return `<tr><th scope="row">${safe(sellerName(v))}${v.code?'<small>Cód. '+safe(v.code)+'</small>':''}</th>${cells(c,b,r)}</tr>`
 }).join('')
 const note=!same?'La variación requiere el corte del mismo día del mes anterior.':!equivalent?'Los horarios de corte son diferentes. Se omite la variación.':'Variación frente al mismo día anterior. Un guion indica que falta un dato o una base positiva.'
 if(!keys.length)return '<p>Falta el detalle de Zeta. Podés adjuntar las planillas de cada período aquí abajo.</p>'
 return `<div class="seller-scroll" tabindex="0"><table class="seller-table compare-sellers"><thead><tr><th>Vendedor o canal</th><th>Mes anterior<small>${title(p)}</small></th>${separate?'<th>Al mismo día<small>'+title(same)+'</small></th>':''}<th>Mes del informe<small>${title(x)}</small></th><th>Variación</th><th>Ticket actual</th></tr></thead><tbody>${lines}</tbody><tfoot><tr><th>Total del corte</th>${cells(x,p,same)}</tr></tfoot></table></div><small>${note}</small>`
}
function sellerSection(x,p){
 if(!x)return '<section id="sellers" class="optional-detail card"><h2>Ventas por vendedor y canal</h2><small>Al subir las planillas de ventas aparecerá el desglose de cada mes.</small></section>'
 const {periods}=sellerPeriods(x,p)
 const any=periods.some(r=>r.sellers?.length)
 const detail=periods.map((r,i)=>{
  const pages=Math.ceil((r.sellers?.length||0)/25)
  const name=i===0?'Mes del informe':r===p?'Mes anterior':'Corte comparable'
  const title=`<h3>${name} · ${date(r.cut)} · ${money(r.sales)}</h3>`
  if(!pages)return `<form class="attach-sellers" id="attach-${i}">${title}<small>Faltan las filas individuales. Adjuntá solo Ventas por Vendedor desde el 01 hasta el ${date(r.cut)} en pesos con IVA.</small><label>Planilla de Zeta<input type="file" name="sales" accept=".xls,.xlsx" required></label><input type="hidden" name="report" value="${Number(r.id)}"><p role="alert"></p><button>Agregar desglose</button></form>`
  return `<details class="month-detail"><summary>${name} · ${date(r.cut)} · ${r.sellers.length} filas</summary><div class="seller-tools">${pages>1?'<select id="part-'+i+'" aria-label="Página">'+Array.from({length:pages},(_,n)=>'<option value="'+n+'">Página '+(n+1)+' de '+pages+'</option>').join('')+'</select>':''}<button type="button" id="detail-${i}">Descargar detalle PNG</button></div>${sellerTable(r.sellers,r.sales)}</details>`
 }).join('')
 return `<section id="sellers" class="${any?'slide':'optional-detail'} seller-area"><article class="card"><h2>${icon('sales')} Ventas por vendedor y canal</h2><small>Acumulados desde el día 1 · UYU con IVA · Ticket por comprobante</small>${sellerComparison(x,p)}${detail}</article></section>`
}
function bindSellers(x,p){
 if(!x)return
 sellerPeriods(x,p).periods.forEach((r,i)=>{
  const btn=$('#detail-'+i)
  if(btn)btn.onclick=()=>exportReport(r,null,Number($('#size').value),Number($('#part-'+i)?.value||0))
  const f=$('#attach-'+i)
  if(!f)return
  f.onsubmit=async e=>{
   e.preventDefault()
   const error=f.querySelector('[role=alert]'),b=f.querySelector('button')
   b.disabled=true;error.textContent=''
   try{
    const result=await post('/sellers',new FormData(f))
    if(result.status===401)return location.reload()
    const data=await result.json()
    if(!result.ok)throw Error(data.detail||'Revisá el archivo.')
    await load(x.id)
    $('#sellers').scrollIntoView()
   }catch(err){error.textContent=err.message}finally{b.disabled=false}
  }
 })
}
function qualityPanel(x,p,a){
 if(!x)return ''
 const checks=[]
 for(const r of [x,p].filter(Boolean)){
  const sum=r.sellers?.reduce((n,t)=>n+t.sales,0)
  checks.push([sum===r.sales,date(r.cut)+' · '+(sum==null?'Falta adjuntar Ventas por Vendedor':sum===r.sales?'Desglose conciliado con Zeta':'Diferencia en el desglose')])
 }
 const eq=sellerPeriods(x,p).equivalent
 checks.push([!!eq,eq?'Corte anterior comparable':x.comparison?'Cortes con horarios distintos':'Sin corte equivalente del mes anterior'])
 checks.push([!a.conflict,a.conflict?'Los importes diarios difieren del corte anterior':x.daily?'Detalle diario validado':'Evolución según los cortes disponibles'])
 return '<details class="quality"><summary>Control de datos · '+checks.filter(c=>c[0]).length+' de '+checks.length+' verificaciones completas</summary>'+checks.map(([ok,t])=>'<small>'+(ok?'✓ ':'• ')+t+'</small>').join('')+'</details>'
}
function comparisonCard(x,a){
 const ref=x?.comparison
 const progress=(record,label,key)=>'<div class="comp-col"><div class="tag">'+icon(key)+label+'</div><strong>'+(record?.goal?pct(record.sales/record.goal):'—')+'</strong>'+
 (record?.goal?'<progress aria-label="'+label+'" max="1" value="'+Math.max(0,record.sales/record.goal)+'"></progress><small>'+money(record.sales)+' de '+money(record.goal)+'</small>':'<div class="empty-track"></div>'+(key==='past'&&a.prior!=null?'<small>'+money(a.prior)+' · Falta la meta al corte</small>':''))+'</div>'
 const diff=ref?.goal&&x?.goal?points(x.sales/x.goal-ref.sales/ref.goal):'—'
 const note=x&&(!x.goal||(ref&&!ref.goal))?'Falta una meta para comparar el avance.':!x?'La comparación aparecerá al cargar las ventas.':!x.compareCut?'El mes anterior no tiene un día '+x.cut.slice(-2)+'.':!ref?(a.prior!=null?'Falta confirmar la meta vigente al '+date(x.compareCut)+'.':'Falta el acumulado del 01 al '+date(x.compareCut)+'.'): 'Diferencia en puntos porcentuales del avance sobre cada meta.'
 return '<article class="card comparison"><div class="line"><h2>Avance al mismo día</h2><b>'+diff+'</b></div><div class="duo">'+
 progress(ref,'MES ANTERIOR'+(x?.compareCut?' · '+date(x.compareCut)+(ref?' · '+timeLabel(ref):''):''),'past')+progress(x,'MES DEL INFORME'+(x?' · '+date(x.cut)+' · '+timeLabel(x):''),'now')+
 '</div><div class="line note"><small>'+note+'</small>'+(x?.compareCut&&!ref?'<button type="button" id="add-ref">Cargar corte anterior</button>':'')+'</div></article>'
}
function localSalesCard(x){
 const data=x?.localChannels
 const parts=[['counter','Mostrador'],['ml','Mercado Libre Paso de la Arena'],['dist','Distribución'],['official','Importadores · Tienda oficial']]
 const entries=parts.map(([key,label])=>'<div><span>'+label+'</span><strong>'+(data?money(data.channels[key]):'—')+'</strong></div>').join('')
 const total=x?.sales
 const detail=data?'Desglose de cuatro canales seleccionados (subtotal '+money(data.selectedTotal??parts.reduce((sum,[key])=>sum+data.channels[key],0))+')':'Falta un desglose de vendedores conciliado con Zeta'
 return '<article class="card local-sales"><div class="tag">'+icon('sales')+'FACTURACIÓN TOTAL POR VENDEDORES Y CANALES</div><div class="local-sales-total">'+(total!=null?money(total):'—')+'</div><small>Incluye todos los vendedores y canales del informe Zeta · Con IVA · UYU</small><div class="local-sales-parts">'+entries+'</div><small>'+detail+'</small></article>'
}
function render(id){
 const x=rows.find(v=>v.id==id), p=rows.find(v=>v.id===x?.parent)
 const m=x?.month||today.slice(0,7), prev=p?.month||previousMonth(m)
 const a=metrics(x,p),deduction=deductedHours(m)
 
 const scale=Math.max(Number(p?.top[0]?.qty||0),Number(x?.top[0]?.qty||0))||1
 const has=!!x?.goal,both=has&&!!p?.goal,adj=has?x.goal/x.initial-1:null,ratio=has?x.sales/x.goal:null,delta=has?x.goal-x.sales:null
 const kpi=(key,a,b,c)=>'<article class="card stat '+key+'"><div class="tag">'+icon(key)+a+'</div><div class="number">'+(b??'—')+'</div><small>'+c+'</small></article>'
 $('#report').innerHTML=qualityPanel(x,p,a)+'<h2>'+month(m)+(x?' · Corte al '+date(x.cut)+' · '+timeLabel(x):' · Sin datos cargados')+'</h2><section class="slide"><article class="card runway">'+ring(ratio)+
 '<div class="advance-body"><div class="line"><div><strong>Avance mensual</strong><small>Facturación sobre la meta vigente</small></div><b>'+(has?pct(ratio):'—')+'</b></div>'+
 (has?'<progress aria-label="Avance mensual" max="1" value="'+Math.max(0,ratio)+'"></progress>':'<div class="empty-track"></div>')+
 '<div class="line"><small>0 %</small><small>100 %</small></div></div></article>'+
 '<div class="grid">'+
 kpi('sales','FACTURACIÓN CON IVA',x?money(x.sales):null,'Acumulado desde el día 1')+kpi('goal','META MENSUAL',has?money(x.goal):null,has?'Objetivo vigente':'Meta sin registrar')+
 kpi(has&&delta<=0?'check':'gap',has&&delta<0?'SOBRE LA META':'POR ALCANZAR',has?money(Math.abs(delta)):null,has&&delta<=0?'Meta alcanzada':'Saldo hasta la meta')+'</div>'+
 localSalesCard(x)+'<div class="balance">'+
 kpi('goal','META PROPORCIONAL AL CORTE',has?money(a.target):null,'Según las horas de apertura transcurridas')+
 kpi(trend(a.gap),'DIFERENCIA FRENTE A LA META AL CORTE',has?(a.gap>0?'+':'')+money(a.gap):null,'Facturación menos meta proporcional')+'</div>'+
 '<div class="duo pace'+(deduction?' with-deduction':'')+'">'+
 kpi('now','MES TRANSCURRIDO',x?pct(a.elapsed):null,x?hours(a.work.used)+' de '+hours(a.work.total)+' de apertura al corte<progress aria-label="Horas de apertura transcurridas" max="1" value="'+a.elapsed+'"></progress><span id="live-work" data-cut="'+x.cut+'" data-used="'+a.work.used+'"></span>':'Horas de apertura al corte')+
 (deduction?kpi('deducted','HORAS DESCONTADAS',hours(deduction.minutes),
 '<strong>'+pct(deduction.share)+' del mes habitual</strong><br>'+hours(deduction.regular)+' habituales → '+hours(deduction.adjusted)+' ajustadas'):'')+
 kpi('goal','CUMPLIMIENTO AL CORTE',a.achieved!=null?pct(a.achieved):null,has?(a.target>0?'Facturado '+money(x.sales)+' sobre '+money(a.target)+' de meta proporcional':'Aún no transcurrieron horas de apertura'):'Ventas sobre la meta proporcional a las horas transcurridas')+
 kpi('sales','VENTAS DEL DÍA',a.dailyRate!=null?pct(a.dailyRate):null,has?(a.work.shift?(a.todaySales!=null?money(a.todaySales)+' de '+money(a.shiftTarget)+' para la jornada'+(a.work.worked>0&&a.work.worked<a.work.shift?' · '+pct(a.todaySales/(x.goal*a.work.worked/a.work.total))+' de la meta hasta esta hora':''):'Meta del día '+money(a.shiftTarget)+' · Falta el detalle diario'):'Día sin apertura programada'):a.todaySales!=null?money(a.todaySales):'Ventas del día sobre la meta de la jornada')+
 kpi('chart','PROMEDIO POR DÍA OPERATIVO',a.avg,x?a.days+' días · '+(x.days?'Cantidad informada':'Calendario de la tienda'):'Sin corte')+'</div>'+
 '<small class="schedule-note">Horario de Uruguay · Lun a vie 09:00–18:00 · Sáb 09:00–13:00 · Dom cerrado. '+(Object.keys(calendars[m]?.exceptions||{}).length?'Jornadas especiales del mes · '+Object.keys(calendars[m].exceptions).length:'')+'</small></section>'+
 '<section class="slide">'+comparisonCard(x,a)+'<div class="duo sales-diff">'+
 kpi(trend(a.diff),'DIFERENCIA DE FACTURACIÓN',a.diff!=null?(a.diff>0?'+':'')+money(a.diff):null,a.prior!=null?'Al '+date(x.compareCut)+' · '+money(a.prior):'Sin importe comparable')+
 kpi(trend(a.diff),'VARIACIÓN DE FACTURACIÓN',a.variation,a.prior!=null&&a.prior<=0?'Base anterior no positiva':'Respecto al mismo día del mes anterior')+'</div><div class="duo">'+kpi(trend(both?x.goal-p.goal:null),'META FRENTE A '+month(prev).toUpperCase(),both?change(x.goal/p.goal-1):null,both?icon('past')+' '+money(p.goal)+' → '+icon('goal')+' '+money(x.goal):'Sin comparación disponible')+
 kpi('adjust','REAJUSTE DEL MES',has?(adj?change(adj):'Sin variación'):null,has?icon('goal')+' Inicial '+money(x.initial)+' · '+icon(trend(adj))+' Diferencia '+money(x.goal-x.initial):'Meta inicial y diferencia')+'</div></section>'+
 '<section class="slide">'+analytics(x,a)+'</section>'+sellerSection(x,p)+'<section class="slide ranking">'+
 '<h2 class="heading">'+icon('chart')+'Los 4 artículos más vendidos</h2><div class="duo">'+ranking(p,'MES ANTERIOR',prev,scale,false)+ranking(x,'MES DEL INFORME',m,scale,true)+'</div></section>'+
 '<footer class="sales-note">Para mejorar la facturación, aplicá las buenas prácticas de vendedor de tienda indicadas en los talleres de capacitación y estrategias comerciales.</footer>'
 refreshWorkClock()
 bindSellers(x,p)
 if($('#add-ref'))$('#add-ref').onclick=()=>{
  const f=$('#reference');f.reset()
  f.elements.report.value=x.id
  f.elements.goal.value=p?.goal?p.goal/100:''
  f.querySelector('[role=alert]').textContent=''
  $('#period').textContent='Exportá de Zeta desde el 01/'+date(x.compareCut).slice(3)+' hasta el '+date(x.compareCut)+'.'
  $('#compare-dialog').showModal()
 }
 $('#download').onclick=()=>exportReport(x,p,Number($('#size').value))
}
function configure(){
 const f=form.elements,m=f.month.value;if(!m)return
 const prev=previousMonth(m)
 const old=rows.find(x=>x.month===prev),cur=rows.find(x=>x.month===m)
 const finish=$('#finish-prev'),before=$('#prev')
 function needPrior(show){
  before.disabled=before.hidden=!show
  f.previousGoal.disabled=f.previousGoal.parentElement.hidden=!show
  finish.textContent=show?'Usar corte guardado':'Completar mes anterior'
  if(!show)f.previousSales.value=f.previousItems.value=''
 }
 finish.hidden=!old||old.complete
 finish.onclick=()=>needPrior(before.hidden)
 needPrior(!old)
 $('#prev legend').textContent='Cierre de '+month(prev)
 $('#ready').textContent=old?'✓ '+month(prev)+' · '+(old.complete?'Cierre guardado':'Corte parcial guardado')+' al '+date(old.cut):'Primera carga · Adjuntá el cierre anterior y el acumulado actual.'
 $('#current').textContent=month(m); f.version.value=cur?.id||0
 f.goal.value=cur?.goal?cur.goal/100:'';f.previousGoal.value=old?.goal?old.goal/100:''
 $('#hint').textContent=cur?.initial?'Meta inicial '+money(cur.initial)+'. Cambiar la vigente registra el reajuste.':'La primera meta guardada será la meta inicial.'
 $('#goals').open=$('#options').open=false
 for(const i of form.querySelectorAll('[type=file]'))i.value=''
}
async function load(id){
 const r=await fetch('/api');if(r.status===401)return location.reload()
 if(!r.ok)throw Error('No se pudo consultar el historial.')
 const data=await r.json();rows=data.rows;cuts=data.cuts||{};calendars=data.calendars||{};today=data.today;catalog=data.catalog||{}
 if(data.pending){$('#report').innerHTML='<article class="card empty"><div class="tag">CONFIGURACIÓN INICIAL</div><h2>Falta conectar la base de datos</h2><p>La carga de informes se habilitará cuando esté disponible el almacenamiento permanente.</p></article>';return}
 const select=$('#history');select.replaceChildren()
 for(const x of rows)select.add(new Option(date(x.cut)+' · '+timeLabel(x)+' · #'+x.id,x.id))
 if(rows.length){
  const last=rows[0]
  select.value=String(id??last.id)
 }
 select.hidden=$('#print').hidden=$('#size').hidden=$('#download').hidden=!rows.length
 select.onchange=()=>render(select.value)
 if($('#calendar-open'))$('#calendar-open').disabled=false
 if($('#annual-open'))$('#annual-open').disabled=false
 $('#present').disabled=false;$('#catalog-open').disabled=false;$('#open').disabled=false;render(select.value)
}
if(!login){
 if(typeof window!=='undefined'){
  window.setInterval(refreshWorkClock,60000)
  document.addEventListener('visibilitychange',refreshWorkClock)
 }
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
