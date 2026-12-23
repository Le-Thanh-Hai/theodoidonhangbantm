import {copyFile} from 'node:fs/promises';
await copyFile(new URL('../node_modules/fflate/esm/browser.js',import.meta.url),new URL('../public/fflate.js',import.meta.url));
