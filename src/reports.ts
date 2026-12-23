import {audit,body,check,clean,date,DAY,json,statuses,today,VN,weekOf,type Env,type Session} from './core';
import {workbook} from './xlsx';

const metrics = [
  ['new','Mới ghi nhận'],['changed','Có cập nhật'],['done','Hoàn thành trong tuần'],
  ['open','Tồn cuối kỳ'],['late','Quá hạn'],['issues','Có vướng mắc'],
] as const;
const base=`
WITH bounds AS (SELECT ? start_at, ? cutoff, ? as_of),
 latest AS (
   SELECT h.order_id,MAX(h.version) AS version
   FROM history h,bounds b WHERE h.at<b.cutoff GROUP BY h.order_id
 ), current_rows AS (
   SELECT h.order_id,json_remove(h.snapshot,'$.details') snapshot,h.version,
     json_extract(h.snapshot,'$.owner') owner,json_extract(h.snapshot,'$.status') status,
     json_extract(h.snapshot,'$.due') due,json_extract(h.snapshot,'$.created') created,
     json_extract(h.snapshot,'$.blockers') blockers
   FROM latest l JOIN history h ON h.order_id=l.order_id AND h.version=l.version
 ), flags AS (
   SELECT r.order_id,r.snapshot,
     json_object(
       'new',CAST(r.created>=b.start_at AS INTEGER),
       'changed',CAST(EXISTS(SELECT 1 FROM history h WHERE h.order_id=r.order_id AND h.version>1 AND h.at>=b.start_at AND h.at<b.cutoff) AS INTEGER),
       'done',CAST(r.status='done' AND EXISTS(
         SELECT 1 FROM history h LEFT JOIN history before ON before.order_id=h.order_id AND before.version=h.version-1
         WHERE h.order_id=r.order_id AND h.at>=b.start_at AND h.at<b.cutoff
           AND json_extract(h.snapshot,'$.status')='done' AND COALESCE(json_extract(before.snapshot,'$.status'),'')<>'done'
           AND h.event<>'imported') AS INTEGER),
       'open',CAST(r.status NOT IN ('done','cancelled') AS INTEGER),
       'late',CAST(r.status NOT IN ('done','cancelled') AND r.due IS NOT NULL AND r.due<b.as_of AS INTEGER),
       'issues',CAST(COALESCE(r.blockers,'')<>'' AS INTEGER)
     ) flags
   FROM current_rows r,bounds b
 )
`;
type Saved={week:string;version:number;at:number;actor:string;reason:string;since:number|null};
type Wire={snapshot:string;flags:string;owner_name?:string|null};
export async function reports(env: Env,req: Request,url: URL,parts: string[],user: Session) {
  const requested=date(url.searchParams.get('week')||weekOf());
  check(requested && new Date(requested+'T00:00:00Z').getUTCDay()===1,'Chọn ngày thứ Hai để xác định tuần báo cáo.');
  check(requested<=weekOf(),'Tuần báo cáo nằm trong tương lai.');
  const start=Date.parse(requested+'T00:00:00Z')-VN, end=start+7*DAY, now=Date.now();
  const closed=now>=end, cutoff=Math.min(end,now+1), asOf=closed ? today(end-1) : today(now);
  const db=env.DB;
  const since=await db.prepare('SELECT MIN(at) FROM history').first<number>('MIN(at)');
  const versions=(await db.prepare('SELECT * FROM report_versions WHERE week=? ORDER BY version DESC LIMIT 50').bind(requested).all<Saved>()).results;
  if (parts[1]==='close' && req.method==='POST') {
    check(closed,'Chỉ chốt sau khi tuần báo cáo kết thúc.',409);
    check(since!=null && since<end,'Chưa có dữ liệu lịch sử trước khi kỳ báo cáo kết thúc.',409);
    const input=await body(req,22000), reason=clean(input.reason,500);
    const current=versions[0]?.version ?? 0;
    check(input.expected===current,'Đã có phiên bản chốt mới. Vui lòng tải lại.',409);
    check(!current || reason,'Cần nhập lý do khi tạo phiên bản mới.');
    const version=current+1;
    const copy = current
      ? db.prepare(`INSERT INTO report_rows(week,version,order_id,snapshot,flags)
          SELECT week,?,order_id,snapshot,flags FROM report_rows WHERE week=? AND version=?`).bind(version,requested,current)
      : db.prepare(base+`INSERT INTO report_rows(week,version,order_id,snapshot,flags)
          SELECT ?,?,f.order_id,json_set(f.snapshot,'$.owner_label',COALESCE(u.name,'Chưa phân công')),f.flags
          FROM flags f LEFT JOIN users u ON json_extract(f.snapshot,'$.owner')=u.id`).bind(start,cutoff,asOf,requested,version);
    const changes=[
      db.prepare('INSERT INTO report_versions VALUES(?,?,?,?,?,?)').bind(requested,version,now,user.id,reason,since),
      copy,
    ];
    let adjustedId='';
    if (input.correction!=null) {
      check(current && typeof input.correction==='object' && !Array.isArray(input.correction),'Chỉ điều chỉnh trên bản đã chốt.');
      const correction=input.correction as Record<string,unknown>;
      adjustedId=clean(correction.id,500);
      const wire=await db.prepare('SELECT snapshot,flags FROM report_rows WHERE week=? AND version=? AND order_id=?')
        .bind(requested,current,adjustedId).first<Wire>();
      check(wire,'Dòng điều chỉnh không có trong phiên bản mới nhất.',404);
      const snapshot=JSON.parse(wire.snapshot), flags=JSON.parse(wire.flags);
      const owner=clean(correction.owner,24) || null, status=clean(correction.status,20);
      const progress=correction.progress==='' || correction.progress==null ? null : Number(correction.progress);
      check(Object.hasOwn(statuses,status),'Trạng thái điều chỉnh không hợp lệ.');
      check(progress==null || (Number.isInteger(progress)&&progress>=0&&progress<=100),'Tiến độ phải từ 0 đến 100.');
      check(status!=='done'||progress===100,'Đơn hoàn thành phải có tiến độ 100%.');
      const ownerLabel=owner ? await db.prepare("SELECT name FROM users WHERE id=? AND role='member'").bind(owner).first<string>('name') : 'Chưa phân công';
      check(ownerLabel,'Mã phụ trách không hợp lệ.');
      const due=date(correction.due), blockers=clean(correction.blockers,4000);
      const open=status!=='done' && status!=='cancelled';
      Object.assign(snapshot,{owner,owner_label:ownerLabel,status,progress,due,blockers});
      Object.assign(flags,{
        open:Number(open),late:Number(open && !!due && due<asOf),issues:Number(!!blockers),
        done:Number(status==='done' && correction.completed===true),
      });
      changes.push(db.prepare('UPDATE report_rows SET snapshot=?,flags=? WHERE week=? AND version=? AND order_id=?')
        .bind(JSON.stringify(snapshot),JSON.stringify(flags),requested,version,adjustedId));
    }
    changes.push(audit(db,user.id,'report_closed',requested+' / '+version+(adjustedId?' / '+adjustedId:''),now));
    try {
      await db.batch(changes);
    } catch(error) {
      if (String(error).includes('UNIQUE')) check(false,'Đã có phiên bản chốt mới. Vui lòng tải lại.',409);
      throw error;
    }
    return json({ok:true,version},201);
  }
  if (req.method!=='GET') return;
  const variant=url.searchParams.get('version');
  const saved=variant==='draft' ? undefined : variant ? versions.find(item=>String(item.version)===variant) : versions[0];
  if (variant && variant!=='draft') check(saved,'Phiên bản không tồn tại.',404);
  if (parts[1]==='export') check(saved,'Hãy chọn bản đã chốt để xuất Excel.',409);
  const result=saved
    ? await db.prepare('SELECT snapshot,flags FROM report_rows WHERE week=? AND version=? ORDER BY order_id')
      .bind(requested,saved.version).all<Wire>()
    : await db.prepare(base+`SELECT f.snapshot,f.flags,u.name owner_name FROM flags f LEFT JOIN users u
      ON json_extract(f.snapshot,'$.owner')=u.id ORDER BY f.order_id`).bind(start,cutoff,asOf).all<Wire>();
  const rows=result.results.map(row=>{
    const record=JSON.parse(row.snapshot);
    const label=record.owner_label ?? row.owner_name ?? 'Chưa phân công';
    return {...record,owner_label:label,flags:JSON.parse(row.flags)} as Record<string,any>;
  });
  const groups=new Map<string,{id:string;name:string;total:number;[key:string]:string|number}>();
  const total:Record<string,number>={total:rows.length};
  for (const [key] of metrics) total[key]=0;
  for (const row of rows) {
    const owner=row.owner ?? '';
    if (!groups.has(owner)) groups.set(owner,{id:owner,name:row.owner_label,total:0,...Object.fromEntries(metrics.map(([key])=>[key,0]))});
    const group=groups.get(owner)!;
    group.total++;
    for (const [key] of metrics) {const value=Number(row.flags[key]); group[key]=Number(group[key])+value;total[key]+=value;}
  }
  const summary=[...groups.values()].sort((a,b)=>a.name.localeCompare(b.name,'vi'));
  if (parts[1]==='export' && saved) {
    const notes='Các chỉ số có thể chồng nhau. Mỗi phần/dòng theo dõi được tính một lần trong mỗi chỉ số.';
    await audit(db,user.id,'report_exported',requested+' / '+saved.version).run();
    return workbook([
      {name:'Tổng hợp',rows:[
        ['Người phụ trách','Tổng phần/dòng',...metrics.map(([,label])=>label)],
        ...summary.map(row=>[row.name,row.total,...metrics.map(([key])=>row[key])]),
        ['Tổng cộng',total.total,...metrics.map(([key])=>total[key])],[],
        ['Tuần từ',requested],['Hết ngày',today(end-DAY)],['Phiên bản',saved.version],['Chốt lúc (UTC)',new Date(saved.at).toISOString()],
        ['Người chốt',saved.actor],['Lý do',saved.reason],['Có lịch sử từ (UTC)',saved.since==null?'':new Date(saved.since).toISOString()],['Ghi chú',notes],
      ]},
      {name:'Chi tiết',rows:[
        ['Số đơn hàng','Tên đơn hàng','Phần','Người phụ trách','Trạng thái','Tiến độ (%)','Giai đoạn','Hạn','Vướng mắc','Cập nhật','Khóa dòng',...metrics.map(([,label])=>label)],
        ...rows.map(row=>[row.code,row.title,row.part,row.owner_label,statuses[row.status],row.progress,row.stage,row.due,row.blockers,row.note,row.id,...metrics.map(([key])=>row.flags[key])]),
      ]},
    ],`bao-cao-tuan-${requested}-v${saved.version}.xlsx`);
  }
  return json({week:requested,weekEnd:today(end-DAY),closed,since:saved?.since??since,versions,selected:saved?.version??null,summary,total,
    rows:rows.map(row=>({id:row.id,code:row.code,title:row.title,part:row.part,owner_label:row.owner_label,owner:row.owner,status:row.status,progress:row.progress,due:row.due,blockers:row.blockers,flags:row.flags}))});
}
