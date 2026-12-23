import {showImports} from './import-page.js';

const app=document.querySelector('#app'), dialog=document.querySelector('#modal'), dialogBody=document.querySelector('#dialog-body');
const state={user:null,nav:0,filters:{},directory:[],reportWeek:'',reportVersion:''};
const labels={new:'Chưa triển khai',active:'Đang triển khai',blocked:'Chờ xử lý',done:'Hoàn thành',cancelled:'Đã hủy'};
const metrics={new:'Mới ghi nhận',changed:'Có cập nhật',done:'Hoàn thành trong tuần',open:'Tồn cuối kỳ',late:'Quá hạn',issues:'Có vướng mắc'};
const nav=[
  ['dashboard','Tổng quan','◫'],['orders','Quản lý đơn hàng','▤'],['imports','Nhập Excel','⇧'],
  ['reports','Báo cáo tuần','▥'],['accounts','Tài khoản','♙'],['access','Truy cập','◉'],
];
const nums=new Intl.NumberFormat('vi-VN');
const dayFormat=new Intl.DateTimeFormat('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',dateStyle:'short',timeStyle:'short'});
const longDate=new Intl.DateTimeFormat('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',weekday:'long',day:'2-digit',month:'2-digit',year:'numeric'});
const e=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const format=value=>value?dayFormat.format(value):'—';
const d=value=>value?e(String(value).split('-').reverse().join('/')):'—';
const status=value=>'<span class="tag '+e(value)+'">'+e(labels[value]??value)+'</span>';
const count=value=>nums.format(value??0);
const empty=value=>'<p class="empty">'+e(value)+'</p>';
const option=(id,label,current)=>'<option value="'+e(id)+'"'+(id===current?' selected':'')+'>'+e(label)+'</option>';
const textInput=(name,label,value='',attrs='')=>'<label>'+e(label)+'<input name="'+e(name)+'" value="'+e(value)+'" '+attrs+'></label>';
const stageLabels=['0. Chưa có YC','1. Chưa LCNCC','2. KH LCNCC','3. Chấm thầu, LCNCC','4. Đã LCNCC','5. Thực hiện HĐ',
  '6. Thanh/Quyết toán và thanh lý HĐ','7. Huỷ thực hiện','8. Nhà máy thực hiện','9. Đánh giá NCC','10. ĐV khác triển khai','11. Đổi số đơn hàng thực hiện','12. Chuyển sang năm sau'];
