import {check,json,Problem,type Env} from './core';
import {account,publicAuth,session,touch,users} from './auth';
import {access,dashboard,orders} from './orders';
import {imports} from './imports';
import {reports} from './reports';

function secure(response: Response) {
  const headers=new Headers(response.headers);
  headers.set('Content-Security-Policy',"default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  headers.set('X-Content-Type-Options','nosniff');
  headers.set('Referrer-Policy','no-referrer');
  headers.set('Permissions-Policy','camera=(), microphone=(), geolocation=()');
  return new Response(response.body,{status:response.status,headers});
}
async function handle(req: Request, env:Env,ctx:ExecutionContext) {
  const url=new URL(req.url), {pathname}=url;
  if (!pathname.startsWith('/api/')) {
    if (pathname==='/setup-admin') return env.ASSETS.fetch(new Request(new URL('/',url),req));
    return env.ASSETS.fetch(req);
  }
  if (!['GET','HEAD'].includes(req.method)) {
    check(req.headers.get('Origin')===url.origin && req.headers.get('Sec-Fetch-Site')!=='cross-site','Yêu cầu phải đến từ trang quản lý.',403);
  }
  const path=pathname.slice(4);
  const unlocked=await publicAuth(env,req,path);
  if (unlocked) return unlocked;
  const user=await session(env,req);
  check(user,'Phiên đã hết hạn. Vui lòng đăng nhập.',401);
  const auth=await account(env,req,path,user);
  if (auth) return auth;
  check(!user.must_change,'Cần đổi mật khẩu khởi tạo trước khi tiếp tục.',403);
  ctx.waitUntil(touch(env,user).catch(error=>console.error('Activity update failed',String(error))));
  const parts=path.slice(1).split('/').map(decodeURIComponent);
  let result:Response|undefined;
  if (parts[0]==='heartbeat' && req.method==='POST') result=json({ok:true});
  if (parts[0]==='dashboard' && req.method==='GET') result=await dashboard(env,user);
  if (parts[0]==='orders') result=await orders(env,req,url,parts,user);
  if (['users','access','imports','reports'].includes(parts[0])) {
    check(user.role==='admin','Chức năng dành cho Admin.',403);
    if (parts[0]==='users') result=await users(env,req,parts,user);
    if (parts[0]==='access' && req.method==='GET') result=await access(env);
    if (parts[0]==='imports') result=await imports(env,req,parts,user);
    if (parts[0]==='reports') result=await reports(env,req,url,parts,user);
  }
  return result ?? json({error:'Không tìm thấy chức năng.'},404);
}
export default {
  async fetch(req:Request,env:Env,ctx:ExecutionContext) {
    try { return secure(await handle(req,env,ctx)); }
    catch(error) {
      if (error instanceof Problem) return secure(json({error:error.message},error.status));
      if (error instanceof URIError) return secure(json({error:'Đường dẫn không hợp lệ.'},400));
      console.error('Unexpected API error',error instanceof Error ? error.stack : String(error));
      return secure(json({error:'Hệ thống gặp lỗi. Vui lòng thử lại.'},500));
    }
  },
};
