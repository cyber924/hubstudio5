import test from 'node:test';
import assert from 'node:assert/strict';
import {IncomingMessage,ServerResponse} from 'node:http';
import {Socket} from 'node:net';
import {fields,decode,projectId} from '../server/store.js';
process.env.VERCEL='1';process.env.NODE_ENV='test';process.env.GEMINI_API_KEY='test-key';
const {default:handler}=await import('../server/handler.js');
const records=new Map<string,any>();let version=0;let denied=false;let readFailed=false;let aiFailed=false;let aiCalls=0;
const body={title:'실제 생성 <script>alert(1)</script>',description:'고유 설명',intro:'실제 본문 소개',sections:[{heading:'소제목',paragraphs:['실제 본문 문단'],imageId:'image-real',caption:'실제 사진'}],summary:'마무리',tags:['여행']};
const stamp=()=>new Date(Date.parse('2026-10-01T00:00:00Z')+(++version)*1000).toISOString();
globalThis.fetch=async(input:any,options:any={})=>{
 const url=String(input);const payload=options.body?JSON.parse(options.body):{};
 if(url.includes('identitytoolkit.googleapis.com'))return payload.idToken==='valid-admin'?Response.json({users:[{localId:'owner-a',email:'cyber924@naver.com'}]}):payload.idToken==='valid-a'?Response.json({users:[{localId:'owner-a',email:'test@example.com'}]}):payload.idToken==='valid-b'?Response.json({users:[{localId:'owner-b'}]}):Response.json({error:{message:'invalid'}},{status:400});
 if(url.includes('generativelanguage.googleapis.com')){aiCalls++;
  if(aiFailed)return Response.json({error:{message:'model failed'}},{status:503});
  const result=payload.generationConfig?.responseSchema?.properties?.score?{score:80,strengths:['좋음'],weaknesses:['교열'],improvedText:{...body,intro:'실제 검수 개선안'}}:body;
  return Response.json({candidates:[{content:{parts:[{text:JSON.stringify(result)}],role:'model'},finishReason:'STOP'}]});
 }
 if(url.includes(':runQuery')){
  if(readFailed)return Response.json({error:{message:'unavailable'}},{status:503});
  const q=payload.structuredQuery,c=q.from[0].collectionId;
  const filters=q.where.compositeFilter?.filters||[q.where];
  const rows=[...records.values()].filter(d=>d.name.split('/').at(-2)===c&&filters.every((f:any)=>{const data=decode(d);return data[f.fieldFilter.field.fieldPath]===f.fieldFilter.value.stringValue;}));
  return Response.json(rows.map(document=>({document})));
 }
 if(url.includes(':commit')){
  if(denied)return Response.json({error:{message:'permission denied'}},{status:403});
  assert.ok(['Bearer valid-a','Bearer valid-admin'].includes(options.headers.Authorization));
  for(const w of payload.writes){const path=w.update?.name||w.delete,old=records.get(path);if(w.currentDocument.exists===false&&old||w.currentDocument.updateTime&&old?.updateTime!==w.currentDocument.updateTime)return Response.json({error:{message:'conflict'}},{status:409});if(w.update)assert.equal(w.update.fields.ownerId.stringValue,'owner-a');}
  const results:any[]=[];
  for(const w of payload.writes){if(w.delete){records.delete(w.delete);results.push({});}else{const updateTime=stamp();records.set(w.update.name,{...w.update,updateTime});results.push({updateTime});}}
  return Response.json({writeResults:results});
 }
 if(url.includes('/contentProjects?')){
  assert.equal(options.headers.Authorization,'Bearer valid-a');const name=`projects/${projectId}/databases/(default)/documents/contentProjects/review_${version}`;
  const doc={name,fields:payload.fields,updateTime:stamp()};records.set(name,doc);return Response.json(doc);
 }
 throw new Error('Unexpected outbound URL: '+url);
};
function exchange(path:string,method='GET',body?:any,token?:string):Promise<Response>{
 return new Promise((resolve,reject)=>{
  const req=new IncomingMessage(new Socket());const [pathname,query]=path.split('?');req.url='/api/index?__route='+encodeURIComponent(pathname)+(query?'&'+query:'');req.method=method;req.headers={host:'localhost',...(token?{authorization:'Bearer '+token}:{}),...(body?{'content-type':'application/json','content-length':String(Buffer.byteLength(JSON.stringify(body)))}:{})};
  const res=new ServerResponse(req),chunks:Buffer[]=[];
  res.write=((chunk:any)=>{chunks.push(Buffer.from(chunk));return true;}) as any;
  res.end=((chunk:any)=>{if(chunk)chunks.push(Buffer.from(chunk));const headers=new Headers();for(const [k,v]of Object.entries(res.getHeaders()))headers.set(k,String(v));resolve(new Response(Buffer.concat(chunks),{status:res.statusCode,headers}));return res;})as any;
  try{handler(req,res);if(body)req.push(JSON.stringify(body));req.push(null);}catch(e){reject(e);}
 });
}
let id:number;
test('real Vercel adapter returns JSON and protects private actions with validated Firebase tokens',async()=>{
 assert.equal((await exchange('/api/health')).headers.get('content-type'),'application/json; charset=utf-8');
 assert.equal((await exchange('/api/action/my-posts')).status,401);
 assert.equal((await exchange('/api/action/my-posts','GET',undefined,'local_user_spoof')).status,401);
 assert.equal((await exchange('/api/action/my-posts','GET',undefined,'valid-b')).status,200);
});
test('create, generate and reload use durable ownerId/agentDraft/contentJson records',async()=>{
 const created=await exchange('/api/action/init-post','POST',{theme:'여행'},'valid-a');assert.equal(created.status,200);id=(await created.json()).id;
 assert.equal([...records.values()][0].fields.recordType.stringValue,'agentDraft');assert.equal([...records.values()][0].fields.ownerId.stringValue,'owner-a');
 const result=await exchange('/api/action/generate-content','POST',{id,theme:'여행',title:'요청 제목',selectedImages:[{id:'image-real',title:'실제 사진',tags:[]}]},'valid-a');assert.equal(result.status,200);assert.equal((await result.json()).post.version,2);
 const mine=await exchange('/api/action/my-posts','GET',undefined,'valid-a');assert.equal((await mine.json()).posts[0].id,id);
 assert.equal((await exchange('/api/hub/posts/'+id)).status,404);assert.equal((await exchange('/api/hub/posts/'+id,'GET',undefined,'valid-a')).status,200);assert.equal((await exchange('/api/hub/posts/'+id,'GET',undefined,'valid-b')).status,404);
 assert.equal((await exchange('/api/action/update-post','POST',{id,status:'published'},'valid-b')).status,404);
});
test('denied Firebase save is an error and never publishes or reports success',async()=>{
 denied=true;const r=await exchange('/api/action/update-post','POST',{id,status:'published',expectedVersion:2},'valid-a');denied=false;
 assert.equal(r.status,403);assert.ok((await r.json()).error);assert.equal([...records.values()].some(d=>d.name.includes('/publishedContents/')),false);
});
test('publication atomically moves the original draft and exposes the same ID publicly',async()=>{
 const r=await exchange('/api/action/update-post','POST',{id,status:'published',expectedVersion:2},'valid-a');assert.equal(r.status,200);
 assert.equal([...records.values()].some(d=>d.fields.recordType?.stringValue==='agentDraft'),false);
 const list=await exchange('/api/hub/posts');assert.equal((await list.json()).posts[0].id,id);
 assert.equal((await exchange('/api/action/update-post','POST',{id,status:'draft',expectedVersion:2},'valid-a')).status,409);
});
test('initial HTML, full detail body, unique canonical and sitemap agree on actual published IDs',async()=>{
 for(const path of ['/']){const r=await exchange(path);const html=await r.text();assert.equal(r.status,200);assert.ok(html.includes(`href="/blog/${id}"`));assert.equal((html.match(/rel="canonical"/g)||[]).length,1);}
 const detail=await exchange('/blog/'+id),html=await detail.text();assert.equal(detail.status,200);assert.ok(html.includes('실제 본문 문단'));assert.ok(html.includes('BlogPosting'));assert.ok(html.includes('&lt;script&gt;'));assert.ok(!html.includes('<script>alert(1)</script>'));assert.equal((html.match(/name="description"/g)||[]).length,1);
 const sitemap=await (await exchange('/sitemap.xml')).text();assert.ok(sitemap.includes('/blog/'+id));assert.ok(!sitemap.includes('run.app'));
 assert.ok(!sitemap.includes('<loc>https://moviedown.store/webzine</loc>'));
 const archive=await exchange('/webzine');assert.equal(archive.status,308);assert.equal(archive.headers.get('location'),'/');
 const legacy=await exchange('/blog');assert.equal(legacy.status,308);assert.equal(legacy.headers.get('location'),'/');
 assert.equal((await exchange('/blog/'+id)).status,200);
 assert.ok(html.includes('<meta property="og:image" content="https://moviedown.store/api/hub/image-real">'));
 assert.ok(html.includes('<meta name="twitter:image" content="https://moviedown.store/api/hub/image-real">'));
 const homeHtml=await (await exchange('/')).text();assert.ok(homeHtml.includes('https://moviedown.store/moviedown-og.png'));
 const missing=await exchange('/blog/nonexistent');assert.equal(missing.status,404);assert.ok((await missing.text()).includes('noindex'));
});
test('admin writes one reusable English translation without modifying the published revision',async()=>{
 const before=aiCalls;
 const absent=await exchange('/api/hub/posts/'+id+'/english');assert.equal((await absent.json()).translation,null);
 const result=await exchange('/api/action/translate','POST',{id},'valid-admin');assert.equal(result.status,200);assert.equal((await result.json()).cached,false);
 const publicly=await exchange('/api/hub/posts/'+id+'/english');assert.ok((await publicly.json()).translation);
 const repeated=await exchange('/api/action/translate','POST',{id},'valid-admin');assert.equal((await repeated.json()).cached,true);assert.equal(aiCalls,before+1);
 const original=await (await exchange('/api/hub/posts/'+id)).json();assert.equal(original.post.version,3);assert.ok(!original.post.content.includes('_movieEnglish'));
});
test('AI failure is reported instead of an invented 95-point review or canned generated article',async()=>{
 aiFailed=true;const before=records.size;const r=await exchange('/api/action/review','POST',{id,expectedVersion:3},'valid-a');aiFailed=false;
 assert.equal(r.status,503);assert.ok((await r.json()).error);assert.equal(records.size,before);
});
test('review, atomic revision backup, restore and removal persist through the same Firebase owner rules',async()=>{
 const r=await exchange('/api/action/review','POST',{id,expectedVersion:3},'valid-a');assert.equal(r.status,200);assert.equal((await r.json()).reviewResult.score,80);
 const applied=await exchange('/api/action/apply-review','POST',{id,expectedVersion:3},'valid-a');assert.equal(applied.status,200);
 const history=await (await exchange('/api/action/revisions/'+id,'GET',undefined,'valid-a')).json();assert.equal(history.revisions[0].version,3);
 const restored=await exchange('/api/action/restore-revision','POST',{id,version:3,expectedVersion:4},'valid-a');assert.equal(restored.status,200);
 assert.equal((await exchange('/api/action/revisions/'+id,'GET',undefined,'valid-b')).status,404);
 const removed=await exchange('/api/action/update-post','POST',{id,status:'deleted',expectedVersion:5},'valid-a');assert.equal(removed.status,200);assert.equal((await exchange('/blog/'+id)).status,404);
});

