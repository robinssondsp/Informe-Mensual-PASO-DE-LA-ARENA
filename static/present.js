// Se conserva el corte seleccionado durante toda la presentación.
const stage=document.body, controls=$('#stage-controls')
let slide=0, active=false
const slides=()=>Array.from(document.querySelectorAll('#report .slide'))
function showSlide(i){
 const pages=slides()
 slide=Math.min(pages.length-1,Math.max(0,i))
 pages.forEach((node,n)=>node.hidden=active&&n!==slide)
 $('#slide-index').textContent=(slide+1)+' / '+pages.length
 $('#back-slide').disabled=slide===0
 $('#next-slide').disabled=slide===pages.length-1
 window.scrollTo(0,0)
}
function stageMode(on){
 active=on
 stage.classList.toggle('presenting',on)
 controls.hidden=!on
 document.querySelectorAll('#report .frame').forEach(b=>b.disabled=on)
 showSlide(0)
 if(on)$('#leave').focus()
 else $('#present').focus()
}
$('#present').onclick=async()=>{
 if(!slides().length)return
 stageMode(true)
 try{await document.documentElement.requestFullscreen?.()}catch{/* Mantener el modo limpio en navegadores sin pantalla completa. */}
}
function leaveStage(){
 if(!active)return
 stageMode(false)
 if(document.fullscreenElement)document.exitFullscreen().catch(()=>{})
}
$('#leave').onclick=leaveStage
$('#next-slide').onclick=()=>showSlide(slide+1)
$('#back-slide').onclick=()=>showSlide(slide-1)
document.addEventListener('fullscreenchange',()=>{if(active&&!document.fullscreenElement)leaveStage()})
document.addEventListener('keydown',e=>{
 if(!active)return
 if(e.key==='Escape')leaveStage()
 if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
  e.preventDefault()
  showSlide(slide+(e.key==='ArrowRight'?1:-1))
 }
})
