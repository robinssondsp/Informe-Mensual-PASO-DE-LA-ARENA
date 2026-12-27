;(()=>{
 const dialog=$('#calendar-dialog'),picker=$('#cal-month'),grid=$('#cal-grid')
 const save=$('#cal-save'),undo=$('#cal-revert'),msg=$('#cal-message')
 const labels={holiday:'Feriado no laborable',half:'Media jornada',agreement:'Acuerdo empresarial',custom:'Horario especial'}
 const pad=n=>String(n).padStart(2,'0')
 const clock=n=>pad(Math.floor(n/60))+':'+pad(n%60)
 const length=m=>new Date(Date.UTC(+m.slice(0,4),+m.slice(5),0)).getUTCDate()
 let m,day,draft,kinds,dirty,busy,version
 function openMonth(value){
  m=picker.value=value
  day=m===today.slice(0,7)?today:m+'-01'
  const stored=calendars[m]
  version=stored?.id||0
  draft={...stored?.exceptions}
  kinds={...stored?.kinds}
  dirty=busy=false
  msg.textContent=''
  draw()
 }
 function describe(key){
  const range=shiftFor(key,draft)
  return range.length?range.map(clock).join('–'):'Cerrado'
 }
 function draw(){
  const start=(new Date(m+'-01T12:00:00Z').getUTCDay()+6)%7
  let cells=['Lu','Ma','Mi','Ju','Vi','Sá','Do'].map(s=>'<b>'+s+'</b>').join('')+'<span></span>'.repeat(start)
  for(let i=1;i<=length(m);i++){
   const key=m+'-'+pad(i),kind=kinds[key]||(draft[key]?'custom':'regular')
   cells+='<button type="button" data-date="'+key+'" data-kind="'+kind+'" aria-pressed="'+(day===key)+'" aria-label="'+date(key)+' · '+(labels[kind]||'Habitual')+' · '+describe(key)+'">'+i+'</button>'
  }
  grid.innerHTML=cells
  $('#cal-day').textContent=date(day)+' · '+describe(day)
  for(const b of $('#cal-options').querySelectorAll('button')){
   b.setAttribute('aria-pressed',String(b.dataset.kind===(kinds[day]||(draft[day]?'custom':'regular'))))
   if(b.dataset.kind==='regular')b.textContent='Habitual · '+(shiftFor(day,{}).map(clock).join('–')||'Cerrado')
  }
  const end=m+'-'+length(m),normal=workTime(end,null,{}).total,total=workTime(end,null,draft).total
  $('#cal-total').textContent=hours(total)+' de apertura · Horario habitual '+hours(normal)
  $('#cal-list').innerHTML=Object.keys(draft).sort().map(k=>'<div>'+date(k)+' · '+labels[kinds[k]||'custom']+' · '+describe(k)+'</div>').join('')
  picker.disabled=dirty||busy
  $('#cal-back').disabled=dirty||busy||m==='2000-01'
  $('#cal-next').disabled=dirty||busy||m==='9999-12'
  save.disabled=!dirty||busy||!total
  undo.disabled=!dirty||busy
  if(!total)msg.textContent='El mes debe conservar horas de apertura.'
 }
 function move(step){
  const d=new Date(m+'-01T12:00:00Z')
  d.setUTCMonth(d.getUTCMonth()+step)
  openMonth(d.toISOString().slice(0,7))
 }
 $('#calendar-open').onclick=()=>{
  openMonth(rows.find(r=>r.id==$('#history').value)?.month||today.slice(0,7))
  dialog.showModal()
  dialog.scrollTop=0
 }
 $('#cal-back').onclick=()=>move(-1)
 $('#cal-next').onclick=()=>move(1)
 picker.onchange=()=>{
  if(/^\d{4}-(0[1-9]|1[0-2])$/.test(picker.value)&&picker.value>='2000-01')openMonth(picker.value)
  else picker.value=m
 }
 grid.onclick=e=>{
  if(busy||!e.target.dataset.date)return
  day=e.target.dataset.date
  draw()
  grid.querySelector('[aria-pressed="true"]').focus({preventScroll:true})
 }
 $('#cal-options').onclick=e=>{
  const kind=e.target.closest('button')?.dataset.kind
  if(!kind||busy)return
  if(kind==='regular'){delete draft[day];delete kinds[day]}
  else{draft[day]=kind==='half'?[540,780]:[];kinds[day]=kind}
  dirty=true
  msg.textContent='Guardá el mes antes de cambiar de período.'
  draw()
 }
 undo.onclick=()=>openMonth(m)
 function close(){
  if(!busy&&(!dirty||confirm('¿Descartar los cambios sin guardar?')))dialog.close()
 }
 $('#cal-close').onclick=close
 dialog.oncancel=e=>{e.preventDefault();close()}
 save.onclick=async()=>{
  const data=new FormData()
  data.set('month',m);data.set('version',version)
  data.set('changes',JSON.stringify(Object.fromEntries(Object.entries(draft).map(([k,v])=>[k,kinds[k]||v.map(clock)]))))
  busy=true;draw();msg.textContent='Guardando…'
  try{
   const res=await post('/calendar',data)
   if(res.status===401)return location.reload()
   const result=await res.json()
   if(!res.ok)throw Error(result.detail||'No se pudo guardar el calendario.')
   calendars[m]=result.calendar
   version=result.calendar.id
   dirty=false
   msg.textContent='Mes guardado.'
   const selected=$('#history').value
   try{await load(selected||undefined)}
   catch{msg.textContent='Mes guardado. Actualizá la página para ver los indicadores.'}
  }catch(err){msg.textContent=err.message}
  finally{busy=false;draw()}
 }
})()
