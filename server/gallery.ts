import * as store from './store.js';
import {entertainmentCategory,pickEntertainmentImage,postMatchesTheme,type ImageMetadata} from '../src/lib/content.js';
const str=(x:any,max=500)=>typeof x==='string'?x.trim().slice(0,max):'';
const date=(d:any)=>{
 const raw=d.createdAt||d._createdAt;const n=typeof raw==='number'?raw:Date.parse(String(raw||''));
 if(Number.isFinite(n)&&n>0)return n;
 const suffix=String(d._docId||'').match(/_(\d{13})$/);if(suffix)return Number(suffix[1]);
 return Date.parse(d._time||'')||0;
};
export async function getPublicImages():Promise<ImageMetadata[]>{
 // Only lightweight metadata is fetched; the image bytes are loaded for the visible cards.
 const records=await store.query('images',[['visibility','public']],undefined,['title','visibility','tags','createdAt','destination','prompt','ratio','aspectRatio']);
 return records.filter(d=>d.visibility==='public'&&typeof d._docId==='string').map(d=>{
  const stamp=date(d);
  const tags=Array.isArray(d.tags)?d.tags.filter((t:any)=>typeof t==='string').slice(0,30):[];
  return {id:d._docId,title:str(d.title)||'제목 없는 이미지',destination:str(d.destination),tags,prompt:str(d.prompt,1200),ratio:str(d.ratio||d.aspectRatio,20)||'16:9',createdAt:stamp?new Date(stamp).toISOString():'',previewUrl:'/api/hub/'+encodeURIComponent(d._docId)};
 }).sort((a,b)=>b.createdAt.localeCompare(a.createdAt)||b.id.localeCompare(a.id));
}
export const illustrationCaption=(img:ImageMetadata)=>'자료 이미지 · ImageHub ('+img.title+')';
export async function attachPublicCovers(posts:any[]){
 const missing=posts.filter(p=>postMatchesTheme(p,'엔터')&&!JSON.parse(p.content||'{}').sections?.some((s:any)=>s.imageId));
 if(!missing.length)return posts;
 let images:ImageMetadata[];try{images=await getPublicImages();}catch{return posts;}
 const needs=new Set(missing.map(p=>String(p.id)));
 return posts.map(p=>{
  if(!needs.has(String(p.id)))return p;
  const b=JSON.parse(p.content||'{}'),image=pickEntertainmentImage(images,entertainmentCategory(b.tags,p.title));
  return image?{...p,coverImageId:image.id,coverImageCaption:illustrationCaption(image)}:p;
 });
}