test('Milo routes require the verified administrator account and English cache is public only for published originals',async()=>{
 assert.equal((await exchange('/api/action/milo/status')).status,401);
 assert.equal((await exchange('/api/action/milo/run','POST',{},'valid-a')).status,403);
 assert.equal((await exchange('/api/action/translate','POST',{id},'valid-a')).status,403);
 assert.equal((await exchange('/api/hub/posts/'+id+'/english')).status,404);
});

test('public gallery returns fresh lightweight metadata, newest first and excludes private images',async()=>{
 for(let i=0;i<23;i++){const name='projects/'+projectId+'/databases/(default)/documents/images/id_'+String(i).padStart(2,'0');records.set(name,{name,fields:fields({title:i===22?'영화':i===21?'드라마':'여행 '+i,visibility:'public',createdAt:new Date(Date.parse('2026-12-01T00:00:00Z')+i*86400000).toISOString(),tags:i>=21?['제품']:['여행']})});}
 const privateName='projects/'+projectId+'/databases/(default)/documents/images/private';records.set(privateName,{name:privateName,fields:fields({title:'비공개',visibility:'private',createdAt:'2026-12-31T00:00:00Z'})});
 const response=await exchange('/api/hub/gallery-images');assert.equal(response.status,200);assert.match(response.headers.get('cache-control')||'',/no-store/);
 const gallery=await response.json();assert.equal(gallery.total,23);assert.equal(gallery.images[0].title,'영화');assert.equal(gallery.images[1].title,'드라마');assert.equal(gallery.images.some((x:any)=>x.id==='private'),false);
});
test('legacy public articles remain in travel/food and existing movie articles get a non-destructive fallback',async()=>{
 const mk=(postId:number,theme:string,title:string,tags:string[])=>{const name='projects/'+projectId+'/databases/(default)/documents/publishedContents/hub5_'+postId;records.set(name,{name,updateTime:stamp(),fields:fields({ownerId:'owner-a',sourceSite:'hub5',visibility:'public',status:'published',postId,theme,title,description:'테스트 설명',createdAt:'2026-11-01T00:00:00Z',updatedAt:'2026-11-01T00:00:00Z',publishedAt:'2026-11-01T00:00:00Z',revision:1,contentJson:JSON.stringify({intro:'본문',sections:[{heading:'제목',paragraphs:['문단']}],tags})})});};
 mk(987654,'여행·라이프','기존 여행 글',['여행']);mk(987655,'엔터','영화 소식',['영화']);
 const old=await (await exchange('/api/hub/posts?theme='+encodeURIComponent('여행·맛집'))).json();assert.ok(old.posts.some((x:any)=>x.id===987654));
 const ent=await (await exchange('/api/hub/posts/987655')).json();assert.equal(ent.post.coverImageId,'id_22');assert.match(ent.post.coverImageCaption,/자료 이미지/);
 assert.equal(JSON.parse(ent.post.content).sections[0].imageId,undefined);
});


