import {randomBytes} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
const keys=['SETUP_TOKEN','PASSWORD_PEPPER'];
const filename=process.argv[2] || '.dev.vars';
await writeFile(filename,keys.map(key=>key+'='+randomBytes(32).toString('hex')).join('\n')+'\n',{flag:'wx',mode:0o600});
console.log('Đã tạo '+filename+'. Mở tệp này trên máy của anh để lấy SETUP_TOKEN.');
