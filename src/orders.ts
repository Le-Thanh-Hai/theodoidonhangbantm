import {body,check,clean,fields,json,placeholders,today,validateOrder,type Env,type Order,type OrderData,type Session} from './core';

export const selectSummary = 'id,code,title,due,owner,status,progress,blockers,note,stage,source_person,unit,kind,plan_year,part,plan_code,request_code,contract,supplier,created,updated,actor,version';
export function insertOrder(db: D1Database, id: string, data: OrderData, actor: string, at: number, event: string, marker=null as string|null) {
  return db.prepare(`INSERT INTO orders(id,${fields.join(',')},created,updated,actor,event,marker)
    SELECT ${placeholders(1+fields.length+5)}
    WHERE (? IS NULL OR EXISTS(SELECT 1 FROM users WHERE id=? AND role='member' AND active=1))
    ON CONFLICT(id) DO NOTHING RETURNING id`).bind(id,...fields.map(field=>data[field]),at,at,actor,event,marker,data.owner,data.owner);
}
export function updateOrder(db: D1Database, id: string, data: OrderData, actor: string, at: number, version: number, event: string, member: string|null, marker=null as string|null) {
  return db.prepare(`UPDATE orders SET ${fields.map(field=>field+'=?').join(',')},updated=?,actor=?,version=version+1,event=?,marker=?
    WHERE id=? AND version=? AND (? IS NULL OR owner=?)
    AND (owner IS ? OR ? IS NULL OR EXISTS(SELECT 1 FROM users WHERE id=? AND role='member' AND active=1)) RETURNING id`)
    .bind(...fields.map(field=>data[field]),at,actor,event,marker,id,version,member,member,data.owner,data.owner,data.owner);
}
export async function orders(env: Env, req: Request, url: URL, parts: string[], user: Session) {
  const db=env.DB, admin=user.role==='admin', id=parts[1];
  if (!id && req.method==='GET') {
    const p=url.searchParams, where=['1=1'], params: (string|number)[]=[];
    if (!admin) { where.push('owner=?'); params.push(user.id); }
    for (const key of ['owner','status','stage','plan_year']) {
      const value=p.get(key);
      if (!value || (key==='owner' && !admin)) continue;
      if (key==='owner' && value==='unassigned') where.push('owner IS NULL');
      else { where.push(key+'=?'); params.push(clean(value,250)); }
    }
    const q=clean(p.get('q'),160);
    if (q) {
      where.push('(code LIKE ? OR title LIKE ? OR plan_code LIKE ? OR request_code LIKE ? OR source_person LIKE ?)');
      params.push(...Array(5).fill('%'+q+'%'));
    }
    if (p.get('late')==='1') { where.push("due<? AND status NOT IN ('done','cancelled')"); params.push(today()); }
    const page=Math.max(1, Math.min(100000,parseInt(p.get('page')||'1',10)||1));
    const filter=where.join(' AND '), size=25;
    const [list,total]=await db.batch([
      db.prepare('SELECT '+selectSummary+' FROM orders WHERE '+filter+' ORDER BY updated DESC,code,id LIMIT ? OFFSET ?').bind(...params,size,(page-1)*size),
      db.prepare('SELECT COUNT(*) AS total FROM orders WHERE '+filter).bind(...params),
    ]);
    return json({rows:list.results,total:(total.results[0] as {total:number}).total,page,size});
  }
  if (!id && req.method==='POST') {
    check(admin,'Chỉ Admin được tạo đơn.',403);
    const data=validateOrder(await body(req));
    const key='M:'+data.code;
    const result=await insertOrder(db,key,data,user.id,Date.now(),'created').first('id');
    check(result,'Mã đã tồn tại hoặc tài khoản phân công không hoạt động.',409);
    return json({id:key},201);
  }
  if (!id) return;
  const row=await db.prepare('SELECT * FROM orders WHERE id=? AND (?=1 OR owner=?)').bind(id,Number(admin),user.id).first<Order>();
  check(row,'Không tìm thấy đơn hàng trong phạm vi truy cập.',404);
  if (parts[2]==='history' && req.method==='GET') {
    const result=await db.prepare(`SELECT h.version,h.at,h.actor,h.event,
      json_extract(h.snapshot,'$.status') status,json_extract(h.snapshot,'$.progress') progress,
      json_extract(h.snapshot,'$.owner') owner,json_extract(h.snapshot,'$.note') note
      FROM history h WHERE order_id=? AND (?=1 OR json_extract(h.snapshot,'$.owner')=?) ORDER BY version DESC LIMIT 50`)
      .bind(id,Number(admin),user.id).all();
    return json(result.results);
  }
  if (parts.length!==2) return;
  if (req.method==='GET') return json(row);
  if (req.method==='PATCH') {
    const input=await body(req);
    check(Number.isInteger(input.version) && input.version===row.version,'Dữ liệu vừa thay đổi. Mở lại đơn trước khi lưu.',409);
    const data=validateOrder(input,row,admin);
    if (fields.every(key=>data[key]===row[key])) return json({ok:true,version:row.version});
    const result=await updateOrder(db,id,data,user.id,Date.now(),row.version,data.owner!==row.owner?'assigned':'updated',admin?null:user.id).first('id');
    check(result,'Đơn đã thay đổi hoặc tài khoản phân công không hoạt động. Vui lòng tải lại.',409);
    return json({ok:true,version:row.version+1});
  }
}
export async function dashboard(env: Env,user: Session) {
  const admin=user.role==='admin', db=env.DB;
  const scope='(?=1 OR owner=?)';
  const filter=[Number(admin),user.id];
  const cutoff=today(Date.now()+7*86400000);
  const queries=[
    db.prepare(`SELECT status,COUNT(*) count FROM orders WHERE ${scope} GROUP BY status`).bind(...filter),
    db.prepare(`SELECT SUM(CASE WHEN due<? THEN 1 ELSE 0 END) late,
      SUM(CASE WHEN due>=? AND due<=? THEN 1 ELSE 0 END) soon, COUNT(CASE WHEN blockers<>'' THEN 1 END) AS issues
      FROM orders WHERE ${scope} AND status NOT IN ('done','cancelled')`).bind(today(),today(),cutoff,...filter),
    db.prepare(`SELECT ${selectSummary} FROM orders WHERE ${scope} AND due<=? AND status NOT IN ('done','cancelled')
      ORDER BY due,code LIMIT 8`).bind(...filter,cutoff),
  ];
  if (admin) queries.push(db.prepare(`SELECT owner,u.name,COUNT(*) count FROM orders LEFT JOIN users u ON owner=u.id GROUP BY owner ORDER BY count DESC`));
  const [states,flags,watch,owners]=await db.batch(queries);
  return json({states:states.results,flags:flags.results[0],watch:watch.results,owners:owners?.results ?? []});
}
export async function access(env: Env) {
  const ms=Date.now();
  const [people,logs]=await env.DB.batch([
    env.DB.prepare(`SELECT u.id,name,email,role,active,last_seen,
      EXISTS(SELECT 1 FROM sessions WHERE user_id=u.id AND expires>? AND seen>=? AND u.active=1) online
      FROM users u ORDER BY online DESC,last_seen DESC,id`).bind(ms,ms-300000),
    env.DB.prepare('SELECT l.*,u.name FROM access_log l JOIN users u ON l.user_id=u.id ORDER BY l.id DESC LIMIT 80'),
  ]);
  return json({people:people.results,logs:logs.results});
}
