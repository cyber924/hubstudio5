// Shared category normalization for legacy posts and ImageHub metadata.
const compact=(x:unknown)=>String(x||'').normalize('NFKC').toLowerCase().replace(/[\s·ㆍ/,\-_|&]+/g,'');
const aliases:Record<string,string[]>={
 '엔터':['엔터','엔터테인먼트','드라마','영화','예능','방송','시네마','연예','공연','movie','cinema','film','drama','variety','entertainment'],
 '여행·맛집':['여행','여행맛집','여행라이프','맛집','음식','미식','관광','여행지','식당','다이닝','푸드','travel','food','restaurant'],
 '카페':['카페','커피','디저트','cafe','coffee'],
 '생활':['생활','일상','라이프스타일','리빙','daily','lifestyle'],
 '제품':['제품','상품','쇼핑','패션','화장품','product'],
 '파크골프':['파크골프','parkgolf','park golf'],
};
export function canonicalTheme(value:unknown):string{
 const v=compact(value);
 if(!v||v==='전체')return '전체';
 for(const [key,words] of Object.entries(aliases))if(compact(key)===v||words.some(w=>compact(w)===v))return key;
 return String(value).trim();
}
export function postMatchesTheme(post:{theme?:string},theme:unknown){const selected=canonicalTheme(theme);return selected==='전체'||canonicalTheme(post.theme)===selected;}
export type ImageMetadata={id:string;title:string;tags:string[];destination?:string;prompt?:string;ratio?:string;createdAt?:string;previewUrl?:string};
const norm=(x:unknown)=>String(x||'').normalize('NFKC').toLowerCase();
export function imageMatchesTheme(img:ImageMetadata,theme:unknown){
 const cat=canonicalTheme(theme);if(cat==='전체')return true;
 const words=aliases[cat]||[cat];
 const tags=(img.tags||[]).map(compact);
 if(words.some(w=>tags.includes(compact(w))))return true;
 // ImageHub titles can carry the actual subject instead of the broad preset tag.
 const subject=norm([img.title,img.destination].filter(Boolean).join(' '));
 return words.some(w=>subject.includes(norm(w)));
}
export function imageMatchesSearch(img:ImageMetadata,query:string){
 const q=norm(query).trim();if(!q)return true;
 const hay=norm([img.title,img.destination,...(img.tags||[])].join(' '));
 return q.split(/\s+/).every(word=>hay.includes(word));
}
export const PAGE_SIZE=20;
export function paginate<T>(items:T[],page:number,size=PAGE_SIZE){const totalPages=Math.max(1,Math.ceil(items.length/size)),current=Math.max(1,Math.min(totalPages,Math.trunc(page)||1));return {totalPages,current,items:items.slice((current-1)*size,current*size)};}
export function articleLength(b:any){return Array.from([b?.intro,...(Array.isArray(b?.sections)?b.sections.flatMap((s:any)=>Array.isArray(s?.paragraphs)?s.paragraphs:[]):[]),b?.summary].filter(x=>typeof x==='string').join(' ').trim()).length;}
export function entertainmentCategory(tags:unknown,title:unknown){const words=Array.isArray(tags)?tags:[];for(const t of [...words,String(title||'')]){const v=norm(t);if(/드라마|drama/.test(v))return '드라마';if(/영화|movie|cinema|film/.test(v))return '영화';if(/예능|variety|연예대상/.test(v))return '예능';}return '엔터';}
export function pickEntertainmentImage(images:ImageMetadata[],category:string){
 const patterns:Record<string,RegExp>={'드라마':/드라마|drama|시리즈|series/i,'영화':/영화|movie|cinema|film|극장/i,'예능':/예능|variety|방송|시상식|연예대상|콘서트|공연/i};
 const match=patterns[category];if(match){
  const direct=images.find(i=>compact(i.title)===compact(category))||images.find(i=>match.test(i.title))||images.find(i=>i.tags.some(t=>match.test(t)));if(direct)return direct;
 }
 // A clearly general entertainment image can represent any entertainment theme;
 // don't present an unrelated drama or movie illustration as a variety-show still.
 return images.find(i=>/엔터테인먼트|엔터|entertainment|방송|공연|시상식/.test(i.title));
}


// Public archive URLs are shared between the server and the React navigation.
export const ARCHIVE_THEMES = ['전체','엔터','여행·맛집','카페','생활','제품','파크골프'] as const;
export const ARCHIVE_PAGE_SIZE = 20;
export function archiveTheme(value:unknown):string|null {
 if(value!=null&&typeof value!=='string')return null;
 const theme=canonicalTheme(value);
 return ARCHIVE_THEMES.some(t=>t===theme)?theme:null;
}
export function archivePage(value:unknown):number|null {
 if(value===undefined||value===null||value==='')return 1;
 if(typeof value!=='string'||!/^\d+$/.test(value))return null;
 const n=Number(value);
 return Number.isSafeInteger(n)&&n>0?n:null;
}
export function archivePath(theme='전체',page=1):string {
 const params=new URLSearchParams();
 if(theme!=='전체')params.set('theme',theme);
 if(page>1)params.set('page',String(page));
 return '/'+(params.size?'?'+params.toString():'');
}
export function archiveSlice<T extends {theme?:string}>(posts:T[],theme:string,page:number){
 const filtered=posts.filter(p=>postMatchesTheme(p,theme));
 const totalPages=Math.max(1,Math.ceil(filtered.length/ARCHIVE_PAGE_SIZE));
 return {total:filtered.length,totalPages,items:filtered.slice((page-1)*ARCHIVE_PAGE_SIZE,page*ARCHIVE_PAGE_SIZE),valid:page<=totalPages};
}
