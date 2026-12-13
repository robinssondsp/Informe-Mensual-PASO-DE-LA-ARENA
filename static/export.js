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
 const ink='#103347',blue='#2596be',teal='#005a70',gray='#395868',white='#ffffff',pale='#c2d5df'
 function box(l,t,w,h,color=white,r=24){
  c.fillStyle=color;c.beginPath();c.roundRect(l,t,w,h,r);c.fill()
 }
 // La textura se dibuja antes del texto para conservar los bordes de las cifras.
 function steelCard(l,t,w,h,highlight=false){
  const stops=[0,.19,.38,.59,.72,1]
  function finish(colors,dark){
   const g=c.createLinearGradient(l,t,l+w,t+h*.45)
   colors.forEach((color,i)=>g.addColorStop(stops[i],color))
   c.fillStyle=g;c.fillRect(l,t,w,h)
   const grain=dark?['#ffffff09','#00122220','#ffffff0b','#00122212']:['#ffffff33','#143a5008','#ffffff44','#12374b06']
   const offsets=[0,3,6,7]
   for(let y=t;y<t+h;y+=11){
    offsets.forEach((dy,i)=>{c.fillStyle=grain[i];c.fillRect(l,y+dy,w,1)})
   }
  }
  c.save();c.beginPath();c.roundRect(l,t,w,h,24);c.clip()
  finish(['#d2e2e9','#f9fcfd','#e3edf2','#f5f9fb','#ffffff','#d1e3eb'],false)
  if(highlight){
   c.save();c.beginPath();c.rect(l,t,w,167);c.clip()
   finish(['#092b40','#145469','#10394e','#0b4457','#105568','#082b3d'],true)
   c.restore()
  }
  c.restore();c.beginPath();c.roundRect(l,t,w,h,24)
  c.strokeStyle='#a7c1cd';c.lineWidth=1;c.stroke()
 }
 function label(text,l,y,size=24,color=ink,weight=600,width=960,align='left'){
  c.fillStyle=color;c.textAlign=align;c.font=weight+' '+size+'px Arial, sans-serif'
  c.fillText(text,l,y,width)
 }
 function bar(l,y,w,v,color=blue){
  box(l,y,w,14,pale,7)
  if(v>0)box(l,y,w*Math.min(1,v),14,color,7)
 }
 const pctOf=r=>r.sales/r.goal,ref=x.comparison
 box(0,0,1080,1920,'#eef6f9',0)
 function mark(key,l,y,size=30,color=teal){
  c.save();c.translate(l,y);c.scale(size/24,size/24)
  c.strokeStyle=color;c.lineWidth=1.85;c.lineCap=c.lineJoin='round'
  c.stroke(new Path2D(symbols[key]));c.restore()
 }
 const metal=c.createLinearGradient(0,0,1080,360)
 ;[ink,'#08677b','#10435a','#188399',ink].forEach((color,i)=>metal.addColorStop(i/4,color))
 box(0,0,1080,205,metal,0)
 for(let j=0;j<200;j+=3)box(0,j,1080,1,j%2?'#ffffff10':'#00132922',0)
 c.save();c.transform(1,0,-.43,1,0,0)
 box(750,0,16,205,'#42bdd5aa',0);box(778,0,4,205,'#97edff',0);c.restore()
 box(0,199,1080,6,'#37c4d5',0)
 label('TOTAL',52,79,48,white,'italic bold')
 box(235,36,2,48,'#99e3ee',0)
 label('24 Grados - Paso de la Arena',262,72,29,white,600,433)
 label('UYU',1026,72,23,'#a0e4f4',700,140,'right')
 label('Informe semanal',52,158,52,white,700)
 label('Corte al '+date(x.cut),1026,153,27,white,500,320,'right')
 steelCard(44,235,992,326,true)
 const ice='#c2f5ff' 
 mark('sales',78,260,30,ice);label('FACTURACIÓN CON IVA',120,285,22,ice)
 label(money(x.sales),78,365,63,white,700,550)
 mark('pie',657,260,30,ice);label('AVANCE',696,285,21,ice)
 label(pct(pctOf(x)),653,354,42,white,700,202)
 c.save();c.lineWidth=16
 const fraction=Math.max(0,Math.min(1,pctOf(x)))
 for(const [value,color] of [ [1,'#547584'],[fraction,'#58e5f5'] ]){
  c.beginPath();c.arc(936,316,59,-Math.PI/2,Math.PI*(2*value-.5));c.strokeStyle=color;c.stroke()
 }
 c.restore();mark(fraction===1?'check':'goal',914,294,44,ice)
 bar(78,395,922,pctOf(x))
 mark('goal',78,439);label('Meta mensual',119,462,24,gray,500)
 mark(x.sales>=x.goal?'check':'gap',552,439)
 label(x.sales>x.goal?'Sobre la meta':'Por alcanzar',593,462,24,gray,500)
 label(money(x.goal),78,518,36,ink,700,440)
 label(money(Math.abs(x.goal-x.sales)),552,518,36,ink,700,438)
 steelCard(44,590,992,347)
 mark('compare',78,624,35);label('Avance al mismo día',125,652,35)
 mark(trend(ref?pctOf(x)-pctOf(ref):null),697,622,36);label(ref?points(pctOf(x)-pctOf(ref)):'—',1000,652,36,teal,700,260,'right')
 ;[ref,x].forEach((r,i)=>{
  const l=78+474*i
  mark(i?'now':'past',l,688,26);label(i?'MES DEL INFORME':'MES ANTERIOR',l+36,710,20,teal)
  label(r?date(r.cut):x.compareCut?date(x.compareCut):'Sin fecha equivalente',l,747,25,gray,500,425)
  label(r?pct(pctOf(r)):'—',l,804,41)
  bar(l,825,438,r?pctOf(r):0,i?blue:'#577389')
  label(r?money(r.sales)+' de '+money(r.goal):'Sin corte comparable',l,886,23,ink,500,435)
 })
 ;[['Variación de la meta',p?change(x.goal/p.goal-1):'—',p?money(p.goal)+' → '+money(x.goal):'Sin meta anterior'],['Reajuste del mes',x.goal===x.initial?'Sin variación':change(x.goal/x.initial-1),'Inicial '+money(x.initial)]].forEach(([title,value,detail],i)=>{
  const l=44+508*i;steelCard(l,966,484,181)
  mark(i?'adjust':trend(p?x.goal-p.goal:null),l+28,989);label(title,l+70,1014,26,gray);mark(i?trend(x.goal-x.initial):'goal',l+28,1045,34);label(value,l+74,1074,39,teal,700,384);label(detail,l+28,1118,21,ink,500,428)
 })
 mark('chart',48,1183,38);label('Los 4 artículos más vendidos',100,1215,37)
 ;[p,x].forEach((r,i)=>{
  const l=44+i*508
  steelCard(l,1245,484,556)
  mark(i?'now':'past',l+24,1268,26);label(i?'MES DEL INFORME':'MES ANTERIOR',l+60,1291,20,teal)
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
   label(v?v.code:'—',l+offset+36,y,22,ink,700,img?186:260)
   const quantity=v?Number(v.qty).toLocaleString('es-UY'):'—'
   label(quantity,l+458,y,25,teal,700,88,'right')
   if(v)mark('box',l+428-Math.min(88,c.measureText(quantity).width),y-20,23)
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
