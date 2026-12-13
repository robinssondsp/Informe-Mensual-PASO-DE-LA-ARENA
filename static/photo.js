// Process a product once, before uploading. Only edge-connected white is removed.
function productCanvas(image,removeWhite=true,options={}){
 const canvas=document.createElement('canvas')
 const scale=Math.min(1,640/Math.max(image.width,image.height))
 canvas.width=Math.max(1,Math.round(image.width*scale))
 canvas.height=Math.max(1,Math.round((options.height||image.height)*scale))
 const c=canvas.getContext('2d'),w=canvas.width,h=canvas.height
 c.drawImage(image,0,0,image.width,options.height||image.height,0,0,w,h)
 if(!removeWhite)return canvas
 const frame=c.getImageData(0,0,w,h),buf=frame.data
 const queue=new Int32Array(w*h),seen=new Uint8Array(w*h)
 let start=0,end=0
 function visit(i){
  if(seen[i])return
  seen[i]=1
  const p=i*4
  const low=Math.min(buf[p],buf[p+1],buf[p+2]),high=Math.max(buf[p],buf[p+1],buf[p+2])
  if(buf[p+3]&& (low<(options.threshold||238)||high-low>19))return
  buf[p+3]=0;queue[end++]=i
 }
 for(let i=0;i<w;i++){visit(i);visit((h-1)*w+i)}
 for(let y=0;y<h;y++){visit(y*w);visit(y*w+w-1)}
 for(const [x,y] of options.holes||[])visit(y*w+x)
 while(start<end){
  const i=queue[start++]
  if(i%w)visit(i-1)
  if(i%w<w-1)visit(i+1)
  if(i>=w)visit(i-w)
  if(i<w*(h-1))visit(i+w)
 }
 let left=w,right=0,top=h,bottom=0
 for(let i=0;i<w*h;i++)if(buf[i*4+3]){
  const x=i%w,y=Math.floor(i/w)
  left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y)
 }
 if(right<left||bottom<top)throw Error('No se detectó el producto. Probá sin quitar el fondo.')
 c.putImageData(frame,0,0)
 const out=document.createElement('canvas')
 out.width=right-left+1;out.height=bottom-top+1
 out.getContext('2d').drawImage(canvas,-left,-top)
 return out
}
