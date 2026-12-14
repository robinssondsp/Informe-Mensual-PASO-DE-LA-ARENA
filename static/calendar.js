const calendarDialog=$('#calendar-dialog'),calendarForm=$('#calendar-form')
const periodInput=calendarForm.elements.period
function clockText(n){
 return String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0')
}
function drawCalendar(){
 const m=periodInput.value
 if(!m)return
 const [year,monthNo]=m.split('-').map(Number)
 const count=new Date(Date.UTC(year,monthNo,0)).getUTCDate()
 $('#shifts').innerHTML=Array.from({length:count},(_,i)=>{
  const day=m+'-'+String(i+1).padStart(2,'0')
  const shift=shiftFor(day)
  const text=new Date(day+'T12:00:00').toLocaleDateString('es-UY',{weekday:'short',day:'numeric'})
  return `<div class="shift" data-day="${day}"><strong>${text}</strong><label><input type="checkbox" ${shift.length?'checked':''}> Abierto</label><input aria-label="Apertura ${text}" type="time" value="${clockText(shift[0]??540)}" required><input aria-label="Cierre ${text}" type="time" value="${clockText(shift[1]??1080)}" required></div>`
 }).join('')
 calendarForm.querySelector('[role=alert]').textContent=''
 readCalendar()
}
function readCalendar(){
 const entries={}
 let total=0
 for(const row of calendarForm.querySelectorAll('.shift')){
  const [open,start,end]=row.querySelectorAll('input')
  start.disabled=end.disabled=!open.checked
  entries[row.dataset.day]=open.checked?[start.value,end.value]:[]
  const duration=(end.valueAsNumber-start.valueAsNumber)/60000
  if(open.checked&&duration>0)total+=duration
 }
 $('#schedule-total').textContent=hours(total)+' de apertura en el mes'
 return entries
}
$('#calendar-open').onclick=()=>{
 periodInput.value=rows.find(r=>r.id==$('#history').value)?.month||today.slice(0,7)
 drawCalendar()
 calendarDialog.showModal()
}
$('#calendar-close').onclick=()=>calendarDialog.close()
periodInput.onchange=drawCalendar
$('#shifts').oninput=readCalendar
calendarForm.onsubmit=async e=>{
 e.preventDefault()
 const m=periodInput.value,error=calendarForm.querySelector('[role=alert]'),button=calendarForm.querySelector('button:not([type])')
 const body=new FormData()
 body.set('month',m);body.set('version',calendars[m]?.id||0)
 body.set('changes',JSON.stringify(readCalendar()))
 error.textContent='';button.disabled=true
 try{
  const result=await post('/calendar',body)
  if(result.status===401)return location.reload()
  const data=await result.json()
  if(!result.ok)throw Error(data.detail||'Revisá los horarios.')
  await load($('#history').value)
  calendarDialog.close()
 }catch(err){error.textContent=err.message}finally{button.disabled=false}
}
