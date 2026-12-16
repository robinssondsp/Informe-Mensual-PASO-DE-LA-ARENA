import assert from 'node:assert/strict';
import worker from './worker.mjs';
const url='https://test.invalid';
const env={PUBLIC_ORIGIN:url,LOGIN_LIMIT:{limit:async()=>({success:true})}};
let calls=0;
globalThis.fetch=async (dest,opts)=>{
  calls++;
  assert.equal(dest,'https://total-informes-semanales.onrender.com/login');
  assert.equal(opts.headers.get('origin'),new URL(dest).origin);
  assert.equal(opts.headers.get('cookie'),'sesion=test');
  assert.equal(opts.headers.has('authorization'),false);
  return new Response(null,{status:303,headers:{location:'/', 'set-cookie':'sesion=new; Secure; HttpOnly'}});
};
const headers={'origin':url,'sec-fetch-site':'same-origin','x-total':'1','cf-connecting-ip':'192.0.2.1','cookie':'other=x; sesion=test','authorization':'dummy'};
const send=(path,extra={},e=env,method='POST')=>worker.fetch(new Request(url+path,{method,headers:{...headers,...extra}}),e);
for(const [status,...args] of [
 [403,'/login',{},{}],[403,'/login',{origin:'https://example.org'}],
 [403,'/login',{'sec-fetch-site':'cross-site'}],[403,'/login',{'x-total':'0'}],
 [404,'/other'],[405,'/api',{},env,'DELETE'],[413,'/upload',{'content-length':'50000000'}],
 [503,'/login',{}, {PUBLIC_ORIGIN:url}],
 [429,'/login',{}, {...env,LOGIN_LIMIT:{limit:async()=>({success:false})}}]
]) assert.equal((await send(...args)).status,status);
assert.equal(calls,0);
const result=await send('/login');
assert.equal(calls,1);
assert.equal(result.status,303);
assert.equal(result.headers.get('location'),'/');
assert.match(result.headers.get('set-cookie'),/HttpOnly/);
assert.match(result.headers.get('cache-control'),/no-store/);
console.log('10 Worker cases passed');
