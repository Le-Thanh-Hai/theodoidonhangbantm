import {strToU8,zipSync} from 'fflate';

const xml = (value: unknown) => String(value??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,'')
  .replace(/_x([a-f0-9]{4})_/gi,'_x005F_x$1_').replace(/[&<>"']/g,match=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[match]!));
const doc='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const schema='http://schemas.openxmlformats.org';
const relationship=schema+'/officeDocument/2006/relationships';
const main=schema+'/spreadsheetml/2006/main';

export function workbook(sheets:{name:string;rows:unknown[][]}[],filename:string) {
  const files: Record<string,Uint8Array>={};
  function add(path:string,text:string) {files[path]=strToU8(doc+text);}
  add('[Content_Types].xml',`<Types xmlns="${schema}/package/2006/content-types">
    <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
    <Default Extension="xml" ContentType="application/xml"/>
    <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
    ${sheets.map((_,i)=>`<Override PartName="/xl/worksheets/sheet${i+1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`);
  add('_rels/.rels',`<Relationships xmlns="${schema}/package/2006/relationships"><Relationship Id="rId1" Type="${relationship}/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
  add('xl/workbook.xml',`<workbook xmlns="${main}" xmlns:r="${relationship}"><sheets>
    ${sheets.map((s,i)=>`<sheet name="${xml(s.name)}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join('')}</sheets></workbook>`);
  add('xl/_rels/workbook.xml.rels',`<Relationships xmlns="${schema}/package/2006/relationships">
    ${sheets.map((_,i)=>`<Relationship Id="rId${i+1}" Type="${relationship}/worksheet" Target="worksheets/sheet${i+1}.xml"/>`).join('')}</Relationships>`);
  for (const [index,sheet] of sheets.entries()) {
    add(`xl/worksheets/sheet${index+1}.xml`,`<worksheet xmlns="${main}">
      <sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
      <cols><col min="1" max="1" width="23" customWidth="1"/><col min="2" max="2" width="49" customWidth="1"/><col min="3" max="25" width="20" customWidth="1"/></cols>
      <sheetData>${sheet.rows.map((row,i)=>`<row r="${i+1}">${row.map((value,j)=>{
        const cell=(j<26?String.fromCharCode(65+j):'A'+String.fromCharCode(65+j-26))+(i+1);
        return value==null ? '' : typeof value==='number' && Number.isFinite(value)
          ? `<c r="${cell}"><v>${value}</v></c>` : `<c r="${cell}" t="inlineStr"><is><t xml:space="preserve">${xml(value)}</t></is></c>`;
      }).join('')}</row>`).join('')}</sheetData></worksheet>`);
  }
  return new Response(new Uint8Array(zipSync(files,{level:0})),{headers:{
    'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'Content-Disposition':`attachment; filename="${filename}"`,'Cache-Control':'no-store',
  }});
}
