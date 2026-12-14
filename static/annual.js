const annualDialog=$('#annual-dialog'),yearMenu=$('#annual-year'),archiveForm=$('#archive-form')
const unitsText=n=>n==null?'—':Number(n).toLocaleString('es-UY',{maximumFractionDigits:6})
function annualView(data){
 const used=data.periods.filter(r=>r.id),n=used.length
 const items=used.filter(r=>r.units!=null).length,details=used.filter(r=>r.detail).length
 const peak=Math.max(1,...used.map(r=>r.sales))
 const lines=data.periods.map(r=>`<tr><th scope="row">${month(r.month).split(' ')[0]}<small>${r.id?(r.complete?'Cierre':'Parcial')+' · '+date(r.cut):'Sin carga'}</small></th>
 <td>${r.id?money(r.sales):'—'}${r.id?'<progress max="'+peak+'" value="'+Math.max(0,r.sales)+'" aria-label="Facturación respecto al máximo"></progress>':''}</td><td>${unitsText(r.units)}</td></tr>`).join('')
 const sellers=data.sellers.map(r=>'<tr><th scope="row">'+safe(r.name||r.code)+(r.code?'<small>'+safe(r.code)+'</small>':'')+'</th><td>'+money(r.sales)+'</td></tr>').join('')
 const top=data.top.map(r=>'<li><strong>'+safe(r.code)+'</strong><b>'+unitsText(r.qty)+' u.</b></li>').join('')
 return `<section class="year-total"><div>FACTURACIÓN CON IVA · UYU · ${data.year}</div><strong>${n?money(data.sales):'—'}</strong>
 <span>${n} de ${data.periods.length} meses con datos · ${used.filter(r=>!r.complete).length} parciales</span></section>
 <p>Se suma el último acumulado de cada mes. Los meses sin carga quedan fuera del cálculo.</p>
 <div class="year-units">Unidades netas <b>${items?unitsText(data.units):'—'}</b> · ${items} de ${n} meses con detalle</div>
 <table><thead><tr><th>Mes y corte</th><th>Facturación</th><th>Unidades</th></tr></thead><tbody>${lines}</tbody></table>
 ${top?'<h3>Top 4 anual por unidades netas</h3><ol>'+top+'</ol>':''}
 ${sellers?'<details><summary>Vendedores y canales · '+details+' de '+n+' meses</summary><table><tbody>'+sellers+'</tbody></table></details>':''}`
}
async function refreshAnnual(){
 const y=yearMenu.value,area=$('#annual-results'),f=archiveForm.elements
 archiveForm.hidden=true
 area.textContent='Consultando el historial…'
 try{
  const r=await fetch('/annual?year='+y)
  if(r.status===401)return location.reload()
  if(!r.ok)throw Error()
  const data=await r.json()
  if(y!==yearMenu.value)return
  area.innerHTML=annualView(data)
  const pending=data.periods.filter(r=>!r.complete&&r.month<today.slice(0,7))
  f.month.replaceChildren(...pending.map(r=>new Option(month(r.month),r.month)))
  f.month.onchange=()=>{
   f.version.value=pending.find(r=>r.month===f.month.value)?.id||0
   f.sales.value=f.items.value=''
   archiveForm.querySelector('[role=alert]').textContent=''
  }
  f.month.onchange()
  archiveForm.hidden=!pending.length
 }catch{area.textContent='No se pudo consultar el resumen anual. Volvé a intentarlo.'}
}
$('#annual-open').onclick=()=>{
 const year=Number(today.slice(0,4))
 yearMenu.replaceChildren(...Array.from({length:year-1999},(_,i)=>new Option(year-i,year-i)))
 annualDialog.showModal()
 refreshAnnual()
}
$('#annual-close').onclick=()=>annualDialog.close()
yearMenu.onchange=refreshAnnual
archiveForm.onsubmit=async e=>{
 e.preventDefault()
 const b=archiveForm.querySelector('button'),error=archiveForm.querySelector('[role=alert]')
 const selected=$('#history').value
 b.disabled=yearMenu.disabled=true
 error.textContent='Validando las planillas…'
 try{
  const r=await post('/annual',new FormData(archiveForm))
  if(r.status===401)return location.reload()
  const result=await r.json()
  if(!r.ok)throw Error(result.detail||'Revisá las planillas.')
  await load(selected||result.id)
  await refreshAnnual()
  annualDialog.scrollTop=0
 }catch(err){error.textContent=err.message}finally{b.disabled=yearMenu.disabled=false}
}
