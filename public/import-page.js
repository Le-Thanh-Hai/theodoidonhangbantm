import {mapFields,prepareRows,readWorkbook} from './excel.js';

const presetName='Chi tiết ĐH';
const defaultMap={code:19,title:20,due:50,note:28,stage:26,part:21,plan_year:58};
const names={ready:'Sẵn sàng',applied:'Đã ghi',skipped:'Bỏ qua',error:'Lỗi dữ liệu',conflict:'Xung đột'};
const fieldLabels={...mapFields,details:'Dữ liệu gốc',source_person:'Người thực hiện từ Excel',unit:'Đơn vị',kind:'Hàng hóa / Dịch vụ',plan_code:'Số đơn KH',request_code:'Số YCMS',supplier:'Nhà cung cấp',contract:'Hợp đồng'};
const csvCell=value=>'"'+String(value??'').replace(/^[\s\uFEFF]*[=+\-@]/,match=>"'"+match).replaceAll('"','""')+'"';

export async function showImports(page,ctx) {
  const {api,e,empty,table,panel,section,toast,format,option,submit,download}=ctx;
  const previous=await api('/imports');
  let loaded,sheet,preset=false,file,preview=null;
  page.innerHTML=section('Nhập Excel','Xem trước dữ liệu, kiểm tra từng dòng và xác nhận trước khi ghi.')+
    panel('Chọn tệp và ánh xạ cột','<div class="panel-body"><form id="import-form" class="form"><label>Tệp Excel (.xlsx)<input id="excel-file" class="file-in" type="file" accept=".xlsx" required></label>'+
    '<p id="file-state" class="muted small">Tối đa 8 MB và 5.000 dòng dữ liệu mỗi sheet.</p><div id="import-config" hidden></div>'+
    '<p class="error" role="alert"></p><div class="actions"><button id="prepare" class="button primary" type="submit" disabled>Kiểm tra dữ liệu</button></div></form></div>')+
    '<div id="preview"></div>'+
    panel('Phiên nhập gần đây',previous.length?table(['Tệp / Sheet','Thời gian','Đã ghi','Thao tác'],previous.map(job=>[
      e(job.label),['keep',e(format(job.created))],job.applied+' / '+job.total,
      '<button type="button" class="button" data-resume="'+e(job.id)+'">Mở phiên</button>',
    ])):empty('Chưa có phiên nhập.'));
  const form=page.querySelector('#import-form'), fileInput=page.querySelector('#excel-file');
  const config=page.querySelector('#import-config'), fileState=page.querySelector('#file-state'), prepare=page.querySelector('#prepare');
  function mappingUI(reset=false) {
    const selected=Number(form.elements.sheet.value);
    const name=loaded.sheets[selected].name;
    if(reset) form.elements.header.value=name===presetName?'6':'1';
    const header=Number(form.elements.header.value);
    sheet=loaded.readSheet(selected);
    const headings=sheet.get(header)||[];
    preset=name===presetName&&header===6;
    const container=config.querySelector('#mapping');
    const opts=Array.from(headings,(cell,index)=>({cell,index})).filter(({cell})=>cell?.text.trim());
    container.innerHTML=(preset?'<div class="notice wide">Mẫu “Chi tiết ĐH” · tiêu đề dòng 6. Giữ nguyên các phần, giai đoạn, người thực hiện gốc và nội dung báo cáo tuần 20/22. Mốc giao theo hợp đồng được ưu tiên, sau đó dùng thời gian cần hàng.</div>':'')+
      Object.entries(mapFields).map(([key,label])=>{
        if(preset&&['owner','status','progress','blockers'].includes(key))return '';
        const guess=opts.find(({cell})=>cell.text.trim().toLowerCase()===label.toLowerCase())?.index;
        return '<label>'+e(label)+'<select name="map_'+key+'">'+option('','Bỏ trống',null)+opts.map(({cell,index})=>option(String(index),(index+1)+' · '+cell.text,String(preset?defaultMap[key]:guess))).join('')+'</select></label>';
      }).join('');
  }
  fileInput.addEventListener('change',async()=>{
    prepare.disabled=true;config.hidden=true;form.querySelector('.error').textContent='';
    file=fileInput.files[0];loaded=null;
    if(!file) return;
    fileState.textContent='Đang đọc cấu trúc Excel…';
    try {
      loaded=await readWorkbook(file);
      config.innerHTML='<div class="fields"><label>Sheet<select name="sheet">'+loaded.sheets.map((item,i)=>option(String(i),item.name,null)).join('')+'</select></label>'+
        '<label>Dòng tiêu đề<input name="header" type="number" min="1" max="5000" required value="1"></label>'+
        '<label class="wide">Chế độ<select name="mode"><option value="insert">Chỉ thêm dòng mới</option><option value="update">Thêm mới và cập nhật theo khóa dòng</option></select></label></div>'+
        '<div class="fields section-gap" id="mapping"></div>';
      const index=loaded.sheets.findIndex(item=>item.name===presetName);
      if(index>=0) form.elements.sheet.value=String(index);
      const map=reset=>{try {mappingUI(reset);prepare.disabled=false;form.querySelector('.error').textContent='';}
        catch(error){prepare.disabled=true;form.querySelector('.error').textContent=error.message;}};
      form.elements.sheet.onchange=()=>map(true);
      form.elements.header.onchange=()=>map(false);
      config.hidden=false;map(true);fileState.textContent=file.name;
    } catch(error) {fileState.textContent='';form.querySelector('.error').textContent=error.message;}
  });
  async function display(id) {
    preview=await api('/imports/'+id);
    const root=page.querySelector('#preview');
    const counts=Object.fromEntries(Object.keys(names).map(key=>[key,preview.rows.filter(row=>row.state===key).length]));
    const staged=preview.rows.length===preview.expected;
    root.innerHTML=panel('Kết quả kiểm tra','<div class="panel-body"><p class="sub">'+preview.rows.length+' / '+preview.expected+' dòng đã kiểm tra. '+
      Object.entries(counts).map(([key,value])=>value?names[key]+': '+value:'').filter(Boolean).join(' · ')+'</p>'+
      (!staged?'<div class="notice warn section-gap">Phiên chưa đủ dữ liệu để ghi. Có thể thử lại cùng tệp và ánh xạ trong trang này hoặc tạo phiên mới.</div>':'')+
      '<div class="actions import-actions"><button type="button" id="import-errors" class="button" '+(!counts.error&&!counts.conflict?'disabled':'')+'>↓ Tải danh sách lỗi</button>'+
      (counts.ready&&staged?'<button type="button" class="button primary" id="apply">Xác nhận ghi '+counts.ready+' dòng</button>':'')+'</div></div>'+
      (preview.rows.length?'<div class="scroll">'+table(['Dòng Excel','Số đơn','Tên đơn hàng','Kết quả','Thay đổi / Lỗi'],preview.rows.map(row=>[
        e(row.line),['keep',e(row.code)],['name',e(row.title)],
        '<span class="tag '+(row.state==='applied'?'done':row.state==='ready'?'active':row.state==='skipped'?'':'warning')+'">'+e(names[row.state])+'</span>',
        ['wrap',e(([row.message,row.diff].filter(Boolean).join('\n')||'—').split('\n').map(change=>{
          const colon=change.indexOf(': ');
          return colon>=0&&fieldLabels[change.slice(0,colon)]?fieldLabels[change.slice(0,colon)]+change.slice(colon):change;
        }).join('\n'))],
      ]))+'</div>':''));
    root.querySelector('#import-errors')?.addEventListener('click',()=>{
      const rows=[['Dòng Excel','Khóa dòng','Kết quả','Lỗi'],...preview.rows.filter(row=>['error','conflict'].includes(row.state)).map(row=>[row.line,row.order_id,names[row.state],row.message])];
      download(new Blob(['\uFEFF'+rows.map(row=>row.map(csvCell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}),'loi-nhap-excel.csv');
    });
    root.querySelector('#apply')?.addEventListener('click',async event=>{
      const button=event.currentTarget;
      button.disabled=true;
      try {
        let written=0;
        for(;;) {
          const result=await api('/imports/'+id+'/apply','POST',{confirm:true});
          if(result.done)break;
          written+=result.processed;button.textContent='Đã xử lý '+written+' dòng…';
        }
        await display(id);toast('Đã xử lý các dòng được xác nhận.');
      } catch(error) {toast(error.message);await display(id).catch(()=>{});}
      finally{button.disabled=false;}
    });
  }
  const jobs=new Map();
  submit(form,async data=>{
    if(!loaded||!sheet) throw new Error('Chọn một tệp và bảng tính.');
    const mapping=Object.fromEntries(Object.keys(mapFields).flatMap(key=>data['map_'+key]?[[key,Number(data['map_'+key])]]:[]));
    if(!preset&&(!Object.hasOwn(mapping,'code')||!Object.hasOwn(mapping,'title'))) throw new Error('Hãy ghép cột số đơn và tên đơn.');
    const rows=prepareRows(sheet,Number(data.header),mapping,preset,loaded.uses1904);
    if(!rows.length) throw new Error('Không tìm thấy dòng đơn hàng sau tiêu đề.');
    const fingerprint=JSON.stringify([file.name,file.size,file.lastModified,data]);
    const id=jobs.get(fingerprint)||crypto.randomUUID();
    jobs.set(fingerprint,id);
    await api('/imports','POST',{id,label:file.name.slice(0,150)+' · '+loaded.sheets[Number(data.sheet)].name,mode:data.mode,count:rows.length});
    try {
      for(let offset=0;offset<rows.length;offset+=12){
        fileState.textContent='Đang kiểm tra '+Math.min(offset+12,rows.length)+' / '+rows.length+' dòng…';
        await api('/imports/'+id+'/stage','POST',{rows:rows.slice(offset,offset+12)});
      }
      fileState.textContent=file.name;
      await display(id);
    }catch(error){await display(id).catch(()=>{});throw error;}
  });
  page.querySelectorAll('[data-resume]').forEach(button=>button.onclick=()=>display(button.dataset.resume).catch(error=>toast(error.message)));
}
