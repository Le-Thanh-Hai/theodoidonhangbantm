import {audit,body,check,clean,fields,json,placeholders,validateOrder,type Env,type Order,type OrderData,type Session} from './core';
import {insertOrder,updateOrder} from './orders';

type ImportRow={line:number; order_id:string; data:string; expected:number|null; state:string; message:string; diff:string};

export async function imports(env: Env,req: Request,parts: string[],user: Session) {
  const db=env.DB, id=parts[1];
  if (!id && req.method==='GET') {
    return json((await db.prepare(`SELECT i.id,i.label,i.mode,i.created,
      (SELECT COUNT(*) FROM import_rows WHERE import_id=i.id AND state='applied') applied,
      (SELECT COUNT(*) FROM import_rows WHERE import_id=i.id) total
      FROM imports i WHERE i.actor=? ORDER BY created DESC LIMIT 20`).bind(user.id).all()).results);
  }
  if (!id && req.method==='POST') {
    const input=await body(req,2000);
    check(input.mode==='insert' || input.mode==='update','Chế độ nhập không hợp lệ.');
    const key=clean(input.id,40);
    check(/^[\da-f-]{36}$/.test(key),'Mã phiên nhập không hợp lệ.');
    check(typeof input.count==='number' && Number.isInteger(input.count) && input.count>=1 && input.count<=5000,'Số dòng nhập không hợp lệ.');
    await db.batch([
      db.prepare('INSERT INTO imports VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING')
        .bind(key,user.id,Date.now(),input.mode,clean(input.label),input.count),
    ]);
    return json({id:key},201);
  }
  const job=await db.prepare('SELECT * FROM imports WHERE id=? AND actor=?').bind(id,user.id).first<{mode:string;expected_count:number}>();
  check(job,'Không tìm thấy phiên nhập.',404);
  if (req.method==='GET') {
    const rows=await db.prepare(`SELECT r.line,r.order_id,
      CASE WHEN peers.amount>1 AND r.state='ready' THEN 'error' ELSE r.state END AS state,
      CASE WHEN peers.amount>1 AND r.state='ready' THEN 'Khóa dữ liệu lặp trong tệp.' ELSE r.message END AS message,
      r.diff,json_extract(r.data,'$.code') code,json_extract(r.data,'$.title') title
      FROM import_rows r JOIN (SELECT order_id,COUNT(*) amount FROM import_rows WHERE import_id=? GROUP BY order_id) peers
      ON peers.order_id=r.order_id WHERE r.import_id=? ORDER BY r.line`).bind(id,id).all();
    return json({mode:job.mode,expected:job.expected_count,rows:rows.results});
  }
  if (parts[2]==='stage' && req.method==='POST') {
    const {rows}=await body<{rows:{line:number;id:string;data:Record<string,unknown>;error?:string;warning?:string}[]}>(req);
    check(Array.isArray(rows) && rows.length && rows.length<=16,'Mỗi lô xem trước chứa tối đa 16 dòng.');
    const lines=new Set<number>();
    const keys=rows.map(row=>{
      check(row && Number.isInteger(row.line) && row.line>=1 && row.line<=5001 && !lines.has(row.line),'Số dòng nhập không hợp lệ.');
      lines.add(row.line);
      const key=clean(row.id,500);
      return key || 'error:'+row.line;
    });
    const [matches,owners]=await db.batch([
      db.prepare('SELECT * FROM orders WHERE id IN ('+placeholders(keys.length)+')').bind(...keys),
      db.prepare("SELECT id FROM users WHERE role='member' AND active=1"),
    ]);
    const records=new Map((matches.results as Order[]).map(row=>[row.id,row]));
    const available=new Set(owners.results.map(row=>(row as {id:string}).id));
    const statements=rows.map((row,index)=>{
      const key=keys[index], old=records.get(key);
      let data: OrderData | Record<string,unknown> = {}, diff='',state='ready',message='';
      try {
        check(!row.error,clean(row.error,700));
        message=clean(row.warning,700);
        check(/^[MX]:/.test(key),'Thiếu khóa đơn hàng.');
        data=validateOrder(row.data,old);
        check(!data.owner || data.owner===old?.owner || available.has(String(data.owner)),'Mã phụ trách chưa được cấp hoặc đã khóa.');
        if (old && job.mode==='insert') {state='skipped';message='Dòng đã có trong hệ thống.';}
        else if (old) {
          const changes=fields.filter(field=>data[field]!==old[field]);
          diff=changes.map(field=>field+': '+String(old[field] ?? '—').slice(0,120)+' → '+String(data[field] ?? '—').slice(0,120)).join('\n');
          if (!changes.length) {state='skipped';message='Không có thay đổi.';}
        }
      } catch(error) {state='error';message=error instanceof Error?error.message:'Không đọc được dòng.';}
      return db.prepare(`INSERT INTO import_rows(import_id,line,order_id,data,expected,diff,state,message)
        VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(import_id,line) DO NOTHING`).bind(id,row.line,key,JSON.stringify(data),old?.version??null,diff,state,message);
    });
    await db.batch(statements);
    return json({ok:true});
  }
  if (parts[2]==='apply' && req.method==='POST') {
    const input=await body(req,2000);
    check(input.confirm===true,'Cần xác nhận trước khi ghi dữ liệu.');
    const staged=await db.prepare('SELECT COUNT(*) AS amount FROM import_rows WHERE import_id=?').bind(id).first<number>('amount');
    check(staged===job.expected_count,'Phiên chưa nhận đủ dữ liệu. Hoàn tất xem trước hoặc bắt đầu phiên nhập mới.',409);
    const result=await db.prepare(`SELECT r.* FROM import_rows r WHERE r.import_id=? AND r.state='ready'
      AND NOT EXISTS(SELECT 1 FROM import_rows other WHERE other.import_id=r.import_id AND other.order_id=r.order_id AND other.line<>r.line)
      ORDER BY r.line LIMIT 12`).bind(id).all<ImportRow>();
    if (!result.results.length) return json({done:true,processed:0});
    const ms=Date.now(), statements=[];
    for (const row of result.results) {
      const marker=id+':'+row.line, data=JSON.parse(row.data) as OrderData;
      statements.push(row.expected === null
        ? insertOrder(db,row.order_id,data,user.id,ms,'imported',marker)
        : updateOrder(db,row.order_id,data,user.id,ms,row.expected,'import_updated',null,marker));
      statements.push(db.prepare(`UPDATE import_rows SET state=CASE WHEN EXISTS(SELECT 1 FROM orders WHERE id=? AND marker=?)
        THEN 'applied' ELSE 'conflict' END, message=CASE WHEN EXISTS(SELECT 1 FROM orders WHERE id=? AND marker=?)
        THEN message ELSE 'Dữ liệu đã thay đổi hoặc người phụ trách đã bị khóa. Tạo phiên nhập mới để xem lại.' END
        WHERE import_id=? AND line=? AND state='ready'`).bind(row.order_id,marker,row.order_id,marker,id,row.line));
    }
    statements.push(audit(db,user.id,'import_batch',id+' • '+result.results.length,ms));
    await db.batch(statements);
    return json({done:false,processed:result.results.length});
  }
}
