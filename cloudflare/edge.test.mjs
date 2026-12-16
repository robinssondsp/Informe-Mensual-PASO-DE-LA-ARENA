import assert from 'node:assert/strict';
import worker from './worker.mjs';
import { randomBytes } from 'node:crypto';
const site='https://test.invalid';
const key=randomBytes(32).toString('hex');
const env={PUBLIC_ORIGIN:site,TOTAL_EDGE_KEY:key};
let calls=0;
globalThis.fetch=async (target,opts)=>{
  calls++;
  assert.equal(target,'https://total-informes-semanales.onrender.com/validate-upload');
  assert.equal(opts.headers.get('x-total-edge'),key);
  assert.equal(opts.headers.get('cookie'),'sesion=local');
  const form=await new Response(opts.body,{headers:opts.headers}).formData();
  for (const name of ['sales','items']) assert.equal(await form.get(name).text(),name);
  return Response.json({saved:false});
};
const headers={'sec-fetch-site':'same-origin','x-total':'1',origin:site,'x-total-edge':'untrusted',cookie:'extra=x; sesion=local'};
function send(path,extra={}){
 const body=new FormData();
 for(const name of ['sales','items'])body.set(name,new Blob([name]),name+'.xlsx');
 return worker.fetch(new Request(site+path,{method:'POST',body,headers:{...headers,...extra}}),env);
}
assert.equal((await send('/validate-upload',{origin:'https://other.invalid'})).status,403);
assert.equal((await send('/validate-upload',{'content-length':'50000000'})).status,413);
assert.equal((await send('/login',{'cf-connecting-ip':'192.0.2.1'})).status,503);
env.LOGIN_LIMIT={limit:async()=>({success:false})};
assert.equal((await send('/login',{'cf-connecting-ip':'192.0.2.1'})).status,429);
const result=await send('/validate-upload');
assert.equal(result.status,200);
assert.equal((await result.json()).saved,false);
assert.match(result.headers.get('cache-control'),/no-store/);
assert.equal(calls,1);
console.log('Worker OK');
