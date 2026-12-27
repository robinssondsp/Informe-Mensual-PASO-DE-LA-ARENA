async function exportReport(x,p,scale,page=null){
 if(!x)return
 let totalLogo,branchLogo
 const cards=[
  ['counter','Mostrador','mostrador-pda',.17],
  ['ml','Mercado Libre','mercado-libre',0],
  ['dist','Distribución','distribucion-pda',.5],
  ['official','Tienda oficial','tienda-oficial',.19]
 ]
 const channels=x.localChannels?.channels
 const showChannels=page==null&&cards.every(([key])=>Number.isSafeInteger(channels?.[key]))
 const backgrounds=new Map()
 const pictures=new Map(),button=$('#download')
 button.disabled=true;$('#error').textContent=''
 const missing=[]
 // Reutilizar las imágenes ya visibles evita pedir otra vez las fotos privadas.
 async function asset(src,name,existing){
  const ready=img=>img&&(img.naturalWidth??img.width)>0&&(img.naturalHeight??img.height)>0&&img.complete!==false
  if(ready(existing))return existing
  let timer
  const controller=new AbortController()
  async function read(){
   try{
    const img=new Image()
    img.src=src
    await img.decode()
    if(ready(img))return img
   }catch{}
   // Alternativa para navegadores que rechazan decode() o para fallos transitorios.
   const res=await fetch(src,{cache:'reload',signal:controller.signal})
   if(!res.ok||!res.headers.get('content-type')?.startsWith('image/'))return null
   return createImageBitmap(await res.blob())
  }
  try{
   const image=await Promise.race([read(),new Promise(resolve=>{
    timer=setTimeout(()=>{controller.abort();resolve(null)},6500)
   })])
   if(ready(image))return image
  }catch{}finally{clearTimeout(timer)}
  if(ready(existing))return existing
  missing.push(name)
  return null
 }
 try{
  const jobs=[
   asset('/static/total-uruguay.webp','TOTAL',$('#total-logo')).then(img=>{totalLogo=img}),
   asset('/static/24-grados.webp','24 Grados',$('#branch-logo')).then(img=>{branchLogo=img})
  ]
  if(showChannels)for(const [key,title,file] of cards){
   jobs.push(asset('/static/'+file+'.webp',title,$('#png-'+key)).then(img=>backgrounds.set(key,img)))
  }
  if(page==null){
   const products=new Map()
   for(const item of [...(p?.top||[]),...(x.top||[])]){
    const id=photoId(String(item.code||''))
    if(id)products.set(id,item.code)
   }
   for(const [id,sku] of products){
    const src='/photos/'+id
    const existing=document.querySelector('#report img[src="'+src+'"]')
    jobs.push(asset(src,sku,existing).then(img=>pictures.set(id,img)))
   }
  }
  await Promise.all(jobs)
  if(missing.length)$('#error').textContent='El PNG conserva los importes. Imágenes no disponibles · '+missing.join(', ')
 }finally{button.disabled=false}
 const canvas=document.createElement('canvas')
 canvas.width=1080*scale;canvas.height=1920*scale
 const c=canvas.getContext('2d')
 c.scale(scale,scale)
 const ink='#103347',blue='#2596be',teal='#005a70',gray='#395868',white='#ffffff',pale='#c2d5df'
 function box(l,t,w,h,color=white,r=24){
  c.fillStyle=color;c.beginPath();c.roundRect(l,t,w,h,r);c.fill()
 }
 // La textura se dibuja antes del texto para conservar los bordes de las cifras.
 function relief(l,t,w,h,r,mode='metal'){
  c.save()
  c.beginPath();c.roundRect(l,t,w,h,r);c.clip()
  if(mode!=='photo'){
   const sheen=c.createLinearGradient(l,t,l+w*.8,t+w*.38)
   ;[[0,'#00203914'],[.22,'#ffffff08'],[.39,'#ffffff2b'],[.44,'#ffffff12'],[.65,'#06203810'],[.85,'#ffffff17'],[1,'#051c3211']].forEach(([v,color])=>sheen.addColorStop(v,color))
   c.fillStyle=sheen;c.fillRect(l,t,w,h)
   // Vetas horizontales irregulares, estables entre exportaciones.
   for(let i=0;i<h;i+=1.5){
    c.fillStyle=i%3?'#ffffff16':'#081e340e'
    c.fillRect(l,t+i,w,.7)
   }
   if(mode==='metal'){
    c.save();c.transform(1,0,-.48,1,l+w,t)
    for(const [x,b] of [[-13,3],[-23,6],[-44,16]]){
     c.fillStyle='#ffffff1a';c.fillRect(x,0,b,h)
     c.fillStyle='#001d3314';c.fillRect(x-1,0,1,h)
    }
    c.restore()
   }
  }
  const edge=c.createLinearGradient(0,t,0,t+h)
  ;[[0,'#ffffffda'],[.07,'#ffffff63'],[.48,'#ffffff21'],[.88,'#09213947'],[1,'#061a3494']].forEach(([v,color])=>edge.addColorStop(v,color))
  c.strokeStyle=edge;c.lineWidth=4;c.stroke()
  c.restore()
 }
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
  relief(l,t,w,h,24,'steel')
  c.strokeStyle='#97b1bf';c.lineWidth=1;c.stroke()
 }
 function label(text,l,y,size=24,color=ink,weight=600,width=960,align='left'){
  c.fillStyle=color;c.textAlign=align;c.font=weight+' '+size+'px Arial, sans-serif'
  const w=c.measureText(String(text)).width
  if(w>width){c.save();c.translate(l,y);c.scale(width/w,1);c.fillText(String(text),0,0);c.restore()}
  else c.fillText(String(text),l,y)
 }
 function bar(l,y,w,v,color=blue){
  box(l,y,w,14,pale,7)
  if(v>0)box(l,y,w*Math.min(1,v),14,color,7)
 }
 const has=!!x.goal,both=has&&!!p?.goal,pctOf=r=>r.sales/r.goal,ref=has&&x.comparison?.goal?x.comparison:null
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
 c.save()
 c.imageSmoothingQuality='high'
 c.beginPath();c.roundRect(52,15,174,87,10);c.clip()
 if(totalLogo)c.drawImage(totalLogo,0,125,447,223.5,52,15,174,87)
 else label('TOTAL',139,72,40,white,700,164,'center')
 c.restore()
 box(247,28,2,60,'#99e3ee',0)
 c.save()
 c.beginPath();c.roundRect(271,33,50,50,9);c.clip()
 if(branchLogo)c.drawImage(branchLogo,271,33,50,50)
 else label('24°',296,69,26,white,700,46,'center')
 c.restore()
 mark('shop',344,39,38,white)
 label('Paso de la Arena',398,69,31,white,600,300)
 label('UYU',1026,72,23,'#a0e4f4',700,140,'right')
 label(page==null?'Informe semanal':'Detalle de ventas',52,158,52,white,700)
 label('Corte al '+date(x.cut)+' · '+timeLabel(x),1026,153,25,white,500,430,'right')
 if(page!=null){
  const lines=sellerList(x.sellers),start=page*25
  steelCard(44,236,992,1608)
  label('Ventas por vendedor y canal',72,300,37)
  label('UYU con IVA   /   '+date(x.cut),1007,298,23,gray,600,340,'right')
  box(66,335,948,62,ink,10)
  const cols=[86,478,583,720,897,999]
  ;['Nombre en Zeta','Artículos','Comprob.','Ticket','Ventas','%'].forEach((title,j)=>label(title,cols[j],374,20,white,600,350,j?'right':'left'))
  const fmt=n=>n==null?'—':Number(n).toLocaleString('es-UY')
  lines.slice(start,start+25).forEach((row,i)=>{
   const y=438+53*i
   if(i%2===0)box(66,y-32,948,49,'#dfeef4',6)
   label((row.code?row.code+' · ':'')+(row.name||'Sin nombre'),86,y,20,ink,600,291)
   label(fmt(row.items),478,y,20,gray,500,87,'right')
   label(fmt(row.receipts),583,y,20,gray,500,95,'right')
   label(ticket(row),720,y,19,gray,500,126,'right')
   label(money(row.sales),897,y,20,teal,700,165,'right')
   label(x.sales>0?pct(row.sales/x.sales):'—',999,y,18,ink,500,85,'right')
  })
  label('Facturación total del corte',77,1800,30)
  label(money(x.sales),1006,1800,34,teal,700,490,'right')
  label('Zeta Software    /    Informe #'+x.id,48,1890,20,gray)
  label('Página '+(page+1)+' de '+Math.ceil(lines.length/25),1030,1890,20,gray,500,480,'right')
  savePNG()
  return
 }
 const a=metrics(x,p)
 steelCard(44,226,992,284,true)
 const ice='#a8fbff'
 c.save()
 c.beginPath();c.roundRect(44,226,992,284,24);c.clip()
 const brushed=c.createLinearGradient(44,226,1036,390)
 ;['#061d32','#074e60','#082c45','#047283','#06334c','#071f36'].forEach((color,i)=>brushed.addColorStop(i/5,color))
 box(44,226,992,167,brushed,0)
 for(let y=226;y<393;y+=3)box(44,y,992,1,y%2?'#ffffff0b':'#00182725',0)
 c.save();c.transform(1,0,-.43,1,0,0)
 for(const [l,w,shade] of [[694,9,'#63eeff60'],[711,2,'#aefaff9c'],[720,19,'#4ac5de49']])box(l,226,w,167,shade,0)
 c.restore();c.restore()
 relief(44,226,992,167,24,'steel')
 const fraction=!has?0:Math.max(0,Math.min(1,pctOf(x)))
 c.save();c.lineWidth=14
 for(const [value,color] of [[1,'#426678'],[fraction,'#61fff0']]){
  c.beginPath();c.arc(140,305,58,-Math.PI/2,Math.PI*(2*value-.5));c.strokeStyle=color;c.stroke()
 }
 c.restore();mark(fraction===1?'check':'goal',115,280,50,ice)
 label('AVANCE MENSUAL',235,276,26,ice,700,310)
 label(has?pct(pctOf(x)):"—",230,354,78,white,700,303)
 const navy=c.createLinearGradient(624,242,624,366)
 ;[[0,'#376b99'],[.32,'#204c79'],[.68,'#102e54'],[1,'#05152e']].forEach(([t,color])=>navy.addColorStop(t,color))
 box(624,242,394,124,navy,16)
 relief(624,242,394,124,16)
 mark('sales',647,265,26,white);label('FACTURACIÓN CON IVA',684,286,21,'#ebf7ff',700,310)
 label(money(x.sales),645,340,41,white,700,356)
 box(78,382,922,15,'#537486',7)
 if(fraction>0){
  const glow=c.createLinearGradient(78,0,1000,0)
  glow.addColorStop(0,'#19c7ea');glow.addColorStop(1,'#77ffe2')
  box(78,382,922*fraction,15,glow,7)
 }
 const tones={
  amber:['#fff0cb','#e3b76f'],cobalt:['#315a96','#142b58'],sky:['#d0f2fa','#90cfdf'],mint:['#d2f5ef','#86cfc5'],blue:['#e1edf7','#adc6df'],
  petrol:['#10777b','#00414e'],slate:['#486783','#243d58'],indigo:['#e7e7fa','#b7c1e1'],
  positive:['#d9f5e9','#a6dfcc'],negative:['#fbecef','#eac3cc']
 }
 function tint(l,t,w,h,tone,r=16){
  const g=c.createLinearGradient(l,t,l,h+t)
  g.addColorStop(0,tones[tone][0]);g.addColorStop(1,tones[tone][1])
  box(l,t,w,h,g,r)
  relief(l,t,w,h,r)
 }
 if(has&&x.sales>=x.goal)tint(540,408,478,90,'mint')
 if(x.sales<x.goal)tint(540,408,478,90,'amber',15)
 const red=c.createLinearGradient(0,408,0,498)
 ;[[0,'#bf4049'],[.28,'#ae2939'],[.55,'#931d30'],[1,'#681024']].forEach(([t,color])=>red.addColorStop(t,color))
 box(62,408,462,90,red,15)
 c.save();c.beginPath();c.roundRect(62,408,462,90,15);c.clip()
 for(let j=408;j<498;j+=3)box(62,j,462,1,j%2?'#ffffff0d':'#3806171a',0)
 c.restore()
 relief(62,408,462,90,15)
 mark('goal',78,414,30,white);label('Meta mensual',119,438,23,white)
 mark(has&&x.sales>=x.goal?'check':'gap',560,414)
 label(has&&x.sales>x.goal?'Sobre la meta':'Por alcanzar',600,438,23,gray)
 label(has?money(x.goal):'—',78,483,35,white,700,440)
 label(has?money(Math.abs(x.goal-x.sales)):'—',560,483,35,ink,700,438)

 const timing=[
  ['now','MES TRANSCURRIDO',pct(a.elapsed),hours(a.work.used)+' de '+hours(a.work.total)],
  ['goal','CUMPLIMIENTO AL CORTE',a.achieved==null?'—':pct(a.achieved),has?'Meta '+money(a.target):'Sin meta'],
  ['sales','FACTURACIÓN / HORA',a.hourlySales==null?'—':money(a.hourlySales),a.hourlyGoal!=null?'Meta/h '+money(a.hourlyGoal):a.work.used?'Sin meta mensual':'Sin horas al corte'],
  ['chart','PROMEDIO DIARIO',a.avg,a.days+(x.days?' días informados':' días operativos')]
 ]
 const deduction=deductedHours(x.month)
 if(deduction)timing.splice(1,0,['deducted','HORAS DESCONTADAS',hours(deduction.minutes),
   hours(deduction.regular)+' → '+hours(deduction.adjusted)+' · '+pct(deduction.share)])
 const colors={now:'sky',deducted:'cobalt',goal:'petrol',sales:'mint',chart:'slate'}
 const stepWidth=997/timing.length
 timing.forEach(([key,title,value,note],i)=>{
  const l=44+i*stepWidth,w=stepWidth-5,left=l+10
  const fg=['goal','chart','deducted'].includes(key)?white:ink
  tint(l,523,w,91,colors[key])
  if(key==='deducted'){
   c.save();c.beginPath();c.roundRect(l,523,w,91,16);c.clip()
   for(let n=l-94;n<l+w;n+=7){
    c.beginPath();c.moveTo(n,614);c.lineTo(n+91,523);c.strokeStyle='#ffffff0b';c.lineWidth=2;c.stroke()
   }
   box(l+11,524,w-22,2,'#9ae6fc',1)
   c.restore()
  }
  mark(key,left,533,19,fg);label(title,left+23,549,deduction?14:16,fg,700,w-42)
  label(value,left,579,26,fg,700,w-20)
  label(note,left,602,deduction?15:17,fg,500,w-20)
 })
 if(ref){
  if(showChannels){
   tint(44,628,992,88,'sky')
   label('Avance al mismo día',70,661,26)
   label(points(pctOf(x)-pctOf(ref)),1008,661,26,teal,700,225,'right')
   label(date(ref.cut)+' '+timeLabel(ref)+' · '+pct(pctOf(ref))+'   /   '+date(x.cut)+' · '+pct(pctOf(x)),70,696,22,gray,600,492)
   label('Diferencia   '+(a.diff>0?'+':'')+money(a.diff)+'   /   '+a.variation,1008,696,22,ink,700,418,'right')
  }else{
   tint(44,628,992,263,'sky')
   label('Avance al mismo día',72,674,30)
   label(points(pctOf(x)-pctOf(ref)),1004,674,31,teal,700,280,'right')
   ;[ref,x].forEach((r,i)=>{
    const l=72+482*i
    mark(i?'now':'past',l,695,24)
    label((i?'ACTUAL':'ANTERIOR')+'   /   '+date(r.cut)+' · '+timeLabel(r),l+33,715,19,teal,600,405)
    label(pct(pctOf(r)),l,760,34)
    bar(l,773,440,pctOf(r),i?blue:'#577389')
    label(money(r.sales)+' de '+money(r.goal),l,819,21,ink,500,441)
   })
   label('Diferencia de facturación',72,866,22,gray)
   label((a.diff>0?'+':'')+money(a.diff)+'     /     '+a.variation,1004,866,28,teal,700,604,'right')
  }
 }
 if(showChannels){
  const top=ref?728:628, y=top+(ref?47:63), h=878-y, w=233
  const total=cards.reduce((sum,[key])=>sum+channels[key],0)
  steelCard(44,top,992,891-top)
  mark('sales',64,top+(ref?10:16),26)
  label('Total de los 4 canales',99,top+(ref?31:39),25,ink,700,365)
  label('UYU con IVA',666,top+(ref?30:38),17,gray,600,145,'right')
  label(money(total),1015,top+(ref?33:42),ref?30:35,teal,700,336,'right')
  cards.forEach(([key,title,,position],i)=>{
   const l=59+243*i, img=backgrounds.get(key),ml=key==='ml'
   c.save()
   c.beginPath();c.roundRect(l,y,w,h,14);c.clip()
   if(!img){
    box(l,y,w,h,ml?'#ffe700':'#0a4d61',0)
    mark('shop',l+w/2-16,y+10,32,ml?'#242b58':white)
   }else if(ml){
    box(l,y,w,h,'#ffe700',0)
    const width=ref?146:216
    c.drawImage(img,l+(w-width)/2,y+(ref?3:17),width,width*img.height/img.width)
   }else{
    const k=key==='official'?w/img.width:Math.max(w/img.width,h/img.height)
    box(l,y,w,h,'#042637',0)
    c.drawImage(img,l+(w-img.width*k)/2,y-Math.max(0,img.height*k-h)*position,img.width*k,img.height*k)
    const shade=c.createLinearGradient(0,y,0,y+h)
    shade.addColorStop(0,'#00233300')
    shade.addColorStop(1-70/h,'#052c3b00')
    shade.addColorStop(1-49/h,'#042637da')
    shade.addColorStop(1,'#021e30')
    box(l,y,w,h,shade,0)
   }
   relief(l,y,w,h,14,'photo')
   const fg=ml?'#242b58':white
   label(title,l+w/2,y+h-39,19,fg,600,w-16,'center')
   label(money(channels[key]),l+w/2,y+h-10,26,fg,700,w-16,'center')
   c.restore()
  })
 }
 const expand=!ref&&!showChannels
 c.save()
 if(expand)c.translate(0,-277)
 ;[['Variación de la meta',both?change(x.goal/p.goal-1):'—',both?money(p.goal)+' → '+money(x.goal):'Sin comparación'],['Reajuste del mes',!has?'—':x.goal===x.initial?'Sin variación':change(x.goal/x.initial-1),has?'Inicial '+money(x.initial):'Sin meta']].forEach(([title,value,detail],i)=>{
  const l=44+508*i;tint(l,905,484,130,i?'indigo':'blue')
  mark(i?'adjust':trend(both?x.goal-p.goal:null),l+22,917,27)
  label(title,l+61,940,23,gray);label(value,l+22,983,34,teal,700,424);label(detail,l+22,1016,20,ink,500,435)
 })
 c.restore()
 c.save()
 if(expand)c.translate(0,-277)
 steelCard(44,1049,484,expand?529:252)
 label('Acumulado por día de corte',64,1084,24)
 label('● Anterior',65,1114,18,'#576f86')
 label('● Actual',194,1114,18,teal)
 if(has)label('⋯ Meta proporcional',308,1114,18,'#995000',600,204)
 const {max,min,last}=bounds(a.series)
 const X=d=>160+(d-1)*340/(last-1),Y=v=>1135+(expand?388:121)*(max-v)/(max-min)
 for(const v of [max,(max+min)/2,min]){
  box(158,Y(v),345,1,'#a7c1cd',0)
  label((v/100).toLocaleString('es-UY',{notation:'compact',maximumFractionDigits:1}),149,Y(v)+6,17,gray,500,89,'right')
 }
 for(const d of new Set([1,Math.ceil(last/2),last]))label(d,X(d),expand?1552:1285,18,gray,600,36,'center')
 a.series.forEach((data,i)=>{
  c.save();c.strokeStyle=c.fillStyle=['#576f86',teal,'#aa5800'][i];c.lineWidth=3
  c.setLineDash([[6,4],[],[3,4]][i]);c.beginPath()
  data.forEach(([d,v],j)=>j?c.lineTo(X(d),Y(v)):c.moveTo(X(d),Y(v)))
  c.stroke()
  for(const [d,v] of data){c.beginPath();c.arc(X(d),Y(v),[6,4,2][i],0,Math.PI*2);c.fill()}
  c.restore()
 })
 steelCard(552,1049,484,expand?529:252)
 label('Participación por canal',573,1084,24)
 if(!a.channels.length)label('Sin desglose en este corte',574,expand?1300:1176,22,gray)
 if(expand&&a.valid){
  let t=-Math.PI/2
  for(const ch of a.channels){
   const next=t+2*Math.PI*ch.value/x.sales
   if(next>t){
    c.save();c.lineWidth=30;c.strokeStyle=ch.color;c.beginPath();c.arc(794,1201,88,t,next);c.stroke();c.restore()
   }
   t=next
  }
 }
 let start=-Math.PI/2
 a.channels.forEach((ch,i)=>{
  const share=a.valid?ch.value/x.sales:0,y=expand?1341+i*40:1120+i*32
  if(share>0&&!expand){
   c.save();c.lineWidth=18;c.strokeStyle=ch.color;c.beginPath()
   const end=start+share*Math.PI*2
   c.arc(621,1190,45,start,end);c.stroke();c.restore();start=end
  }
  const left=a.valid&&!expand?690:575
  box(left,y-14,12,12,ch.color,6)
  label(ch.name,left+18,y,18,ink,600,111)
  label(money(ch.value),932,y,17,gray,600,109,'right')
  label(a.valid?pct(share):'—',1021,y,17,ink,700,83,'right')
 })
 c.restore()
 mark('chart',48,1317,31);label('Los 4 artículos más vendidos',97,1344,31)
 const scaleQty=Math.max(Number(p?.top[0]?.qty||0),Number(x.top[0]?.qty||0))||1
 ;[p,x].forEach((r,i)=>{
  const l=44+i*508
  steelCard(l,1362,484,485)
  mark(i?'now':'past',l+24,1375,24);label(i?'MES DEL INFORME':'MES ANTERIOR',l+60,1395,19,teal)
  label(r?'Hasta '+date(r.cut)+' · Unidades netas':'Sin corte anterior',l+24,1424,19,gray,500,435)
  for(let j=0;j<4;j++){
   const v=r?.top[j],y=1466+j*98
   const img=v&&pictures.get(photoId(String(v.code||'')))
   if(img){
    box(l+14,y-30,90,90,'#c1dbe3',14)
    box(l+15,y-29,88,88,white,13)
    box(l+19,y-25,80,80,'#d8edf2',10)
    const k=74/Math.max(img.width,img.height)
    c.drawImage(img,l+59-img.width*k/2,y+15-img.height*k/2,img.width*k,img.height*k)
   }
   const offset=img?112:24
   box(l+offset,y-20,26,26,['#fac658','#c1ced6','#e5aa82','#d3e9ef'][j],13)
   label(j+1,l+offset+13,y,18,ink,700,22,'center')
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
   label(name,l+offset,y+24,19,gray,400,458-offset)
   if(i&&v)label(skuChange(x,v),l+offset,y+46,17,teal,600,458-offset)
   box(l+offset,y+55,458-offset,6,pale,3)
   if(v)box(l+offset,y+55,(458-offset)*Number(v.qty)/scaleQty,6,blue,3)
  }
 })
 if(has){
  tint(39,1859,354,47,'sky',11)
  tint(399,1859,352,47,a.gap<0?'negative':a.gap>0?'positive':'blue',11)
 }
 if(has)label('Meta al corte  '+money(a.target),48,1888,21,ink,600,338)
 if(has)label('Diferencia  '+(a.gap>0?'+':'')+money(a.gap),408,1888,21,a.gap<0?'#781933':a.gap>0?'#00523a':ink,700,335)
 label(ref?'pp = puntos porcentuales':'Zeta Software · #'+x.id,1030,1888,19,gray,500,270,'right')
 savePNG()
 function savePNG(){
 canvas.toBlob(blob=>{
  if(!blob){$('#error').textContent='No se pudo generar la imagen.';return}
  const a=document.createElement('a')
  a.href=URL.createObjectURL(blob);a.download='TOTAL_'+(page!=null?'vendedores_'+(page+1)+'_':'')+x.cut+'_'+canvas.width+'x'+canvas.height+'.png'
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
 },'image/png')
}
}