const role=()=>state.user?.role==='admin';
const name=id=>state.directory.find(user=>user.id===id)?.name??id??'Chưa phân công';
function section(title,description,actions='') {
  return '<header class="heading"><div><h1>'+e(title)+'</h1><p class="sub">'+e(description)+'</p></div><div class="actions">'+actions+'</div></header>';
}
function panel(title,body,action='') {
  return '<section class="panel"><div class="panel-head"><h2>'+e(title)+'</h2>'+action+'</div>'+body+'</section>';
}
function table(headers,rows) {
  return '<div class="table-wrap"><table><thead><tr>'+headers.map(h=>'<th scope="col">'+e(h)+'</th>').join('')+
    '</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(cell=>Array.isArray(cell)?'<td class="'+cell[0]+'">'+cell[1]+'</td>':'<td>'+cell+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
}
let toastTimer;
function toast(message) {
  const element=document.querySelector('#toast');element.textContent=message;element.hidden=false;
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>element.hidden=true,4600);
}
async function api(path,method='GET',data) {
  const response=await fetch('/api'+path,{method,headers:data===undefined?{}:{'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data)});
  const result=await response.json();
  if (!response.ok) {
    if (response.status===401 && path!=='/login' && path!=='/me') {
      state.user=null;if(dialog.open) dialog.close();authView();toast('Phiên đã hết hạn. Vui lòng đăng nhập lại.');
    }
    throw new Error(result.error||'Có lỗi khi xử lý yêu cầu.');
  }
  return result;
}
function submit(form,action) {
  form.addEventListener('submit',async event=>{
    event.preventDefault();const buttons=[...form.querySelectorAll('button[type=submit]')];
    if (buttons.some(button=>button.disabled)) return;
    const output=form.querySelector('.error');
    if (output) output.textContent='';
    buttons.forEach(button=>button.disabled=true);
    try {await action(Object.fromEntries(new FormData(form)),event);}
    catch(error) {if (output) output.textContent=error.message;else toast(error.message);}
    finally {buttons.forEach(button=>button.disabled=false);}
  });
}
function modal(title,content) {
  dialogBody.innerHTML='<div class="dialog-head"><h2 id="dialog-title">'+e(title)+'</h2><button type="button" class="button" id="close-dialog" aria-label="Đóng">×</button></div><div class="dialog-inner">'+content+'</div>';
  dialogBody.querySelector('#close-dialog').onclick=()=>dialog.close();
  if (!dialog.open) dialog.showModal();
}
function authView(mode=location.pathname==='/setup-admin'?'setup':'login') {
  if (state.user?.must_change) mode='password';
  const definitions={
    login:['Đăng nhập','Sử dụng email và mật khẩu được cấp.',textInput('email','Email','','type="email" autocomplete="username" required')+textInput('password','Mật khẩu','','type="password" autocomplete="current-password" required'),'Đăng nhập'],
    setup:['Khởi tạo quản trị viên','Thiết lập tài khoản Admin đầu tiên.',textInput('token','Khóa khởi tạo','','type="password" autocomplete="off" required')+textInput('name','Tên hiển thị','Quản trị viên','required')+textInput('email','Email quản trị','','type="email" autocomplete="username" required')+textInput('password','Mật khẩu mới','','type="password" autocomplete="new-password" minlength="14" required'),'Tạo quản trị viên'],
    password:['Đổi mật khẩu','Thiết lập mật khẩu riêng trước khi sử dụng hệ thống.',textInput('current','Mật khẩu hiện tại','','type="password" autocomplete="current-password" required')+textInput('password','Mật khẩu mới (ít nhất 14 ký tự)','','type="password" autocomplete="new-password" minlength="14" required')+textInput('confirm','Nhập lại mật khẩu mới','','type="password" autocomplete="new-password" minlength="14" required'),'Đổi mật khẩu'],
  };
  const [heading,sub,fields,button]=definitions[mode];
  app.innerHTML='<main class="auth-wrap"><div class="auth-brand"><div class="logo" aria-hidden="true">ĐH</div><h1>Điều phối đơn hàng</h1><p>Theo dõi mua sắm hàng hóa, thuê dịch vụ và tổng hợp tình hình triển khai hằng tuần.</p></div>'+
    '<section class="auth-card"><h2>'+heading+'</h2><p class="sub">'+sub+'</p><form id="auth-form" class="form">'+fields+'<p class="error" role="alert"></p>'+
    '<button type="submit" class="button primary">'+button+'</button></form><p class="sub small" id="auth-link">'+(mode==='setup'?'<a href="/">Về đăng nhập</a>':'')+'</p></section></main>';
  const form=app.querySelector('form');
  submit(form,async data=>{
    if (mode==='setup') {await api('/setup','POST',data);history.replaceState({},'','/');authView('login');toast('Đã tạo Admin. Anh có thể đăng nhập.');return;}
    if (mode==='password') {
      if (data.password!==data.confirm) throw new Error('Hai mật khẩu mới chưa trùng khớp.');
      await api('/password','POST',data);state.user=null;authView('login');toast('Đã đổi mật khẩu. Vui lòng đăng nhập lại.');return;
    }
    state.user=await api('/login','POST',data);history.replaceState({},'','/');await render();
  });
  if(mode==='login') api('/setup').then(data=>{
    const link=app.querySelector('#auth-link');
    if (link&&data.available) link.innerHTML='<a href="/setup-admin">Khởi tạo Admin</a>';
  }).catch(()=>{});
  if(mode==='password') {
    app.querySelector('#auth-link').innerHTML='<button type="button" class="link">Đăng xuất</button>';
    app.querySelector('#auth-link button').onclick=logout;
  }
}
async function logout() {
  await api('/logout','POST',{});state.user=null;state.filters={};state.directory=[];state.reportWeek='';state.reportVersion='';
  history.replaceState({},'','/');if(dialog.open) dialog.close();authView('login');
}
function shell(current) {
  const items=role()?nav:nav.slice(0,2);
  const title=items.find(item=>item[0]===current)?.[1]??'Tổng quan';
  app.innerHTML='<div class="layout"><aside class="side"><div class="brand"><span class="logo" aria-hidden="true">ĐH</span><div>Điều phối đơn hàng<small>Mua sắm · Dịch vụ</small></div></div>'+
    '<nav class="nav" aria-label="Điều hướng">'+items.map(([id,label,icon])=>'<a href="#'+id+'"'+(id===current?' class="current" aria-current="page"':'')+'><span class="symbol" aria-hidden="true">'+icon+'</span>'+e(!role()&&id==='orders'?'Đơn hàng của tôi':label)+'</a>').join('')+'</nav>'+
    '<footer><div class="profile"><span class="avatar" aria-hidden="true">'+e(state.user.name.split(' ').at(-1)?.slice(0,2).toUpperCase())+'</span><span>'+e(state.user.name)+'<small>'+(role()?'Quản trị viên':'Nhân viên')+'</small></span></div>'+
    '<button id="change-button" type="button">Đổi mật khẩu</button><button id="logout" type="button">Đăng xuất</button></footer></aside>'+
    '<div class="workspace"><div class="top"><button type="button" id="menu" class="button menu" aria-expanded="false">☰ Danh mục</button><span>Vận hành <strong> / '+e(title)+'</strong></span><span class="date">'+e(longDate.format(new Date()))+'</span></div><main class="content" id="page">'+empty('Đang tải…')+'</main></div></div>';
  app.querySelector('#logout').onclick=()=>logout().catch(error=>toast(error.message));
  app.querySelector('#change-button').onclick=()=>authView('password');
  app.querySelector('#menu').onclick=event=>event.currentTarget.setAttribute('aria-expanded',String(app.querySelector('.side').classList.toggle('open')));
  app.querySelectorAll('.nav a').forEach(a=>a.addEventListener('click',()=>app.querySelector('.side').classList.remove('open')));
  return app.querySelector('#page');
}
function tile(icon,label,value,warm=false) {
  return '<div class="tile'+(warm?' warm':'')+'"><span class="mark" aria-hidden="true">'+icon+'</span><strong>'+count(value)+'</strong><small>'+e(label)+'</small></div>';
}
function codeLink(row) {
  return '<button type="button" class="link mono" data-order="'+e(row.id)+'">'+e(row.code)+'</button>';
}
function orderButtons(page) {
  page.querySelectorAll('[data-order]').forEach(button=>button.onclick=()=>orderModal(button.dataset.order).catch(err=>toast(err.message)));
}
async function dashboard(page) {
  const [data,access]=await Promise.all([api('/dashboard'),role()?api('/access'):Promise.resolve(null)]);
  const all=Object.fromEntries(data.states.map(row=>[row.status,Number(row.count)]));
  const total=Object.values(all).reduce((a,b)=>a+b,0);
  const bars=Object.entries(labels).map(([key,label])=>'<div><div class="bar-label"><span>'+e(label)+'</span><b>'+count(all[key])+'</b></div><progress class="bar" aria-label="'+e(label)+'" max="'+Math.max(1,total)+'" value="'+(all[key]??0)+'"></progress></div>').join('');
  const ownerList=data.owners.map(row=>'<div class="rowline"><span>'+e(row.name??'Chưa phân công')+'</span><strong>'+count(row.count)+'</strong></div>').join('');
  const online=access?.people.filter(user=>user.online).length??0;
  page.innerHTML=section('Tổng quan','Tình hình triển khai đơn hàng, tiến độ và các mốc đến hạn.',
    '<a class="button" href="#orders">Xem đơn hàng</a>'+(role()?'<a class="button primary" href="#imports">↑ Nhập Excel</a>':''))+
    '<div class="tiles">'+tile('▤','Tổng phần / dòng theo dõi',total)+tile('✓','Hoàn thành',all.done)+tile('◷','Đến hạn trong 7 ngày',data.flags.soon)+tile('!','Đang quá hạn',data.flags.late,true)+'</div>'+
    '<div class="grid">'+panel('Theo trạng thái','<div class="panel-body bars">'+bars+'</div>')+
    (role()?panel('Theo người phụ trách','<div class="panel-body">'+(ownerList||empty('Chưa có đơn hàng.'))+'</div>'):
      panel('Cần xử lý','<div class="panel-body"><div class="rowline"><span>Đơn mở có vướng mắc</span><strong>'+count(data.flags.issues)+'</strong></div></div>'))+'</div>'+
    panel('Đơn cần theo dõi hạn giao',data.watch.length?table(['Số đơn','Tên đơn hàng','Hạn','Trạng thái'],data.watch.map(row=>[codeLink(row),['name',e(row.title)],['keep',d(row.due)],status(row.status)])):empty('Chưa có đơn mở đến hạn hoặc quá hạn.'),' <a class="link" href="#orders">Danh sách đơn</a>')+
    (role()?panel('Hoạt động tài khoản','<div class="panel-body"><div class="rowline"><span>Online ước tính trong 5 phút qua</span><span class="tag online">'+online+' người</span></div>'+
      '<div class="rowline"><span>Lần đăng nhập gần nhất</span><strong>'+e(format(access.logs.find(item=>item.action==='login')?.at))+'</strong></div></div>','<a class="link" href="#access">Xem truy cập</a>'):'');
  orderButtons(page);
}
async function orderList(page) {
  if(role()) state.directory=await api('/users');
  const f=state.filters;
  const params=new URLSearchParams(Object.entries(f).filter(([,value])=>value));
  const list=await api('/orders?'+params);
  const filters='<form id="order-filters" class="filters"><label class="search">Tìm đơn hàng<input name="q" value="'+e(f.q)+'" placeholder="Số đơn, nội dung, YCMS…"></label>'+
    '<label>Trạng thái<select name="status">'+option('','Tất cả',f.status)+Object.entries(labels).map(([key,value])=>option(key,value,f.status)).join('')+'</select></label>'+
    (role()?'<label>Người phụ trách<select name="owner">'+option('','Tất cả',f.owner)+option('unassigned','Chưa phân công',f.owner)+state.directory.filter(u=>u.role==='member').map(u=>option(u.id,u.name,f.owner)).join('')+'</select></label>':'')+
    '<label>Giai đoạn<select name="stage">'+option('','Tất cả',f.stage)+stageLabels.map(stage=>option(stage,stage,f.stage)).join('')+'</select></label>'+
    '<button type="submit" class="button primary">Lọc</button><label class="checkbox"><input type="checkbox" name="late" value="1" '+(f.late?'checked':'')+'>Chỉ đơn quá hạn</label></form>';
  const rows=list.rows.map(row=>[
    ['keep',codeLink(row)+(row.part?'<div class="muted small">Phần '+e(row.part)+'</div>':'')],
    ['name',e(row.title)+(row.stage?'<div class="muted small">'+e(row.stage)+'</div>':'')],...(role()?[e(name(row.owner))]:[]),
    status(row.status),['keep',row.progress==null?'—':e(row.progress)+'%'],['keep',d(row.due)],['keep',e(format(row.updated))],
  ]);
  page.innerHTML=section(role()?'Quản lý đơn hàng':'Đơn hàng của tôi',role()?'Tra cứu, phân công và cập nhật tiến độ theo từng phần đơn hàng.':'Cập nhật tiến độ và vướng mắc của các đơn được giao.',
    role()?'<button id="new-order" type="button" class="button primary">＋ Tạo đơn</button>':'')+
    '<div class="panel"><div class="panel-body">'+filters+'</div></div>'+
    panel('Danh sách đơn hàng',(rows.length?table(['Số đơn','Tên đơn hàng',...(role()?['Phụ trách']:[]),'Trạng thái','Tiến độ','Hạn','Cập nhật'],rows):empty('Không tìm thấy đơn hàng phù hợp.'))+
    '<div class="pagination"><span class="muted small">'+count(list.total)+' dòng · Trang '+list.page+' / '+Math.max(1,Math.ceil(list.total/list.size))+'</span><div class="actions">'+
    (list.page>1?'<button id="previous" class="button" type="button">← Trước</button>':'')+
    (list.page*list.size<list.total?'<button id="next" class="button" type="button">Sau →</button>':'')+'</div></div>');
  submit(page.querySelector('#order-filters'),async data=>{state.filters=data;await render();});
  const bind=(selector,fn)=>{const element=page.querySelector(selector);if(element)element.onclick=fn;};
  bind('#previous',()=>{f.page=list.page-1;render();});
  bind('#next',()=>{f.page=list.page+1;render();});
  bind('#new-order',()=>orderModal().catch(err=>toast(err.message)));
  orderButtons(page);
}
async function orderModal(id) {
  if(role()&&!state.directory.length) state.directory=await api('/users');
  const row=id?await api('/orders/'+encodeURIComponent(id)):{status:'new'};
  const path=id?'/orders/'+encodeURIComponent(id):'/orders';
  const source=JSON.parse(row.details||'{}');
  const adminFields=role()?
    textInput('code','Số đơn hàng',row.code,'required maxlength="160"')+
    textInput('part','Số phần',row.part)+
    '<label class="wide">Tên đơn hàng<input name="title" required maxlength="1500" value="'+e(row.title)+'"></label>'+
    textInput('due','Hạn giao / hạn cần hàng',row.due,'type="date"')+
    '<label>Người phụ trách<select name="owner">'+option('','Chưa phân công',row.owner||'')+state.directory.filter(u=>u.role==='member'&&(u.active||u.id===row.owner)).map(u=>option(u.id,u.name+(u.active?'':' (đã khóa)'),row.owner)).join('')+'</select></label>'+
    textInput('stage','Giai đoạn mua sắm',row.stage,'list="stages"')+'<datalist id="stages">'+stageLabels.map(stage=>option(stage,stage,null)).join('')+'</datalist>'+
    textInput('plan_year','Năm KHMS',row.plan_year):'';
  const note='<label class="wide">Cập nhật triển khai<textarea name="note" maxlength="6000">'+e(row.note)+'</textarea></label>';
  const details=Object.entries(source).length?'<details class="section-gap"><summary>Dữ liệu gốc từ Excel</summary><dl>'+
    Object.entries(source).map(([key,value])=>'<dt>'+e(key)+'</dt><dd>'+e(value)+'</dd>').join('')+'</dl></details>':'';
  modal(id?'Chi tiết đơn hàng':'Tạo đơn hàng','<form class="form"><div class="fields">'+
    (role()?'':'<div class="wide"><h3>'+e(row.title)+'</h3><p class="sub">'+e(row.code)+' · Hạn '+d(row.due)+'</p></div>')+adminFields+
    '<label>Trạng thái<select name="status">'+Object.entries(labels).map(([key,value])=>option(key,value,row.status)).join('')+'</select></label>'+
    textInput('progress','Tiến độ (%)',row.progress,'type="number" min="0" max="100" step="1"')+
    '<label class="wide">Vướng mắc<textarea name="blockers" maxlength="4000">'+e(row.blockers)+'</textarea></label>'+note+'</div>'+
    (row.source_person?'<p class="small muted">Người thực hiện trong Excel: '+e(row.source_person)+'</p>':'')+
    '<p class="error" role="alert"></p><div class="dialog-foot"><button type="submit" class="button primary">Lưu đơn hàng</button></div></form>'+
    details+(id?'<details class="section-gap" id="history"><summary>Lịch sử thay đổi</summary><div id="history-list"></div></details>':''));
  submit(dialogBody.querySelector('form'),async data=>{
    if(id) data.version=row.version;
    await api(path,id?'PATCH':'POST',data);
    dialog.close();toast('Đã lưu đơn hàng.');await render();
  });
  const history=dialogBody.querySelector('#history');
  if(history) history.addEventListener('toggle',async()=>{
    if(!history.open||history.dataset.loaded) return;
    try {
      const items=await api(path+'/history');
      history.dataset.loaded='1';
      history.querySelector('#history-list').innerHTML=items.length?table(['Phiên bản','Thời gian','Người sửa','Trạng thái','Cập nhật'],
        items.map(item=>[e(item.version),['keep',e(format(item.at))],e(name(item.actor)),status(item.status),['wrap',e(item.note)]])):empty('Chưa có lịch sử trong phạm vi truy cập.');
    } catch(error) {toast(error.message);}
  });
}
const templates=['Nguyễn Minh An','Trần Thu Bình','Lê Quốc Cường','Phạm Mỹ Duyên','Hoàng Đức Giang','Võ Thanh Hà','Đặng Quang Huy','Bùi Ngọc Linh','Đỗ Hoài Nam','Ngô Mai Phương'];
function passwordReceipt(entries) {
  modal('Mật khẩu khởi tạo','<div class="notice">Sao chép và gửi riêng cho từng nhân viên qua kênh nội bộ. Hệ thống chỉ hiển thị mật khẩu mới tại đây. Nhân viên cần đổi mật khẩu ở lần đăng nhập đầu.</div>'+
    table(['Mã','Email','Mật khẩu'],entries.map(row=>[e(row.id),e(row.email),['keep','<code>'+e(row.password)+'</code>']]))+
    '<div class="dialog-foot section-gap"><button type="button" id="copy-password" class="button primary">Sao chép thông tin</button></div>');
  dialogBody.querySelector('#copy-password').onclick=async()=>{
    try {await navigator.clipboard.writeText(entries.map(row=>[row.id,row.email,row.password].join('\t')).join('\n'));toast('Đã sao chép thông tin.');}
    catch {toast('Hãy chọn và sao chép trực tiếp từ bảng.');}
  };
}
async function accountModal(current,available) {
  const edit=!!current;
  const defaultId=available[0];
  modal(edit?'Cập nhật tài khoản':'Cấp tài khoản nhân viên','<form class="form">'+
    (edit?'<p class="mono">'+e(current.id)+'</p>':
      '<label>Mã nhân viên<select name="id">'+available.map(id=>option(id,id,defaultId)).join('')+'</select></label>')+
    textInput('name','Họ tên',current?.name??templates[Number(defaultId?.slice(2))-1],'required maxlength="240"')+
    textInput('email','Email',current?.email??(defaultId.toLowerCase()+'@example.com'),'type="email" required')+
    (edit?'<label class="checkbox"><input type="checkbox" name="active" '+(current.active?'checked':'')+'>Cho phép truy cập</label>':'')+
    '<p class="error" role="alert"></p><div class="dialog-foot"><button type="submit" class="button primary">'+(edit?'Lưu tài khoản':'Tạo tài khoản')+'</button></div></form>');
  const form=dialogBody.querySelector('form');
  if(!edit) form.elements.id.onchange=()=>{
    const id=form.elements.id.value;
    form.elements.name.value=templates[Number(id.slice(2))-1];
    form.elements.email.value=id.toLowerCase()+'@example.com';
  };
  submit(form,async data=>{
    if(edit) {
      data.active=data.active==='on';
      await api('/users/'+current.id,'PATCH',data);dialog.close();toast('Đã lưu tài khoản.');
    } else {
      const result=await api('/users','POST',data);passwordReceipt([{...result,email:data.email}]);
    }
    await render();
  });
}
async function accounts(page) {
  const users=await api('/users');
  state.directory=users;
  const available=templates.map((_,i)=>'NV'+String(i+1).padStart(2,'0')).filter(id=>!users.some(user=>user.id===id));
  const rows=users.map(user=>[
    ['keep','<b class="mono">'+e(user.id)+'</b>'],e(user.name),e(user.email),user.role==='admin'?'Quản trị viên':'Nhân viên',
    '<span class="tag '+(user.active?'done':'cancelled')+'">'+(user.active?'Hoạt động':'Đã khóa')+'</span>',
    user.must_change?'Chờ đổi mật khẩu':'Đã thiết lập',
    user.role==='member'?'<div class="actions"><button class="button" type="button" data-edit-user="'+e(user.id)+'">Sửa</button><button class="button" type="button" data-reset="'+e(user.id)+'">Cấp lại mật khẩu</button></div>':'—',
  ]);
  page.innerHTML=section('Quản lý tài khoản',count(10-available.length)+'/10 nhân viên đã được cấp tài khoản. Admin được khởi tạo riêng.',
    available.length?'<button id="seed-users" class="button" type="button">Tạo tài khoản mẫu</button><button id="add-user" class="button primary" type="button">＋ Cấp tài khoản</button>':'')+
    panel('Danh sách tài khoản',table(['Mã','Họ tên','Email','Vai trò','Trạng thái','Mật khẩu','Thao tác'],rows));
  page.querySelector('#add-user')?.addEventListener('click',()=>accountModal(null,available));
  page.querySelector('#seed-users')?.addEventListener('click',()=>{
    modal('Tạo tài khoản mẫu','<form class="form"><p class="sub">Tạo '+available.length+' tài khoản còn thiếu với tên trong tài liệu Word và email mẫu @example.com. Sau khi tạo, có thể sửa từng email để sử dụng thực tế.</p>'+
      '<p class="error" role="alert"></p><div class="dialog-foot"><button type="submit" class="button primary">Tạo tài khoản mẫu</button></div></form>');
    submit(dialogBody.querySelector('form'),async()=>{
      const credentials=[];
      for(const id of available) {
        const email=id.toLowerCase()+'@example.com';
        try {credentials.push({...await api('/users','POST',{id,name:templates[Number(id.slice(2))-1],email}),email});}
        catch(error) {
          if(credentials.length) {passwordReceipt(credentials);toast('Đã tạo '+credentials.length+' tài khoản. '+error.message);await render();return;}
          throw error;
        }
      }
      passwordReceipt(credentials);await render();
    });
  });
  page.querySelectorAll('[data-edit-user]').forEach(button=>button.onclick=()=>accountModal(users.find(u=>u.id===button.dataset.editUser),available));
  page.querySelectorAll('[data-reset]').forEach(button=>button.onclick=()=>{
    const user=users.find(u=>u.id===button.dataset.reset);
    modal('Cấp lại mật khẩu','<form class="form"><p>Phiên đăng nhập hiện tại của '+e(user.name)+' sẽ bị thu hồi.</p><p class="error" role="alert"></p>'+
      '<div class="dialog-foot"><button type="submit" class="button primary">Xác nhận cấp lại</button></div></form>');
    submit(dialogBody.querySelector('form'),async()=>{
      const result=await api('/users/'+user.id+'/reset','POST',{});passwordReceipt([{...result,email:user.email}]);await render();
    });
  });
}
const actions={
  setup:'Khởi tạo Admin',login:'Đăng nhập',logout:'Đăng xuất',password_changed:'Đổi mật khẩu',
  user_created:'Cấp tài khoản',user_reset:'Cấp lại mật khẩu',user_updated:'Sửa tài khoản',user_locked:'Khóa tài khoản',
  report_closed:'Chốt báo cáo',report_exported:'Xuất báo cáo',import_batch:'Ghi lô Excel',
};
async function access(page) {
  const data=await api('/access'), online=data.people.filter(user=>user.online).length;
  page.innerHTML=section('Truy cập hệ thống','Online ước tính theo phiên hợp lệ có hoạt động trong 5 phút qua.',
    '<button type="button" class="button" id="refresh">↻ Làm mới</button>')+
    '<div class="tiles">'+tile('◉','Online ước tính',online)+tile('♙','Tài khoản hoạt động',data.people.filter(u=>u.active).length)+'</div>'+
    panel('Hoạt động gần nhất',table(['Tài khoản','Email','Hoạt động gần nhất','Phiên'],data.people.map(row=>[
      e(row.name),e(row.email),['keep',e(format(row.last_seen))],'<span class="tag '+(row.online?'online':'')+'">'+(row.online?'Online':row.active?'Ngoại tuyến':'Đã khóa')+'</span>',
    ])))+
    panel('Nhật ký hệ thống',table(['Thời gian','Người thực hiện','Thao tác','Đối tượng'],data.logs.map(row=>[
      ['keep',e(format(row.at))],e(row.name),e(actions[row.action]??row.action),e(row.detail||'—'),
    ])));
  page.querySelector('#refresh').onclick=render;
}
async function reports(page) {
  const params=new URLSearchParams();
  if(state.reportWeek) params.set('week',state.reportWeek);
  if(state.reportVersion) params.set('version',state.reportVersion);
  const report=await api('/reports?'+params);
  const version=report.versions.find(item=>item.version===report.selected);
  const controls='<form id="report-filter" class="filters"><label>Thứ Hai đầu tuần<input name="week" type="date" value="'+e(report.week)+'" required></label>'+
    '<label>Phiên bản<select name="version">'+option('','Bản mới nhất',state.reportVersion)+option('draft','Bản nháp',state.reportVersion)+
    report.versions.map(item=>option(String(item.version),'Bản chốt '+item.version,state.reportVersion)).join('')+'</select></label><button type="submit" class="button">Xem tuần</button><p class="error wide" role="alert"></p></form>';
  const summary=report.summary.map(row=>[e(row.name),e(count(row.total)),...Object.keys(metrics).map(key=>e(count(row[key])))]);
  if(summary.length) summary.push(['<strong>Tổng cộng</strong>',e(count(report.total.total)),...Object.keys(metrics).map(key=>e(count(report.total[key])))]);
  const rows=report.rows.map(row=>[codeLink(row),['name',e(row.title)+(row.part?'<div class="muted small">Phần '+e(row.part)+'</div>':'')],
    e(row.owner_label),status(row.status),['keep',d(row.due)],e(Object.entries(metrics).filter(([key])=>row.flags[key]).map(([,label])=>label).join(' · ')||'—')]);
  const eligible=report.closed && report.since && report.since < Date.parse(report.weekEnd+'T17:00:00Z');
  page.innerHTML=section('Báo cáo tuần','Từ '+d(report.week)+' đến '+d(report.weekEnd)+' · Giờ Việt Nam.',
    (version?'<button id="export-report" type="button" class="button">↓ Xuất Excel</button>':'')+
    (eligible?'<button id="close-report" class="button primary" type="button">'+(report.versions.length?'Chốt phiên bản mới':'Chốt báo cáo')+'</button>':''))+
    '<div class="panel"><div class="panel-body">'+controls+'</div></div>'+
    '<div class="notice'+(report.since?'':' warn')+'">'+(version?'Bản chốt '+version.version+' · '+e(format(version.at))+' · '+e(version.actor)+(version.reason?' · '+e(version.reason):''):'Bản nháp')+
    ' · '+(report.since?'Có lịch sử hệ thống từ '+e(format(report.since))+'.':'Chưa có lịch sử hệ thống.')+
    ' Các chỉ số có thể chồng nhau và tính theo từng phần / dòng theo dõi.</div>'+
    '<div class="tiles">'+tile('＋','Mới ghi nhận',report.total.new)+tile('↻','Có cập nhật',report.total.changed)+tile('✓','Hoàn thành trong tuần',report.total.done)+tile('!','Quá hạn',report.total.late,true)+'</div>'+
    panel('Tổng hợp theo người phụ trách',summary.length?table(['Người phụ trách','Tổng phần/dòng',...Object.values(metrics)],summary):empty('Chưa có dữ liệu trong kỳ.'))+
    panel('Chi tiết cuối kỳ',rows.length?'<div class="scroll">'+table(['Số đơn','Tên đơn hàng','Phụ trách','Trạng thái','Hạn','Chỉ số'],rows)+'</div>':empty('Chưa có dữ liệu trong kỳ.'));
  submit(page.querySelector('#report-filter'),async data=>{
    const lastWeek=state.reportWeek,lastVersion=state.reportVersion;
    const date=new Date(data.week+'T00:00:00Z');
    if(!Number.isFinite(date.getTime())||date.getUTCDay()!==1) throw new Error('Chọn ngày thứ Hai đầu tuần.');
    const version=data.week===report.week?data.version:'';
    const validate=new URLSearchParams({week:data.week,...(version?{version}:{})});
    await api('/reports?'+validate);
    state.reportWeek=data.week;state.reportVersion=version;
    try {await render();} catch(error) {state.reportWeek=lastWeek;state.reportVersion=lastVersion;throw error;}
  });
  page.querySelector('#export-report')?.addEventListener('click',async event=>{
    const button=event.currentTarget;button.disabled=true;
    try {
      const response=await fetch('/api/reports/export?'+new URLSearchParams({week:report.week,version:String(report.selected)}));
      if(!response.ok) throw new Error((await response.json()).error||'Không xuất được báo cáo.');
      download(await response.blob(),'bao-cao-tuan-'+report.week+'-v'+report.selected+'.xlsx');
    } catch(error) {toast(error.message);}
    finally {button.disabled=false;}
  });
  page.querySelector('#close-report')?.addEventListener('click',async()=>{
    try {
      const current=report.versions[0]?.version??0;
      const [latest,users]=current?await Promise.all([
        api('/reports?'+new URLSearchParams({week:report.week,version:String(current)})),api('/users'),
      ]):[null,[]];
      modal('Chốt báo cáo tuần','<form class="form"><p>Lưu dữ liệu của tuần bắt đầu '+d(report.week)+' vào phiên bản '+(current+1)+'.</p>'+
        (current?'<label>Lý do tạo phiên bản mới<textarea name="reason" required maxlength="500"></textarea></label>'+
          '<label>Dòng cần điều chỉnh<select name="correction">'+option('','Giữ số liệu phiên bản hiện tại','')+
          latest.rows.map(row=>option(row.id,row.code+' · '+row.title+(row.part?' · Phần '+row.part:''),null)).join('')+'</select></label>'+
          '<div id="correction-fields" class="fields"></div>':'')+
        '<p class="error" role="alert"></p><div class="dialog-foot"><button type="submit" class="button primary">Xác nhận chốt</button></div></form>');
      const form=dialogBody.querySelector('form');
      if (current) form.elements.correction.onchange=()=>{
        const row=latest.rows.find(item=>item.id===form.elements.correction.value);
        form.querySelector('#correction-fields').innerHTML=row?
          '<label>Phụ trách cuối kỳ<select name="owner">'+option('','Chưa phân công',row.owner??'')+
          users.filter(item=>item.role==='member').map(item=>option(item.id,item.name,row.owner)).join('')+'</select></label>'+
          '<label>Trạng thái cuối kỳ<select name="status">'+Object.entries(labels).map(([key,label])=>option(key,label,row.status)).join('')+'</select></label>'+
          textInput('progress','Tiến độ (%)',row.progress,'type="number" min="0" max="100" step="1"')+
          textInput('due','Hạn',row.due,'type="date"')+
          '<label class="wide">Vướng mắc<textarea name="blockers" maxlength="4000">'+e(row.blockers)+'</textarea></label>'+
          '<label class="checkbox wide"><input name="completed" type="checkbox" '+(row.flags.done?'checked':'')+'>Hoàn thành trong tuần báo cáo</label>':'';
      };
      submit(form,async data=>{
        const correction=data.correction?{
          id:data.correction,owner:data.owner,status:data.status,progress:data.progress,due:data.due,blockers:data.blockers,completed:data.completed==='on',
        }:undefined;
        await api('/reports/close?week='+report.week,'POST',{expected:current,reason:data.reason||'',correction});
        state.reportWeek=report.week;state.reportVersion='';dialog.close();toast('Đã lưu bản chốt.');await render();
      });
    } catch(error) {toast(error.message);}
  });
  orderButtons(page);
}
function download(blob,name) {
  const href=URL.createObjectURL(blob),element=document.createElement('a');
  element.href=href;element.download=name;document.body.append(element);element.click();element.remove();setTimeout(()=>URL.revokeObjectURL(href),1000);
}
async function render() {
  if (!state.user||state.user.must_change||location.pathname==='/setup-admin') return authView();
  const requested=location.hash.slice(1)||'dashboard';
  const screen=(role()?nav:nav.slice(0,2)).some(([id])=>id===requested)?requested:'dashboard';
  const page=shell(screen);
  state.nav++;
  const handlers={dashboard,orders:orderList,accounts,access,reports,
    imports:node=>showImports(node,{api,e,empty,table,panel,section,toast,format,option,submit,download})};
  try {await handlers[screen](page);}
  catch(error) {
    if(page.isConnected) page.innerHTML='<div class="notice warn" role="alert">'+e(error.message)+'</div>';
  }
}
window.addEventListener('hashchange',render);
setInterval(()=>{if(state.user&&!state.user.must_change&&!document.hidden) api('/heartbeat','POST',{}).catch(()=>{});},120000);
api('/me').then(user=>{state.user=user;return render();}).catch(()=>authView());
