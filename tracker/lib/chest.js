import {createHash,randomBytes,randomInt,randomUUID} from 'node:crypto';
import {allowedOrigins,countryCode,eventPath,validateEvent} from './events.js';
import {eventRow} from './d1.js';

const chances = {peek:20,feed:75,attack:25};
const sessionCookie = '__Host-lpwChest';
const reply = (status,headers={}) => new Response(null,{status,headers:{'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow',...headers}});
const hash = token => createHash('sha256').update(token).digest('hex');

export async function chestRequest(request,{DB:db}) {
  if(request.method!=='POST' || !allowedOrigins.has(request.headers.get('origin')))return reply(403);
  const action=new URL(request.url).pathname.slice('/api/chest/'.length);
  const token=request.headers.get('cookie')?.match(/(?:^|;\s*)__Host-lpwChest=([a-f0-9]{64})(?:;|$)/)?.[1];
  const key=token && hash(token);
  const chest=key && await db.prepare('SELECT opened FROM shredder_chests WHERE token_hash=?').bind(key).first();
  if(Object.hasOwn(chances,action)){
    if(chest)return reply(chest.opened ? 409 : 200);
    if(randomInt(100)>=chances[action])return reply(204);
    const credential=randomBytes(32).toString('hex');
    await db.prepare('INSERT INTO shredder_chests (token_hash) VALUES (?)').bind(hash(credential)).run();
    return reply(200,{'Set-Cookie':sessionCookie+'='+credential+'; Path=/; HttpOnly; Secure; SameSite=Strict'});
  }
  if(action==='access')return reply(chest?.opened ? 204 : 404);
  if(action!=='open'||!chest)return reply(404);
  if(chest.opened)return reply(204);

  const statements=[];
  if(request.headers.get('x-lpw-count')==='1'){
    const visitorId=request.headers.get('x-lpw-visitor')||undefined;
    const event=validateEvent({id:randomUUID(),kind:'shredder',counts:{chest:1},visitorId,testing:request.headers.get('x-lpw-testing')==='1'});
    if(!event)return reply(400);
    const at=new Date();
    event.country=countryCode(request.headers.get('cf-ipcountry'));
    const row=eventRow(eventPath(event,at),at);
    // Both statements commit together. Even simultaneous opens in different tabs count once.
    statements.push(db.prepare(`INSERT INTO events (pathname,recorded_at,date,kind,model,format,visitor,country,valid)
      SELECT ?,?,?,?,?,?,?,?,? FROM shredder_chests WHERE token_hash=? AND opened=0`)
      .bind(row.pathname,row.recorded_at,row.date,row.kind,row.model,row.format,row.visitor,row.country,row.valid,key));
  }
  statements.push(db.prepare('UPDATE shredder_chests SET opened=1 WHERE token_hash=? AND opened=0').bind(key));
  await db.batch(statements);
  return reply(204);
}
