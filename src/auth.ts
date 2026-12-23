import { audit, body, check, clean, DAY, json, type Env, type Session, type User } from './core';

const cookie = 'qldh_session';
const encoder = new TextEncoder();
const random = (size: number) => crypto.getRandomValues(new Uint8Array(size));
const encode = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const decode = (value: string) => Uint8Array.from(atob(value.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
const digest = async (value: string) => encode(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(value))));
function equal(a: string,b: string) {
  let mismatch = a.length ^ b.length;
  for (let index=0;index<b.length;index++) mismatch |= (a.charCodeAt(index)||0)^b.charCodeAt(index);
  return mismatch===0;
}
type AuthEnv = Env & { PASSWORD_PEPPER?: string };
async function derive(env: AuthEnv, password: string, salt: Uint8Array<ArrayBuffer>) {
  check(env.PASSWORD_PEPPER && env.PASSWORD_PEPPER.length>=32,'Máy chủ chưa cấu hình PASSWORD_PEPPER.',503);
  const key = await crypto.subtle.importKey('raw',encoder.encode(password+'\0'+env.PASSWORD_PEPPER),'PBKDF2',false,['deriveBits']);
  return encode(new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt,iterations:100000},key,256)));
}
async function hash(env: AuthEnv, password: string) {
  const salt = random(18);
  return encode(salt)+'.'+await derive(env,password,salt);
}
async function verifies(env: AuthEnv, password: string, stored?: string) {
  const [salt, expected] = stored?.split('.') ?? [encode(new Uint8Array(18)), '0'.repeat(43)];
  return equal(await derive(env,password,decode(salt)),expected);
}
function password(value: unknown) {
  check(typeof value==='string' && value.length>=14 && value.length<=200,'Mật khẩu cần từ 14 đến 200 ký tự.');
  return value;
}
function email(value: unknown) {
  const result = clean(value,120).toLowerCase();
  check(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result),'Email không hợp lệ.');
  return result;
}
function setCookie(req: Request, value: string, seconds: number) {
  const secure = new URL(req.url).protocol==='https:' ? '; Secure' : '';
  return cookie+'='+value+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+seconds+secure;
}
export async function session(env: Env, req: Request): Promise<Session | null> {
  const match = req.headers.get('Cookie')?.match(/(?:^|;\s*)qldh_session=([\w-]{43})(?:;|$)/);
  if (!match) return null;
  return env.DB.prepare(`SELECT u.id,u.name,u.email,u.role,u.active,u.must_change,s.token,s.seen
    FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.expires>? AND u.active=1`)
    .bind(await digest(match[1]),Date.now()).first<Session>();
}
export async function touch(env: Env, user: Session) {
  const now = Date.now();
  if (user.seen > now-60000) return;
  await env.DB.batch([
    env.DB.prepare('UPDATE sessions SET seen=? WHERE token=? AND expires>? AND seen<=?').bind(now,user.token,now,now-60000),
    env.DB.prepare('UPDATE users SET last_seen=? WHERE id=? AND active=1 AND EXISTS (SELECT 1 FROM sessions WHERE token=? AND expires>?)')
      .bind(now,user.id,user.token,now),
  ]);
}
async function throttle(env: Env, keys: string[]) {
  const cutoff = Date.now()-900000;
  const now = Date.now();
  const results = await env.DB.batch(keys.map(key=>env.DB.prepare(`INSERT INTO attempts VALUES(?,?,1)
    ON CONFLICT(key) DO UPDATE SET count=CASE WHEN window<? THEN 1 ELSE count+1 END,
    window=CASE WHEN window<? THEN excluded.window ELSE window END RETURNING count`).bind(key,now,cutoff,cutoff)));
  check(results.every((row,index)=>Number((row.results[0] as {count:number}).count) <= (index ? 8 : 35)),'Đã vượt số lần thử. Vui lòng thử lại sau tối đa 15 phút.',429);
}
export async function publicAuth(env: AuthEnv, req: Request, path: string) {
  const db = env.DB;
  if (path==='/setup' && req.method==='GET') {
    const admin = await db.prepare("SELECT id FROM users WHERE role='admin'").first();
    return json({available:!admin && !!env.SETUP_TOKEN});
  }
  if (req.method!=='POST') return;
  if (path==='/setup') {
    const data = await body(req,2000);
    check(env.SETUP_TOKEN && env.SETUP_TOKEN.length>=32,'Chưa cấu hình khóa khởi tạo.',503);
    const key = clean(data.token,200);
    check(equal(await digest(key),await digest(env.SETUP_TOKEN)),'Khóa khởi tạo không đúng.',403);
    const exists = await db.prepare("SELECT id FROM users WHERE role='admin'").first();
    check(!exists,'Admin đã được khởi tạo.',409);
    const name = clean(data.name) || 'Quản trị viên';
    const result = await db.prepare("INSERT INTO users(id,name,email,role,must_change,password) VALUES('ADMIN',?,?,'admin',0,?) ON CONFLICT DO NOTHING")
      .bind(name,email(data.email),await hash(env,password(data.password))).run();
    check(result.meta.changes===1,'Admin đã được khởi tạo.',409);
    await audit(db,'ADMIN','setup').run();
    return json({ok:true},201);
  }
  if (path==='/login') {
    const data = await body(req,2000);
    const address = email(data.email);
    const supplied = clean(data.password,200) === '' ? '' : data.password;
    check(typeof supplied==='string','Mật khẩu không hợp lệ.');
    const client = req.headers.get('CF-Connecting-IP') || 'local';
    await throttle(env, ['ip:'+await digest(client),'email:'+await digest(address)]);
    const user = await db.prepare('SELECT * FROM users WHERE email=?').bind(address).first<User & {password:string}>();
    check(await verifies(env,supplied,user?.password) && user?.active,'Email hoặc mật khẩu không đúng.',401);
    const now=Date.now(), value=encode(random(32));
    const results=await db.batch([
      db.prepare('INSERT INTO sessions SELECT ?,id,?,? FROM users WHERE id=? AND active=1 AND password=?')
        .bind(await digest(value),now+DAY,now,user.id,user.password),
      db.prepare('UPDATE users SET last_seen=? WHERE id=? AND active=1 AND password=?').bind(now,user.id,user.password),
      db.prepare(`INSERT INTO access_log(user_id,action,at) SELECT id,'login',? FROM users WHERE id=? AND active=1 AND password=?`).bind(now,user.id,user.password),
      db.prepare('DELETE FROM attempts WHERE key=?').bind('email:'+await digest(address)),
      db.prepare('DELETE FROM sessions WHERE user_id=? AND expires<=?').bind(user.id,now),
    ]);
    check(results[0].meta.changes===1,'Tài khoản vừa thay đổi. Vui lòng đăng nhập lại.',401);
    return json({id:user.id,name:user.name,role:user.role,email:user.email,must_change:user.must_change},200,{'Set-Cookie':setCookie(req,value,86400)});
  }
}
export async function account(env: AuthEnv, req: Request, path: string, user: Session) {
  const db=env.DB;
  if (path==='/me' && req.method==='GET') {
    const {token,seen,...profile}=user;
    return json(profile);
  }
  if (path==='/logout' && req.method==='POST') {
    await db.batch([db.prepare('DELETE FROM sessions WHERE token=?').bind(user.token),audit(db,user.id,'logout')]);
    return json({ok:true},200,{'Set-Cookie':setCookie(req,'',0)});
  }
  if (path==='/password' && req.method==='POST') {
    const input=await body(req,2000);
    check(typeof input.current==='string' && input.current.length<=200,'Mật khẩu hiện tại không hợp lệ.');
    const selected=await db.prepare('SELECT password FROM users WHERE id=?').bind(user.id).first<string>('password');
    await throttle(env,['password:'+user.id]);
    check(await verifies(env,input.current,selected ?? undefined),'Mật khẩu hiện tại không đúng.');
    const next=password(input.password);
    check(input.current!==next,'Hãy chọn một mật khẩu mới.');
    const saved=await db.batch([
      db.prepare('UPDATE users SET password=?,must_change=0 WHERE id=? AND active=1 AND password=?')
        .bind(await hash(env,next),user.id,selected),
      db.prepare('DELETE FROM sessions WHERE user_id=?').bind(user.id),
      audit(db,user.id,'password_changed'),
    ]);
    check(saved[0].meta.changes===1,'Tài khoản vừa thay đổi. Vui lòng đăng nhập lại.',409);
    return json({ok:true},200,{'Set-Cookie':setCookie(req,'',0)});
  }
}
export async function users(env: AuthEnv, req: Request, parts: string[], user: Session) {
  const db=env.DB;
  const columns='id,name,email,role,active,must_change,last_seen';
  if (req.method==='GET') return json((await db.prepare('SELECT '+columns+' FROM users ORDER BY id').all()).results);
  const input=await body(req,3000);
  if (!parts[1] && req.method==='POST') {
    const id=clean(input.id,24).toUpperCase(), name=clean(input.name);
    check(/^NV(?:0[1-9]|10)$/.test(id) && name,'Mã dùng từ NV01 đến NV10 và cần nhập họ tên.');
    const pass=encode(random(18));
    const target=email(input.email);
    const result=await db.prepare("INSERT INTO users(id,name,email,role,password) VALUES(?,?,?,'member',?) ON CONFLICT DO NOTHING")
      .bind(id,name,target,await hash(env,pass)).run();
    check(result.meta.changes===1,'Mã hoặc email đã tồn tại.',409);
    await audit(db,user.id,'user_created',id).run();
    return json({id,password:pass},201);
  }
  const id=parts[1];
  check(/^NV(?:0[1-9]|10)$/.test(id),'Tài khoản nhân viên không tồn tại.',404);
  const current=await db.prepare("SELECT "+columns+" FROM users WHERE id=? AND role='member'").bind(id).first<User>();
  check(current,'Tài khoản nhân viên không tồn tại.',404);
  if (parts[2]==='reset' && req.method==='POST') {
    const pass=encode(random(18));
    await db.batch([
      db.prepare('UPDATE users SET password=?,must_change=1 WHERE id=?').bind(await hash(env,pass),id),
      db.prepare('DELETE FROM sessions WHERE user_id=?').bind(id),audit(db,user.id,'user_reset',id),
    ]);
    return json({id,password:pass});
  }
  if (parts.length===2 && req.method==='PATCH') {
    const name=clean(input.name ?? current.name), target=email(input.email ?? current.email);
    const active=input.active ?? !!current.active;
    check(name && typeof active==='boolean','Thông tin tài khoản không hợp lệ.');
    const duplicate=await db.prepare('SELECT id FROM users WHERE email=? AND id<>?').bind(target,id).first();
    check(!duplicate,'Email đã tồn tại.',409);
    const changes=[db.prepare('UPDATE users SET name=?,email=?,active=? WHERE id=?').bind(name,target,Number(active),id)];
    if (!active || target!==current.email) changes.push(db.prepare('DELETE FROM sessions WHERE user_id=?').bind(id));
    changes.push(audit(db,user.id,active?'user_updated':'user_locked',id));
    await db.batch(changes);
    return json({ok:true});
  }
}
