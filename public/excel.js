import {strFromU8,unzipSync} from './fflate.js';

const MB=1024*1024;
const xmlParser=new DOMParser();
function parse(files,path) {
  const bytes=files[path];
  if (!bytes) throw new Error('Thiếu thành phần Excel '+path);
  const doc=xmlParser.parseFromString(strFromU8(bytes),'application/xml');
  if (doc.doctype || doc.querySelector('parsererror')) throw new Error('Không đọc được cấu trúc XML trong Excel.');
  return doc;
}
function unpack(buffer) {
  const view=new DataView(buffer);
  let end=buffer.byteLength-22;
  const boundary=Math.max(0,end-65535);
  while (end>=boundary && view.getUint32(end,true)!==0x06054b50) end--;
  if (end<boundary) throw new Error('Tệp .xlsx không đúng định dạng ZIP.');
  const count=view.getUint16(end+10,true);
  let offset=view.getUint32(end+16,true), expanded=0;
  if (count>500 || view.getUint16(end+4,true)!==0 || view.getUint16(end+6,true)!==0) throw new Error('Tệp Excel có cấu trúc ZIP không được hỗ trợ.');
  for (let index=0;index<count;index++) {
    if (offset+46>end || view.getUint32(offset,true)!==0x02014b50) throw new Error('Mục lục ZIP không hợp lệ.');
    const size=view.getUint32(offset+24,true);
    expanded+=size;
    if (size>14*MB || expanded>48*MB) throw new Error('Dung lượng sau giải nén vượt giới hạn.');
    offset+=46+view.getUint16(offset+28,true)+view.getUint16(offset+30,true)+view.getUint16(offset+32,true);
  }
  if (offset!==end) throw new Error('Mục lục ZIP không hợp lệ.');
  return unzipSync(new Uint8Array(buffer),{filter:entry=>/^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|styles\.xml|worksheets\/[\w .-]+\.xml)$/.test(entry.name)});
}
function textRuns(element) {
  return Array.from(element?.getElementsByTagName('t')??[]).filter(node=>node.parentElement?.localName!=='rPh').map(node=>node.textContent).join('');
}
function dateSerial(serial,uses1904) {
  if (!Number.isFinite(serial) || serial<1 || serial>=2958466) return '';
  const epoch=uses1904?Date.UTC(1904,0,1):Date.UTC(1899,11,serial<60?31:30);
  return new Date(epoch+Math.floor(serial)*86400000).toISOString().slice(0,10);
}
export async function readWorkbook(file) {
  if (file.size>8*MB || file.size<22 || !/\.xlsx$/i.test(file.name)) throw new Error('Chọn tệp .xlsx có dung lượng tối đa 8 MB.');
  const files=unpack(await file.arrayBuffer());
  const workbook=parse(files,'xl/workbook.xml');
  const relations=new Map(Array.from(parse(files,'xl/_rels/workbook.xml.rels').getElementsByTagName('Relationship')).map(rel=>{
    const target=rel.getAttribute('Target')||'';
    return [rel.getAttribute('Id'),new URL(target,'https://xlsx.invalid/xl/workbook.xml').pathname.slice(1)];
  }));
  const shared=files['xl/sharedStrings.xml'] ? Array.from(parse(files,'xl/sharedStrings.xml').getElementsByTagName('si'),textRuns) : [];
  const styles=files['xl/styles.xml'] ? parse(files,'xl/styles.xml') : null;
  const formats=new Map(Array.from(styles?.getElementsByTagName('numFmt')??[]).map(el=>[Number(el.getAttribute('numFmtId')),el.getAttribute('formatCode')]));
  const cellStyles=Array.from(styles?.getElementsByTagName('cellXfs')[0]?.children??[]).map(el=>Number(el.getAttribute('numFmtId')));
  const uses1904=['1','true'].includes(workbook.getElementsByTagName('workbookPr')[0]?.getAttribute('date1904'));
  const sheets=Array.from(workbook.getElementsByTagName('sheet')).flatMap(el=>{
    const path=relations.get(el.getAttribute('r:id'));
    return files[path]?[{name:el.getAttribute('name'),path}]:[];
  });
  if (!sheets.length) throw new Error('Tệp chưa có bảng tính đọc được.');
  function readSheet(index) {
    const doc=parse(files,sheets[index].path);
    const result=new Map();
    for (const row of doc.getElementsByTagName('row')) {
      const line=Number(row.getAttribute('r'));
      if (line>5001) throw new Error('Sheet vượt giới hạn dòng 5.001. Hãy chia tệp thành nhiều phần.');
      const cells=[];
      for (const cell of row.children) {
        if (cell.localName!=='c') continue;
        const letters=cell.getAttribute('r')?.match(/^[A-Z]+/)?.[0];
        if (!letters) continue;
        const col=Array.from(letters).reduce((n,c)=>n*26+c.charCodeAt(0)-64,0)-1;
        if (col>=150) continue;
        const value=cell.getElementsByTagName('v')[0]?.textContent??'';
        const type=cell.getAttribute('t');
        const format=cellStyles[Number(cell.getAttribute('s'))]??0;
        const pattern=formats.get(format)||'';
        if (type==='e') continue;
        if (type==='s') cells[col]={text:shared[Number(value)]??''};
        else if(type==='inlineStr') cells[col]={text:textRuns(cell)};
        else if(type==='d') cells[col]={text:value.slice(0,10)};
        else if((type==='n'||!type) && value!=='' && Number.isFinite(Number(value))) {
          const number=Number(value), isDate=[14,15,16,17,18,19,20,21,22,45,46,47,57].includes(format)
            || /(^|[^a-z])[ymd]{1,4}([^a-z]|$)/i.test(pattern.replace(/"[^"]*"|\\.|\[[^\]]*\]/g,''));
          cells[col]={text:isDate?dateSerial(number,uses1904):/^0{2,}$/.test(pattern)?String(number).padStart(pattern.length,'0'):String(number),number};
        } else if (value!=='') cells[col]={text:value};
      }
      if (cells.some(cell=>cell?.text.trim())) result.set(line,cells);
    }
    return result;
  }
  return {sheets,readSheet,uses1904};
}

export const mapFields={
  code:'Số đơn hàng',title:'Tên đơn hàng',due:'Hạn',owner:'Mã phụ trách',status:'Trạng thái quản lý',progress:'Tiến độ (%)',
  blockers:'Vướng mắc',note:'Nội dung cập nhật',stage:'Giai đoạn',part:'Số phần',plan_year:'Năm KHMS',
};
const stageStatus={0:'new',1:'active',2:'active',3:'active',4:'active',5:'active',6:'active',7:'cancelled',8:'active',9:'active',10:'active',11:'active',12:'blocked'};
const labels={
  'chưa triển khai':'new','đang triển khai':'active','chờ xử lý':'blocked','hoàn thành':'done','đã hủy':'cancelled','đã huỷ':'cancelled',
  new:'new',active:'active',blocked:'blocked',done:'done',cancelled:'cancelled',
};
export function prepareRows(sheet,header,mapping,preset,uses1904) {
  const titles=sheet.get(header)??[], result=[];
  const read=(cells,index)=>cells[index]?.text.trim()||'';
  for (const [line,cells] of sheet) {
    if (line<=header) continue;
    const cell=index=>read(cells,index);
    const mapped=key=>cell(mapping[key]??-1);
    let code=mapped('code'), title=mapped('title'), id='', error, warning;
    const dueCell=cells[mapping.due];
    let due=dueCell?.number!=null?dateSerial(dueCell.number,uses1904):mapped('due');
    if (preset) {
      const hasCode=value=>/^\d{2,4}-[\p{L}]+-/iu.test(value);
      const plan=cell(2);
      if (!hasCode(code)) code=hasCode(plan)?plan:cell(8)?'YCMS '+cell(8):plan||code;
      title=(title==='0'?'':title)||(cell(3)==='0'?'':cell(3));
      if (!code && !title) continue;
      if (!title && code) {title='[Cần bổ sung tên đơn]';warning='Tên đơn gốc trống hoặc bằng 0.';}
    } else if (!code&&!title) continue;
    const annual=mapped('plan_year'), part=mapped('part'), rawStatus=mapped('status'), stage=mapped('stage');
    const stageNumber=stage.match(/^\s*(\d+)\s*[.\-]/)?.[1];
    const status=preset?(stageNumber===undefined?'new':stageStatus[stageNumber]??'active'):rawStatus?labels[rawStatus.toLowerCase()]:undefined;
    if (!preset && rawStatus && !status) error='Trạng thái không hợp lệ: '+rawStatus.slice(0,100);
    const rawProgress=mapped('progress');
    const progress=rawProgress.endsWith('%')?rawProgress.slice(0,-1):rawProgress;
    const fallback=cells[12];
    if (preset && !due && fallback) due=fallback.number!=null?dateSerial(fallback.number,uses1904):fallback.text.trim();
    if (preset && due && !/^(?:\d{4}-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}[/-](?:\d{2}|\d{4}))$/.test(due)) {
      warning=[warning,'Mốc nguồn chưa có ngày cụ thể: '+due].filter(Boolean).join(' · ');
      due='';
    }
    const source={};
    if (preset) for(const [index,c] of cells.entries()) if (c?.text.trim()) {
      source[String(index+1).padStart(2,'0')+' · '+read(titles,index)]=c.text;
    }
    const data={code,title,due,stage,part,plan_year:annual,note:mapped('note'),...(status?{status}:{}),
      ...(progress?{progress}:{}),...(mapped('owner')?{owner:mapped('owner').toUpperCase()}:{}),
      ...(mapped('blockers')?{blockers:mapped('blockers')}:{}),
    };
    if (preset) {
      Object.assign(data,{source_person:cell(15),unit:cell(16)||cell(13)||cell(6),kind:cell(17),plan_code:cell(2),
        request_code:cell(8),contract:cell(37),supplier:cell(39),details:JSON.stringify(source)});
      id='X:'+JSON.stringify([code,part,cell(8),annual,cell(0),cell(1)]);
    } else {
      id=part?'X:'+JSON.stringify([code,part,annual]):'M:'+code;
    }
    result.push({line,id,data,error,warning});
  }
  if (preset) {
    const counts=new Map();
    for (const row of result) counts.set(row.id,(counts.get(row.id)||0)+1);
    for (const row of result) {
      if (counts.get(row.id)<2) continue;
      row.id+=':D'+row.line;
      row.warning=[row.warning,'Trùng tổ hợp khóa gốc. Dùng dòng Excel '+row.line+' để giữ riêng dòng này.'].filter(Boolean).join(' · ');
    }
  }
  return result;
}
