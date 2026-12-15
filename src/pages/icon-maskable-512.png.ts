import type {APIRoute} from 'astro';
import {renderMaskableIcon} from '../data/render-brand.mjs';
export const prerender=true;
export const GET:APIRoute=async()=>new Response(await renderMaskableIcon(),{headers:{'Content-Type':'image/png'}});
