async function exportReport(x,p,scale){
 if(!x)return
 const pictures=new Map(),button=$('#download')
 button.disabled=true;$('#error').textContent=''
 try{
  const ids=new Set([...(p?.top||[]),...x.top].map(v=>photoId(v.code)).filter(Boolean))
  await Promise.all([...ids].map(async id=>{
   const img=new Image();img.src='/photos/'+id;await img.decode();pictures.set(id,img)
  }))
 }catch{$('#error').textContent='No se pudieron cargar las fotos. Volvé a intentar.';return}
 finally{button.disabled=false}
 const canvas=document.createElement('canvas')
 canvas.width=1080*scale;canvas.height=1920*scale
 const c=canvas.getContext('2d')
 c.scale(scale,scale)
 const ink='#103347',blue='#2596be',teal='#006e87',gray='#526f7d',white='#ffffff',pale='#e3eff3'
 function box(l,t,w,h,color=white,r=24){
  c.fillStyle=color;c.beginPath();c.roundRect(l,t,w,h,r);c.fill()
 }
 function label(text,l,y,size=24,color=ink,weight=600,width=960,align='left'){
  c.fillStyle=color;c.textAlign=align;c.font=weight+' '+size+'px Arial, sans-serif'
  c.fillText(text,l,y,width)
 }
 function bar(l,y,w,v){
  box(l,y,w,14,pale,7)
  if(v>0)box(l,y,w*Math.min(1,v),14,blue,7)
 }
 const pctOf=r=>r.sales/r.goal,ref=x.comparison
 box(0,0,1080,1920,'#eef6f9',0)
 box(0,0,1080,205,ink,0);box(0,0,1080,10,blue,0)
 label('TOTAL',52,79,48,white,'italic bold')
 label('PASO DE LA ARENA   /   UYU',1026,72,22,'#a0e4f4',700,620,'right')
 label('Informe semanal',52,158,52,white,700)
 label('Corte al '+date(x.cut),1026,153,28,white,500,392,'right')
 box(44,235,992,326)
 label('FACTURACIÓN CON IVA',78,287,22,teal)
 label(money(x.sales),78,365,63,ink,700,625)
 label(pct(pctOf(x)),1000,361,50,teal,700,300,'right')
 bar(78,395,922,pctOf(x))
 label('Meta mensual',78,462,24,gray,500)
 label(x.sales>x.goal?'Sobre la meta':'Por alcanzar',552,462,24,gray,500)
 label(money(x.goal),78,518,36,ink,700,440)
 label(money(Math.abs(x.goal-x.sales)),552,518,36,ink,700,438)
 box(44,590,992,347)
 label('Avance al mismo día',78,652,35)
 label(ref?points(pctOf(x)-pctOf(ref)):'—',1000,652,36,teal,700,315,'right')
 ;[ref,x].forEach((r,i)=>{
  const l=78+474*i
  label(i?'MES DEL INFORME':'MES ANTERIOR',l,710,20,teal)
  label(r?date(r.cut):x.compareCut?date(x.compareCut):'Sin fecha equivalente',l,747,25,gray,500,425)
  label(r?pct(pctOf(r)):'—',l,804,41)
  bar(l,825,438,r?pctOf(r):0)
  label(r?money(r.sales)+' de '+money(r.goal):'Sin corte comparable',l,886,23,ink,500,435)
 })
 ;[['Variación de la meta',p?change(x.goal/p.goal-1):'—',p?money(p.goal)+' → '+money(x.goal):'Sin meta anterior'],['Reajuste del mes',x.goal===x.initial?'Sin variación':change(x.goal/x.initial-1),'Inicial '+money(x.initial)]].forEach(([title,value,detail],i)=>{
  const l=44+508*i;box(l,966,484,181)
  label(title,l+28,1014,26,gray);label(value,l+28,1074,39,teal,700,428);label(detail,l+28,1118,21,ink,500,428)
 })
 label('Los 4 artículos más vendidos',48,1215,37)
 ;[p,x].forEach((r,i)=>{
  const l=44+i*508
  box(l,1245,484,556)
  label(i?'MES DEL INFORME':'MES ANTERIOR',l+24,1291,20,teal)
  label(r?'Hasta '+date(r.cut)+' · Unidades netas':'Sin corte anterior',l+24,1330,21,gray,500,435)
  for(let j=0;j<4;j++){
   const v=r?.top[j],y=1386+j*107
   const img=v&&pictures.get(photoId(v.code))
   if(img){
    box(l+14,y-30,90,90,'#c1dbe3',14)
    box(l+15,y-29,88,88,white,13)
    box(l+19,y-25,80,80,'#d8edf2',10)
    const k=74/Math.max(img.width,img.height)
    c.drawImage(img,l+59-img.width*k/2,y+15-img.height*k/2,img.width*k,img.height*k)
   }
   const offset=img?112:24
   label('0'+(j+1),l+offset,y,19,teal)
   label(v?v.code:'—',l+offset+36,y,22,ink,700,img?211:260)
   label(v?Number(v.qty).toLocaleString('es-UY'):'—',l+458,y,25,teal,700,110,'right')
   let name=v?.name||''
   c.font='400 20px Arial, sans-serif'
   if(c.measureText(name).width>458-offset){
    name=name.slice(0,75)
    while(c.measureText(name+'…').width>458-offset)name=name.slice(0,-1)
    name+='…'
   }
   label(name,l+offset,y+33,20,gray,400,458-offset)
   bar(l+offset,y+52,458-offset,v?Number(v.qty)/Number(r.top[0].qty):0)
  }
 })
 label('Zeta Software   /   Informe #'+x.id,48,1868,21,gray)
 label('pp = puntos porcentuales',1030,1868,21,gray,500,480,'right')
 canvas.toBlob(blob=>{
  if(!blob){$('#error').textContent='No se pudo generar la imagen.';return}
  const a=document.createElement('a')
  a.href=URL.createObjectURL(blob);a.download='TOTAL_'+x.cut+'_'+canvas.width+'x'+canvas.height+'.png'
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
 },'image/png')
}
