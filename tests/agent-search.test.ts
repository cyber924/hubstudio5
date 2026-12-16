import assert from 'node:assert/strict';
import {test} from 'node:test';
import {resolveAgentRequest,fallbackTopic,mountAgent} from '../server/agent.js';
test('a previously unknown drama becomes a new search-backed publication request',()=>{
 const r=resolveAgentRequest("드라마 신의 구슬 최신 뉴스 검색해서 블로그 작성하고 발행해줘",[]);
 assert.equal(r.wantsCreate,true);assert.equal(r.wantsPublish,true);assert.equal(r.wantsSearch,true);
 assert.deepEqual(fallbackTopic(r.subjectRequest),{title:'신의 구슬 최신 소식',theme:'엔터'});
});
test('follow-up keeps earlier requested drama and Naver is a preferred source',()=>{
 const r=resolveAgentRequest('아까 보니까 니가 네이버 검색해서 두번째 시그널 블로그 작성했어 그렇게 해봐',[{role:'user',text:"드라마 '신의 구슬' 관련 블로그 발행해줘"},{role:'assistant',text:'기존 데이터에 없습니다.'}]);
 assert.equal(r.continuation,true);assert.equal(r.preferNaver,true);assert.equal(r.wantsPublish,true);assert.equal(r.wantsCreate,true);
 assert.equal(fallbackTopic(r.subjectRequest)?.title,'신의 구슬 최신 소식');
});
test('search-only and existing post management remain separate',()=>{
 const r=resolveAgentRequest('드라마 신의 구슬 최신 정보 검색해서 알려줘',[]);
 assert.equal(r.wantsSearch,true);assert.equal(r.wantsCreate,false);
 assert.equal(resolveAgentRequest('글 #2026121600002 지금 발행해줘',[]).wantsCreate,false);
 assert.equal(resolveAgentRequest('블로그 발행 방법 알려줘',[]).wantsCreate,false);
});
test('prior draft mode does not silently publish',()=>{
 const r=resolveAgentRequest('같은 방식으로 해봐',[{role:'user',text:'영화 블로그 초안 작성해줘'}]);
 assert.equal(r.wantsPublish,false);assert.equal(r.wantsCreate,true);
});
test('chat route converts an incorrect database-only answer into a creation plan and runs read-only web search',async()=>{
 const oldFetch=globalThis.fetch;
 globalThis.fetch=async()=>new Response('[]',{status:200,headers:{'Content-Type':'application/json'}});
 try{
  const routes=new Map();const app={get:(path,handler)=>routes.set(path,handler),post:(path,handler)=>routes.set(path,handler)};
  const calls=[];const mockAI={models:{generateContent:async(input)=>{calls.push(input);if(input.config?.tools)return {text:'확인된 검색 결과',candidates:[{groundingMetadata:{groundingChunks:[{web:{title:'공식 출처',uri:'https://example.org/news'}}],groundingSupports:[{groundingChunkIndices:[0]}]}}]};return {text:JSON.stringify({intent:'answer',reply:'기존 데이터에 없습니다.'})};}}};
  mountAgent(app,mockAI,'test-model');
  const invoke=async(body)=>{let result;const res={status(){return this;},json(value){result=value;return this;}};await routes.get('/api/action/milo/chat')({user:{email:'cyber924@naver.com',uid:'test',idToken:'test'},body},res);return result;};
  const plan=await invoke({message:'아까처럼 네이버 검색해서 그렇게 해봐',history:[{role:'user',text:"드라마 '신의 구슬' 관련 블로그 발행해줘"}]});
  assert.equal(plan.intent,'create');assert.equal(plan.title,'신의 구슬 최신 소식');assert.equal(plan.mode,'publish');assert.equal(plan.preferNaver,true);
  const search=await invoke({message:'드라마 신의 구슬 최신 정보 검색해서 알려줘'});
  assert.equal(search.intent,'answer');assert.match(search.reply,/확인된 검색 결과/);assert.equal(search.sources[0].url,'https://example.org/news');
  assert.ok(calls.some(x=>x.config.tools?.[0].googleSearch));
 }finally{globalThis.fetch=oldFetch;}
});
