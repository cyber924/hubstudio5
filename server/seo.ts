import fs from 'node:fs';
import * as store from './store.js';
import {attachPublicCovers} from './gallery.js';
import {ARCHIVE_THEMES,archiveTheme,archivePage,archivePath,archiveSlice} from '../src/lib/content.js';
export const SITE='https://moviedown.store';
export const escape=(x:any)=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
export function detailBody(p:any){
 const c=JSON.parse(p.content);
 return `<article><header><h1>${escape(p.title)}</h1><p>${escape(p.description)}</p><p>moviedown · <time datetime="${escape(p.published)}">${escape(p.published?.slice(0,10))}</time> · ${escape(p.theme)}</p></header><p>${escape(c.intro)}</p>${(c.sections||[]).map((s:any)=>`<section><h2>${escape(s.heading)}</h2>${(s.paragraphs||[]).map((text:string)=>`<p>${escape(text)}</p>`).join('')}${s.imageId?`<figure><img loading="lazy" src="/api/hub/${encodeURIComponent(s.imageId)}" alt="${escape(s.caption||s.heading)}"><figcaption>${escape(s.caption)}</figcaption></figure>`:''}</section>`).join('')}<p>${escape(c.summary||c.closing)}</p>${Array.isArray(c.sources)&&c.sources.length?`<h2>참고 출처</h2><ul>${c.sources.filter((s:any)=>typeof s.url==='string'&&s.url.startsWith('https://')).map((s:any)=>`<li><a href="${escape(s.url)}" rel="noopener noreferrer">${escape(s.title)}</a></li>`).join('')}</ul>`:''}</article>`;
}
type Archive={theme:string;page:number;totalPages:number;total:number};
export function articlePath(id:unknown){return '/blog/'+encodeURIComponent(String(id));}
function archiveNavigation(a:Archive){
 const link=(url:string,label:string)=>`<a href="${escape(url)}">${escape(label)}</a>`;
 return `<nav aria-label="카테고리">${ARCHIVE_THEMES.map(t=>link(archivePath(t),t)).join(' · ')}</nav>
 <nav aria-label="페이지">${a.page>1?link(archivePath(a.theme,a.page-1),'이전')+' · ':''}${a.page} / ${a.totalPages}${a.page<a.totalPages?' · '+link(archivePath(a.theme,a.page+1),'다음'):''}</nav>`;
}
export function render(template:string,path:string,posts:any[],detail?:any,missing=false,archive?:Archive){
 const title=missing?'글을 찾을 수 없습니다':detail?detail.title:archive&&archive.theme!=='전체'?archive.theme+' 최신 소식'+(archive.page>1?' · '+archive.page+'페이지':''):'한국 드라마 · 영화 · 예능 최신 소식'+(archive&&archive.page>1?' · '+archive.page+'페이지':'');
 const description=detail?.description||(archive&&archive.theme!=='전체'?archive.theme+' 분야의 최신 기사와 전문 콘텐츠를 만나보세요.':'최신 한국 드라마, 영화, 예능 소식과 작품 이야기, 라이프스타일을 만나는 글로벌 엔터테인먼트 웹진 moviedown.');
 const canonical=SITE+path;
 const noindex=missing||!!(archive&&archive.total===0&&archive.theme!=='전체');
 const body=missing?'<h1>글을 찾을 수 없습니다</h1><a href="/">웹진으로 이동</a>':detail?`<nav><a href="/">전체 기사</a> · <a href="${escape(archivePath(archiveTheme(detail.theme)||'전체'))}">${escape(detail.theme)} 더 보기</a></nav>${detailBody(detail)}`:`<header><h1>${escape(title)}</h1><p>${escape(description)}</p></header><ul>${posts.map(p=>`<li><a href="${escape(articlePath(p.id))}">${escape(p.title)}</a><p>${escape(p.description)}</p></li>`).join('')}</ul>${archive?archiveNavigation(archive):''}`;
 const coverId=detail?JSON.parse(detail.content).sections?.find((s:any)=>typeof s?.imageId==='string'&&s.imageId)?.imageId||detail.coverImageId:undefined;
 const shareImage=coverId?SITE+'/api/hub/'+encodeURIComponent(coverId):SITE+'/moviedown-og.png';
 const schema=detail?{'@context':'https://schema.org','@type':'BlogPosting',headline:detail.title,description:detail.description,datePublished:detail.published,dateModified:detail.updated,mainEntityOfPage:{'@type':'WebPage','@id':canonical},inLanguage:'ko-KR',publisher:{'@type':'Organization',name:'moviedown',url:SITE},author:{'@type':'Organization',name:'moviedown'},image:[shareImage]}:{'@context':'https://schema.org','@type':'CollectionPage',name:title,url:canonical,inLanguage:'ko-KR',isPartOf:{'@type':'WebSite',name:'moviedown',url:SITE}};
 let html=template.replace(/<title>[\s\S]*?<\/title>/g,'').replace(/<meta[^>]*(?:name="(?:description|robots|twitter:[^"]+)"|property="og:[^"]+")[^>]*>/g,'').replace(/<link[^>]*rel="canonical"[^>]*>/g,'').replace(/<script[^>]*type="application\/ld\+json"[^>]*>[\s\S]*?<\/script>/g,'');
 const metadata=`<title>${escape(title)} | moviedown</title><meta name="description" content="${escape(description)}"><meta name="robots" content="${noindex?'noindex,follow':'index,follow,max-image-preview:large'}">${missing?'':`<link rel="canonical" href="${escape(canonical)}">`}<meta property="og:type" content="${detail?'article':'website'}"><meta property="og:title" content="${escape(title)}"><meta property="og:description" content="${escape(description)}"><meta property="og:url" content="${escape(canonical)}">${missing?'':`<meta property="og:site_name" content="moviedown"><meta property="og:locale" content="ko_KR"><meta property="og:image" content="${escape(shareImage)}"><meta property="og:image:alt" content="${escape(title)}"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${escape(title)}"><meta name="twitter:description" content="${escape(description)}"><meta name="twitter:image" content="${escape(shareImage)}"><script type="application/ld+json">${JSON.stringify(schema).replace(/</g,'\\u003c')}</script>`}`;
 return html.replace('</head>',()=>metadata+'</head>').replace('<div id="root"></div>',()=>`<div id="root"><main style="max-width:960px;margin:40px auto;padding:24px">${body}</main></div>`);
}
export function sitemapXml(posts:any[]){
 const urls=new Map<string,string>();
 urls.set(SITE+'/','');
 urls.set(SITE+'/about','');
 for(const theme of ARCHIVE_THEMES){
  const list=archiveSlice(posts,theme,1);
  if(!list.total)continue;
  for(let page=1;page<=list.totalPages;page++)urls.set(SITE+archivePath(theme,page),'');
 }
 for(const p of posts){
  const stamp=[p.updated,p.published].find(x=>typeof x==='string'&&Number.isFinite(Date.parse(x)));
  urls.set(SITE+articlePath(p.id),stamp?new Date(stamp).toISOString():'');
 }
 return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${[...urls].map(([url,date])=>`<url><loc>${escape(url)}</loc>${date?`<lastmod>${escape(date)}</lastmod>`:''}</url>`).join('')}</urlset>`;
}
export function mountSeo(app:any){
 const wrap=(fn:any)=>async(req:any,res:any)=>{
  try{await fn(req,res);}catch(error){
   console.error('Public SEO route failed:',error);
   res.status(503).set('Cache-Control','no-store').set('Retry-After','120').type('text/plain').send('콘텐츠를 일시적으로 불러올 수 없습니다. 잠시 후 다시 시도해 주세요.');
  }
 };
 app.get('/robots.txt',(_req:any,res:any)=>res.type('text/plain').send(`User-agent: *\nAllow: /\nDisallow: /api/action/\nSitemap: ${SITE}/sitemap.xml\n`));
 app.get('/llms.txt',wrap(async(_req:any,res:any)=>{
  const posts=(await store.publicPosts()).slice(0,6);
  const clean=(s:any)=>String(s||'').replace(/[\r\n\[\]]/g,' ').replace(/\s+/g,' ').trim();
  const lines=['# moviedown','','> 드라마, 영화, 예능과 라이프스타일 이야기를 소개하는 공개 웹진입니다.','','## 주요 페이지','- [서비스 소개]('+SITE+'/about)','- [공개 웹진]('+SITE+'/)', '- [사이트맵]('+SITE+'/sitemap.xml)','','## 최근 공개 기사',...posts.map(p=>'- ['+clean(p.title)+']('+SITE+articlePath(p.id)+')')];
  res.set('Cache-Control','public, max-age=0, s-maxage=60, stale-while-revalidate=120').type('text/plain').send(lines.join('\n')+'\n');
 }));
 app.get('/about',wrap(async(_req:any,res:any)=>{
  const posts=(await store.publicPosts()).slice(0,6);
  const latest=posts.length?'<ul>'+posts.map(p=>'<li><a href="'+escape(articlePath(p.id))+'">'+escape(p.title)+'</a></li>').join('')+'</ul>':'<p>공개된 기사가 없습니다.</p>';
  const html='<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>서비스 소개 | moviedown</title><meta name="description" content="드라마, 영화, 예능과 라이프스타일 이야기를 전하는 moviedown을 소개합니다."><link rel="canonical" href="'+SITE+'/about"><style>body{margin:0;background:#f7f8fc;color:#172033;font-family:system-ui,sans-serif;line-height:1.8}main{max-width:900px;margin:auto;padding:56px 24px}a{color:#4f46a5}h1{font-size:clamp(2rem,6vw,3rem)}li{margin:12px 0}.card{background:white;padding:28px;border-radius:18px;margin:24px 0}</style></head><body><main><nav><a href="/">moviedown 웹진</a></nav><h1>moviedown 소개</h1><p>moviedown은 한국 드라마, 영화, 예능 소식과 작품 이야기, 라이프스타일 콘텐츠를 소개하는 공개 웹진입니다.</p><section class="card"><h2>서비스 이용하기</h2><p>공개 웹진에서 분야별 기사를 읽고 원하는 콘텐츠를 찾아볼 수 있습니다. 마일로 콘텐츠 제작과 관리 기능에는 필요한 이용 조건이 적용됩니다.</p><a href="/">공개 웹진 보기</a></section><section class="card"><h2>최근 공개 기사</h2>'+latest+'</section><p>AI가 생성한 정보는 오류가 있을 수 있으므로 중요한 내용은 원자료를 확인해 주세요.</p></main></body></html>';
  res.set('Cache-Control','public, max-age=0, s-maxage=60, stale-while-revalidate=120').type('html').send(html);
 }));
 app.get('/sitemap.xml',wrap(async(_req:any,res:any)=>{
  const posts=await store.publicPosts();
  res.set('Cache-Control','public, max-age=0, s-maxage=60, stale-while-revalidate=120').type('application/xml').send(sitemapXml(posts));
 }));
 const page=wrap(async(req:any,res:any)=>{
  const posts=await store.publicPosts();let detail=req.params.id?posts.find(p=>String(p.id)===req.params.id):undefined;
  if(detail)detail=(await attachPublicCovers([detail]))[0];
  const theme=archiveTheme(req.query.theme),number=archivePage(req.query.page);
  const listing=!req.params.id&&theme!==null&&number!==null?archiveSlice(posts,theme,number):undefined;
  const missing=req.params.id?!detail:!listing?.valid;
  const archive=listing&&theme!==null&&number!==null?{theme,page:number,totalPages:listing.totalPages,total:listing.total}:undefined;
  const canonical=detail?articlePath(detail.id):archive?archivePath(archive.theme,archive.page):'/';
  const template=fs.readFileSync(fs.existsSync('dist/index.html')?'dist/index.html':'index.html','utf8');
  res.set('Cache-Control',missing?'no-store':'public, max-age=0, s-maxage=30, stale-while-revalidate=60').status(missing?404:200).type('html').send(render(template,canonical,listing?.items||[],detail,missing,archive));
 });
 app.get('/',page);
 // Legacy archive listings redirect directly to the canonical homepage, retaining valid archive selection.
 const legacy=(req:any,res:any)=>res.redirect(308,archivePath(archiveTheme(req.query.theme)||'전체',archivePage(req.query.page)||1));
 app.get('/webzine',legacy);
 app.get('/blog',legacy);
 app.get('/blog/:id',page);
}
