import type {APIRoute} from 'astro';
import {getCollection} from 'astro:content';
import {renderSocialCard} from '../../data/render-brand.mjs';
import {siteLanguage,siteOrigin} from '../../data/sites';
import {socialSections} from '../../data/social-card';
export const prerender=true;
type Card={key:string;section:string;title:string;cover?:string};
const sectionLabels={
 en:{home:'PERSONAL PORTFOLIO',work:'SELECTED PROJECTS',certificates:'CREDENTIALS',articles:'JOURNAL',contact:'CONNECT',privacy:'PRIVACY','404':'PORTFOLIO'},
 de:{home:'PERSÖNLICHES PORTFOLIO',work:'AUSGEWÄHLTE PROJEKTE',certificates:'ZERTIFIKATE',articles:'JOURNAL',contact:'KONTAKT',privacy:'DATENSCHUTZ','404':'PORTFOLIO'},
 fa:{home:'PORTFOLIO',work:'PROJECTS',certificates:'CREDENTIALS',articles:'JOURNAL',contact:'CONNECT',privacy:'PRIVACY','404':'PORTFOLIO'}
};
export async function getStaticPaths(){
 const cards:Card[]=socialSections.map(key=>({key,section:sectionLabels[siteLanguage][key],title:'Kian Khayat'}));
 cards.push({key:'home-v2',section:sectionLabels[siteLanguage].home,title:'Kian Khayat'});
 for(const {data:p} of await getCollection('projects'))cards.push({key:'work-'+p.slug,section:sectionLabels[siteLanguage].work,title:(siteLanguage==='en'?p.title:p.translations[siteLanguage]?.title)||p.title,cover:p.thumbnail});
 // Certificate documents are intentionally not embedded in third-party previews.
 for(const {data:c} of await getCollection('certificates'))cards.push({key:'certificates-'+c.slug,section:sectionLabels[siteLanguage].certificates,title:(siteLanguage==='en'?c.name:c.translations[siteLanguage]?.name)||c.name});
 for(const {data:a} of await getCollection('articles',({data})=>!data.draft))cards.push({key:'articles-'+a.slug,section:sectionLabels[siteLanguage].articles,title:a.title,cover:a.cover});
 return cards.map(card=>({params:{key:card.key},props:{card}}));
}
export const GET:APIRoute=async({props})=>new Response(await renderSocialCard(props.card as Card,siteOrigin),{headers:{'Content-Type':'image/png'}});
