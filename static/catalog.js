const dialogPhotos=$('#catalog-dialog'),editor=$('#catalog-form'),preview=$('#photo-preview'),statusPhotos=$('#catalog-status'),searchPhotos=$('#catalog-search'),savePhoto=editor.querySelector('button')
let selectedImage=null, reading=0
function showCatalog(){
 const grid=$('#catalog-grid')
 grid.replaceChildren()
 const codes=Object.keys(catalog).sort().filter(k=>k.includes(searchPhotos.value.toUpperCase().trim()))
 for(const code of codes){
  const tile=document.createElement('button'),frame=document.createElement('span'),img=new Image()
  frame.className='frame';img.loading='lazy';img.src='/photos/'+catalog[code];img.alt=''
  frame.append(img);tile.append(frame,code);tile.onclick=()=>selectCode(code);grid.append(tile)
 }
 if(!codes.length)grid.textContent='No hay fotos para mostrar.'
}
function displayPhoto(){
 const id=photoId(editor.elements.sku.value)
 preview.replaceChildren();savePhoto.disabled=true
 savePhoto.textContent=id?'Reemplazar foto':'Guardar foto'
 editor.querySelector('[role=alert]').textContent=''
 if(selectedImage){
  try{
   const thumb=productCanvas(selectedImage,editor.elements.cutout.checked)
   preview.append(thumb);savePhoto.disabled=false
  }catch(e){editor.querySelector('[role=alert]').textContent=e.message}
 }else if(id){
  const img=new Image();img.src='/photos/'+id;img.alt=editor.elements.sku.value;preview.append(img)
 }else preview.textContent='Vista previa'
}
function selectCode(code){
 reading++;editor.reset();selectedImage=null;editor.elements.sku.value=code
 displayPhoto();dialogPhotos.scrollTop=0
}
function openCatalog(code=''){
 searchPhotos.value='';statusPhotos.textContent=Object.keys(catalog).length+' fotos guardadas'
 selectCode(code);showCatalog();dialogPhotos.showModal()
}
$('#catalog-open').onclick=()=>openCatalog()
$('#catalog-close').onclick=()=>dialogPhotos.close()
$('#report').addEventListener('click',e=>{const b=e.target.closest('[data-sku]');if(b)openCatalog(b.dataset.sku)})
searchPhotos.oninput=showCatalog
editor.elements.sku.oninput=displayPhoto
editor.elements.cutout.onchange=displayPhoto
editor.elements.photo.onchange=async()=>{
 const file=editor.elements.photo.files[0],n=++reading
 selectedImage=null;displayPhoto()
 if(!file)return
 try{
  if(file.size>10485760||!['image/png','image/webp','image/jpeg'].includes(file.type))throw Error()
  const img=await createImageBitmap(file)
  if(n!==reading){img.close();return}
  selectedImage=img;displayPhoto()
 }catch{editor.querySelector('[role=alert]').textContent='Elegí un archivo PNG, JPG o WebP válido de hasta 10 MB.'}
}
editor.onsubmit=async e=>{
 e.preventDefault()
 const canvas=preview.querySelector('canvas')
 if(!canvas||savePhoto.disabled)return
 const sku=editor.elements.sku.value.trim().toUpperCase(),data=new FormData()
 data.set('sku',sku);data.set('version',photoId(sku)||0)
 savePhoto.disabled=true
 try{
  const encoded=canvas.toDataURL('image/webp',.92)
  if(!encoded.startsWith('data:image/webp;'))throw Error('Este navegador no admite la conversión a WebP. Usá Chrome o Edge.')
  data.set('image',encoded.split(',')[1])
  const r=await post('/photos',data)
  if(r.status===401)return location.reload()
  const result=await r.json()
  if(!r.ok)throw Error(typeof result.detail==='string'?result.detail:'Revisá el SKU y la foto.')
  catalog=result.catalog;selectCode('');searchPhotos.value='';showCatalog()
  statusPhotos.textContent='Foto guardada para '+sku+' · '+Object.keys(catalog).length+' en el catálogo'
  render($('#history').value)
 }catch(err){editor.querySelector('[role=alert]').textContent=err.message;savePhoto.disabled=false}
}
