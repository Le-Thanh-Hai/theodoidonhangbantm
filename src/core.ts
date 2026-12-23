export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  SETUP_TOKEN?: string;
}
export interface User {
  id: string;
  name: string;
  email: string;
  role: 'admin' | 'member';
  active: number;
  must_change: number;
}
export interface Session extends User { token: string; seen: number }

export const DAY = 86400000;
export const VN = 7 * 3600000;
export const fields = [
  'code','title','due','owner','status','progress','blockers','note','stage','source_person','unit',
  'kind','plan_year','part','plan_code','request_code','contract','supplier','details',
] as const;
export type OrderData = Record<(typeof fields)[number], string | number | null>;
export type Order = OrderData & { id: string; created: number; updated: number; actor: string; version: number };

export const statuses: Record<string,string> = {
  new: 'Chưa triển khai', active: 'Đang triển khai', blocked: 'Chờ xử lý',
  done: 'Hoàn thành', cancelled: 'Đã hủy',
};
export const today = (at = Date.now()) => new Date(at + VN).toISOString().slice(0,10);
export const placeholders = (count: number) => Array(count).fill('?').join(',');
export function weekOf(at = Date.now()) {
  const local = new Date(at + VN);
  local.setUTCDate(local.getUTCDate() - ((local.getUTCDay()+6)%7));
  return local.toISOString().slice(0,10);
}
export class Problem extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export function check(condition: unknown, message: string, status = 400): asserts condition {
  if (!condition) throw new Problem(status,message);
}
export function clean(value: unknown, max = 240) {
  check(value == null || typeof value === 'string' || typeof value === 'number', 'Kiểu dữ liệu không hợp lệ.');
  const result = String(value ?? '').trim();
  check(result.length <= max, 'Có trường vượt độ dài cho phép (' + max + ').');
  return result;
}
export function date(value: unknown) {
  const raw = clean(value,35);
  if (!raw) return null;
  const parts = raw.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2}|\d{4})$/);
  const iso = parts ? [parts[3].length===2 ? '20'+parts[3] : parts[3],parts[2].padStart(2,'0'),parts[1].padStart(2,'0')].join('-') : raw;
  const ms = Date.parse(iso+'T00:00:00Z');
  check(/^\d{4}-\d\d-\d\d$/.test(iso) && Number.isFinite(ms) && new Date(ms).toISOString().startsWith(iso), 'Ngày không hợp lệ: '+raw);
  return iso;
}
export function validateOrder(input: Record<string,unknown>, existing?: Order, admin = true): OrderData {
  const merged = {...existing,...input};
  const edit: readonly string[] = admin ? fields : ['status','progress','blockers','note'];
  if (!admin) check(Object.keys(input).every(key => key==='version' || edit.includes(key)), 'Bạn chỉ được sửa tiến độ và nội dung cập nhật.', 403);
  const status = clean(merged.status || 'new');
  check(Object.hasOwn(statuses,status),'Trạng thái không hợp lệ.');
  let progress = merged.progress == null || merged.progress === '' ? null : Number(merged.progress);
  check(progress === null || (Number.isInteger(progress) && progress >= 0 && progress <= 100), 'Tiến độ phải là số nguyên từ 0 đến 100.');
  if (status==='done') check(progress===100,'Đơn hoàn thành phải có tiến độ 100%.');
  const data = {
    code: clean(merged.code,160), title: clean(merged.title,1500), due: date(merged.due),
    owner: clean(merged.owner,40) || null, status, progress, blockers: clean(merged.blockers,4000),
    note: clean(merged.note,6000), stage: clean(merged.stage), source_person: clean(merged.source_person),
    unit: clean(merged.unit), kind: clean(merged.kind), plan_year: clean(merged.plan_year,10),
    part: clean(merged.part,120), plan_code: clean(merged.plan_code,200),
    request_code: clean(merged.request_code,200), contract: clean(merged.contract,400),
    supplier: clean(merged.supplier,1200), details: clean(merged.details || '{}',24000),
  };
  check(data.code && data.title,'Cần có số đơn hàng và tên đơn hàng.');
  try { const parsed = JSON.parse(data.details); check(parsed && !Array.isArray(parsed) && typeof parsed==='object','Chi tiết nguồn không hợp lệ.'); }
  catch { throw new Problem(400,'Chi tiết nguồn không hợp lệ.'); }
  return data;
}
export function json(body: unknown, status=200, extra?: HeadersInit) {
  const headers = new Headers(extra);
  headers.set('Content-Type','application/json; charset=utf-8');
  headers.set('Cache-Control','no-store');
  return new Response(JSON.stringify(body),{status,headers});
}
export async function body<T = Record<string,unknown>>(req: Request, limit = 490000): Promise<T> {
  check(req.headers.get('content-type')?.startsWith('application/json'),'Dữ liệu phải ở định dạng JSON.',415);
  const stream = req.body?.getReader();
  check(stream,'Thiếu dữ liệu.');
  const decoder = new TextDecoder();
  let value = '', size = 0;
  for (;;) {
    const {done,value: chunk} = await stream.read();
    if (done) break;
    size += chunk.byteLength;
    if (size > limit) { await stream.cancel(); throw new Problem(413,'Dữ liệu gửi lên quá lớn.'); }
    value += decoder.decode(chunk,{stream:true});
  }
  try {
    const result = JSON.parse(value+decoder.decode());
    check(result && typeof result==='object' && !Array.isArray(result),'Dữ liệu không hợp lệ.');
    return result;
  } catch { throw new Problem(400,'Dữ liệu JSON không hợp lệ.'); }
}
export function audit(db: D1Database, user: string, action: string, detail = '', at=Date.now()) {
  return db.prepare('INSERT INTO access_log(user_id,action,at,detail) VALUES(?,?,?,?)').bind(user,action,at,detail);
}