test('archive category and pagination are real crawlable pages with self canonicals and XML-safe URLs',async()=>{
 for(let i=0;i<21;i++){
  const postId=950000+i,name='projects/'+projectId+'/databases/(default)/documents/publishedContents/hub5_'+postId;
  records.set(name,{name,updateTime:stamp(),fields:fields({ownerId:'owner-a',sourceSite:'hub5',visibility:'public',status:'published',postId,theme:'카페',title:'카페 기사 '+i,description:'카페 설명',publishedAt:new Date(Date.parse('2026-10-21T00:00:00Z')+i*1000).toISOString(),updatedAt:'invalid-date',contentJson:JSON.stringify({intro:'본문',sections:[]})})});
 }
 const theme=encodeURIComponent('카페'),first='/?theme='+theme,second=first+'&page=2';
 const one=await exchange(first),firstHtml=await one.text();
 assert.equal(one.status,200);
 assert.ok(firstHtml.includes('href="/blog/950020"'));
 assert.ok(!firstHtml.includes('href="/blog/950000"'));
 assert.ok(!firstHtml.includes('href="/blog/987655"'));
 assert.ok(firstHtml.includes('href="'+first+'&amp;page=2"'));
 const two=await exchange(second),secondHtml=await two.text();
 assert.equal(two.status,200);
 assert.ok(secondHtml.includes('href="/blog/950000"'));
 assert.ok(!secondHtml.includes('href="/blog/950020"'));
 assert.ok(secondHtml.includes('rel="canonical" href="https://moviedown.store'+first+'&amp;page=2"'));
 assert.equal((await exchange(first+'&page=3')).status,404);
 assert.equal((await exchange('/?page=0')).status,404);
 assert.equal((await exchange('/?theme=unknown')).status,404);
 const empty=await exchange('/?theme='+encodeURIComponent('파크골프'));
 assert.equal(empty.status,200);assert.match(await empty.text(),/noindex,follow/);
 const sitemap=await exchange('/sitemap.xml'),xml=await sitemap.text();
 assert.equal(sitemap.status,200);
 assert.match(xml,/application|urlset/);
 assert.ok(xml.includes('https://moviedown.store'+first+'&amp;page=2'));
 assert.ok(!xml.includes('invalid-date'));
 assert.ok(!xml.includes('&page='));
 assert.ok(!xml.includes(encodeURIComponent('파크골프')));
 assert.ok(!xml.includes('/blog/nonexistent'));
});
test('public database outage is retryable, not a false missing article or truncated sitemap',async()=>{
 readFailed=true;
 try{
  for(const path of ['/','/blog/987655','/sitemap.xml']){
   const result=await exchange(path);assert.equal(result.status,503);
   assert.equal(result.headers.get('retry-after'),'120');
   assert.equal(result.headers.get('cache-control'),'no-store');
  }
 }finally{readFailed=false;}
});
