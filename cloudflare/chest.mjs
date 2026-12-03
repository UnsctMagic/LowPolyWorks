// Only immutable private R2 objects are referenced here. These files are never staged as public assets.
export const chestObjects = {
  '/model/krell/index.html': ['chest/e35cf1e55ed34ea881a97229e87d698706d95eeff1e7ab36590b034b27d14a86','text/html; charset=utf-8'],
  '/model/krell/unit.json': ['chest/240a07e035f7628f83c4973178f2baa0f11a0d43ed459dd08d75ecb4516b727c','application/json; charset=utf-8'],
  '/models/WH_VC_Krell.mdx': ['chest/579b5218db204178847527d6fcfbb9d42eb5b98d89351188be877e327c4a8706','application/octet-stream'],
  '/thumbs/unit-krell.png': ['chest/698ae421006c113491cf68ddf954ee1a7da96926faf53277449e5cc05a32ec26','image/png'],
};
export const chestRoutes = ['/shredder/chest/*','/model/krell','/model/krell/*','/models/WH_VC_Krell.mdx','/thumbs/unit-krell.png'];
const privateHeaders={'Cache-Control':'private, no-store','Vary':'Cookie','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff'};
const denied=(status=404)=>new Response(status===404?'Not found':null,{status,headers:privateHeaders});

export async function serveChest(request,env) {
  const url=new URL(request.url);
  const play=url.pathname.startsWith('/shredder/chest/');
  let path=url.pathname;
  if(['/model/krell','/model/krell/','/model/krell/index'].includes(path))path='/model/krell/index.html';
  const object=chestObjects[path];
  if(!play&&!object)return null;
  const headers=new Headers({Origin:'https://www.lowpolyworks.com'});
  const cookie=request.headers.get('Cookie')?.match(/(?:^|;\s*)(__Host-lpwChest=[a-f0-9]{64})(?:;|$)/)?.[1];
  if(cookie)headers.set('Cookie',cookie);
  let action='access';
  if(play){
    action=url.pathname.slice('/shredder/chest/'.length);
    if(!['peek','attack','feed','open'].includes(action))return denied();
    if(request.method!=='POST'||request.headers.get('Origin')!==url.origin)return denied(403);
    if(action==='open' && ['www.lowpolyworks.com','lowpolyworks.com'].includes(url.hostname)){
      for(const field of ['x-lpw-count','x-lpw-visitor','x-lpw-testing']){
        if(request.headers.has(field))headers.set(field,request.headers.get(field));
      }
    }
  }else{
    if(!['GET','HEAD'].includes(request.method))return denied(405);
    if(!cookie)return denied();
  }
  const auth=await fetch('https://lowpolyworks-vault.lowpolyworks-internal-tracker.workers.dev/api/chest/'+action,{method:'POST',headers,redirect:'manual'});
  if(play){
    const outbound=new Headers(privateHeaders);
    if(auth.headers.has('Set-Cookie'))outbound.set('Set-Cookie',auth.headers.get('Set-Cookie'));
    return new Response(null,{status:auth.status,headers:outbound});
  }
  if(auth.status!==204)return denied(auth.status>=500?503:404);
  const file=await env.LARGE_ASSETS[request.method==='HEAD'?'head':'get'](object[0]);
  if(!file)return denied(503);
  return new Response(request.method==='HEAD'?null:file.body,{headers:{...privateHeaders,'Content-Type':object[1],'Content-Length':String(file.size)}});
}
