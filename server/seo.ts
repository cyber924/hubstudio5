import fs from 'node:fs';
import * as store from './store.js';
import {attachPublicCovers} from './gallery.js';
export const SITE='https://moviedown.store';
export const escape=(x:any)=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
export function detailBody(p:any){
 const c=JSON.parse(p.content);
 return `<article><header><h1>${escape(p.title)}</h1><p>${escape(p.description)}</p></header><p>${escape(c.intro)}</p>${(c.sections||[]).map((s:any)=>`<section><h2>${escape(s.heading)}</h2>${(s.paragraphs||[]).map((text:string)=>`<p>${escape(text)}</p>`).join('')}${s.imageId?`<figure><img loading="lazy" src="/api/hub/${encodeURIComponent(s.imageId)}" alt="${escape(s.caption||s.heading)}"><figcaption>${escape(s.caption)}</figcaption></figure>`:''}</section>`).join('')}<p>${escape(c.summary||c.closing)}</p>${Array.isArray(c.sources)&&c.sources.length?`<h2>참고 출처</h2><ul>${c.sources.filter((s:any)=>typeof s.url==='string'&&s.url.startsWith('https://')).map((s:any)=>`<li><a href="${escape(s.url)}" rel="noopener noreferrer">${escape(s.title)}</a></li>`).join('')}</ul>`:''}</article>`;
}
export function render(template:string,path:string,posts:any[],detail?:any,missing=false){
 const title=missing?'글을 찾을 수 없습니다':detail?detail.title:path==='/'?'한국 드라마 · 영화 · 예능 최신 소식':'moviedown 웹진';
 const description=detail?.description||'최신 한국 드라마, 영화, 예능 소식과 작품 이야기, 라이프스타일을 만나는 글로벌 엔터테인먼트 웹진 moviedown.';
 const canonical=SITE+path;
 const body=missing?'<h1>글을 찾을 수 없습니다</h1><a href="/">웹진으로 이동</a>':detail?detailBody(detail):`<header><h1>${escape(title)}</h1><p>${escape(description)}</p></header><ul>${posts.map(p=>`<li><a href="/blog/${encodeURIComponent(p.id)}">${escape(p.title)}</a><p>${escape(p.description)}</p></li>`).join('')}</ul>`;
 const coverId=detail?JSON.parse(detail.content).sections?.find((s:any)=>typeof s?.imageId==='string'&&s.imageId)?.imageId||detail.coverImageId:undefined;
 const shareImage=coverId?SITE+'/api/hub/'+encodeURIComponent(coverId):SITE+'/moviedown-og.png';
 const schema=detail?{'@context':'https://schema.org','@type':'BlogPosting',headline:detail.title,description:detail.description,datePublished:detail.published,dateModified:detail.updated,mainEntityOfPage:{'@type':'WebPage','@id':canonical},inLanguage:'ko-KR',publisher:{'@type':'Organization',name:'moviedown',url:SITE},author:{'@type':'Organization',name:'moviedown'},image:[shareImage]}:{'@context':'https://schema.org','@type':'CollectionPage',name:title,url:canonical,inLanguage:'ko-KR',isPartOf:{'@type':'WebSite',name:'moviedown',url:SITE}};
 let html=template.replace(/<title>[\s\S]*?<\/title>/g,'').replace(/<meta[^>]*(?:name="(?:description|robots|twitter:[^"]+)"|property="og:[^"]+")[^>]*>/g,'').replace(/<link[^>]*rel="canonical"[^>]*>/g,'').replace(/<script[^>]*type="application\/ld\+json"[^>]*>[\s\S]*?<\/script>/g,'');
 const metadata=`<title>${escape(title)} | moviedown</title><meta name="description" content="${escape(description)}"><meta name="robots" content="${missing?'noindex,follow':'index,follow,max-image-preview:large'}">${missing?'':`<link rel="canonical" href="${escape(canonical)}">`}<meta property="og:type" content="${detail?'article':'website'}"><meta property="og:title" content="${escape(title)}"><meta property="og:description" content="${escape(description)}"><meta property="og:url" content="${escape(canonical)}">${missing?'':`<meta property="og:site_name" content="moviedown"><meta property="og:locale" content="ko_KR"><meta property="og:image" content="${escape(shareImage)}"><meta property="og:image:alt" content="${escape(title)}"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${escape(title)}"><meta name="twitter:description" content="${escape(description)}"><meta name="twitter:image" content="${escape(shareImage)}"><script type="application/ld+json">${JSON.stringify(schema).replace(/</g,'\\u003c')}</script>`}`;
 return html.replace('</head>',metadata+'</head>').replace('<div id="root"></div>',`<div id="root"><main style="max-width:960px;margin:40px auto;padding:24px">${body}</main></div>`);
}
export function mountSeo(app:any){
 const wrap=(fn:any)=>(req:any,res:any,next:any)=>Promise.resolve(fn(req,res)).catch(next);
 app.get('/robots.txt',(_req:any,res:any)=>res.type('text/plain').send(`User-agent: *\nAllow: /\nDisallow: /studio\nDisallow: /my\nDisallow: /milo\nDisallow: /login\nDisallow: /api/action/\nSitemap: ${SITE}/sitemap.xml\n`));
 app.get('/sitemap.xml',wrap(async(_req:any,res:any)=>{
  const posts=await store.publicPosts();const urls=[`${SITE}/`,...posts.map(p=>`${SITE}/blog/${encodeURIComponent(p.id)}`)];
  res.set('Cache-Control','public, max-age=0, s-maxage=60, stale-while-revalidate=120').type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map((url,i)=>`<url><loc>${escape(url)}</loc>${i>0?`<lastmod>${escape(posts[i-1].updated||posts[i-1].published)}</lastmod>`:''}</url>`).join('')}</urlset>`);
 }));
 const page=wrap(async(req:any,res:any)=>{
  const posts=await store.publicPosts();let detail=req.params.id?posts.find(p=>String(p.id)===req.params.id):undefined;
  if(detail)detail=(await attachPublicCovers([detail]))[0];
  const missing=!!req.params.id&&!detail;
  const template=fs.readFileSync(fs.existsSync('dist/index.html')?'dist/index.html':'index.html','utf8');
  res.set('Cache-Control',missing?'no-cache':'public, max-age=0, s-maxage=30, stale-while-revalidate=60').status(missing?404:200).type('html').send(render(template,req.path,posts,detail,missing));
 });
 app.get('/',page);
 // Legacy archive listings redirect directly to the canonical homepage.
 app.get('/webzine',(_req:any,res:any)=>res.redirect(308,'/'));
 app.get('/blog',(_req:any,res:any)=>res.redirect(308,'/'));
 app.get('/blog/:id',page);
}
