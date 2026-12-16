import {readFileSync} from 'node:fs';
export const script=readFileSync(new URL('../../public/ga4-public.js',import.meta.url),'utf8');
export const css=readFileSync(new URL('../../src/styles/privacy-footer.css',import.meta.url),'utf8');
export const base=readFileSync(new URL('../../src/styles/base.css',import.meta.url),'utf8');
