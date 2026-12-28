"use client";
import {useCallback,useRef,useState} from 'react';

export type AuditResult={url:string;checkedAt:string;http:number|null;redirected:boolean;noindex:boolean|null;canonical:string|null;sitemap:boolean|null;error?:string};
const noindex=(value:string)=>/(?:^|[\s,:])(?:noindex|none)(?:$|[\s,])/i.test(value);
export function useIndexAudit(publicOrigin:string){
 const [results,setResults]=useState<Record<string,AuditResult>>({});
 const [progress,setProgress]=useState('');
 const active=useRef(false);
 const run=useCallback(async(path:string):Promise<AuditResult>=>{
  const url=new URL(path,publicOrigin).href;
  let result:AuditResult={url,checkedAt:new Date().toISOString(),http:null,redirected:false,noindex:null,canonical:null,sitemap:null};
  try{
   const [article,map]=await Promise.allSettled([
    fetch(path,{credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(15000)}),
    fetch('/sitemap.xml',{credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(15000)})
   ]);
   if(article.status==='fulfilled'){
    const r=article.value;result.http=r.status;result.redirected=r.redirected;
    if(r.ok&&/text\/html/i.test(r.headers.get('content-type')||'')){
     const html=new DOMParser().parseFromString(await r.text(),'text/html');
     const meta=Array.from(html.querySelectorAll('meta[name]')).filter(m=>/^(robots|googlebot)$/i.test(m.getAttribute('name')||'')).map(m=>m.getAttribute('content')||'').join(',');
     result.noindex=noindex(meta+','+(r.headers.get('x-robots-tag')||''));
     result.canonical=html.querySelector('link[rel~="canonical"]')?.getAttribute('href')||null;
    }
   } else result.error='기사 접속을 확인하지 못했습니다.';
   if(map.status==='fulfilled'&&map.value.ok){
    const xml=new DOMParser().parseFromString(await map.value.text(),'application/xml');
    if(!xml.querySelector('parsererror')){
     const locs=Array.from(xml.getElementsByTagNameNS('*','loc')).map(n=>n.textContent?.trim()||'');
     result.sitemap=locs.includes(url);
    }
   }
  }catch{result.error='페이지 또는 사이트맵을 확인하지 못했습니다.';}
  setResults(prev=>({...prev,[path]:result}));return result;
 },[publicOrigin]);
 const runMany=useCallback(async(paths:string[])=>{
  if(active.current)return;active.current=true;
  try{for(let i=0;i<paths.length;i++){setProgress((i+1)+' / '+paths.length+' 점검 중');await run(paths[i]);}}
  finally{active.current=false;setProgress('');}
 },[run]);
 return {results,progress,run,runMany};
}
export function AuditResultView({result,onExplain}:{result:AuditResult;onExplain?:(text:string)=>void}){
 const expected=new URL(result.url);
 let canonical='미확인';
 try{if(result.http===200&&result.noindex!==null)canonical=result.canonical?(new URL(result.canonical,result.url).href===expected.href?'경로 일치':'다른 주소'):'없음';}catch{canonical='형식 오류';}
 const verdict=result.http===null?'확인 필요':result.http!==200?'오류 '+result.http:result.redirected?'주소 이동 확인 필요':result.noindex===true?'noindex':result.sitemap===false?'사이트맵 누락':canonical==='다른 주소'||canonical==='형식 오류'?'표준 주소 확인 필요':result.noindex===null||result.sitemap===null||canonical!=='경로 일치'?'확인 필요':'기본 항목 통과';
 const lines=['기사 주소: '+result.url,'점검 시각: '+new Date(result.checkedAt).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'}),'페이지: '+(result.http===null?'미확인':String(result.http))+(result.redirected?' (이동됨)':''),'사이트맵: '+(result.sitemap===null?'미확인':result.sitemap?'포함':'미포함'),'noindex: '+(result.noindex===null?'미확인':result.noindex?'있음':'없음'),'표준 주소: '+canonical+(result.canonical?' · '+result.canonical:''),'자체 심의: '+verdict,...(result.error?[result.error]:[])];
 return <div role="status" style={{fontSize:'13px',lineHeight:1.7,marginTop:8}}>{lines.map(line=><div key={line}>{line}</div>)}<small>현재 브라우저 기준이며 구글봇 접근 결과와 다를 수 있습니다.</small><div>{onExplain&&<button type="button" onClick={()=>onExplain('이 기사 점검 결과를 설명해줘. 추측과 확인된 사실을 구분하고 글을 변경하지 마. '+lines.join(' / '))}>마일로에게 질문</button>}</div></div>;
}

export type AuditItem={path:string;title?:string};
export function auditLabel(r?:AuditResult){
 if(!r)return '미점검';
 if(r.http===null)return '확인 필요';
 if(r.http!==200)return String(r.http);
 if(r.redirected)return '주소 이동';
 if(r.noindex===true)return 'noindex';
 if(r.sitemap===false)return '사이트맵 누락';
 if(r.noindex===null||r.sitemap===null)return '확인 필요';
 if(!r.canonical)return '표준 주소 확인';
 try{if(new URL(r.canonical,r.url).href!==r.url)return '표준 주소 불일치';}catch{return '표준 주소 확인';}
 return '통과';
}
export function AuditBadge({result}:{result?:AuditResult}){
 const label=auditLabel(result);
 const color=label==='통과'?'#17663b':label==='미점검'?'#666':label==='확인 필요'?'#8a5800':'#a02020';
 return <span style={{display:'inline-block',color,background:label==='통과'?'#e8f7ee':label==='미점검'?'#f2f2f2':label==='확인 필요'?'#fff5de':'#ffeded',borderRadius:999,padding:'3px 9px',fontWeight:700,fontSize:12,margin:'4px 5px'}}>{label}</span>;
}
export function AuditOverview({items,results,onReport,busy}:{items:AuditItem[];results:Record<string,AuditResult>;onReport:(text:string)=>void;busy?:boolean}){
 const rows=items.map(item=>({...item,result:results[item.path],label:auditLabel(results[item.path])}));
 const pass=rows.filter(row=>row.label==='통과').length, unchecked=rows.filter(row=>row.label==='미점검').length;
 const issues=rows.filter(row=>row.result&&row.label!=='통과');
 const report=()=>{
  const detail=issues.slice(0,5).map(row=>row.label+' '+row.result!.url).join(' / ');
  onReport('아래 자체 확인 결과의 수치를 간단히 설명해 주세요. 실제 자료에 없는 사실은 단정하지 말고 어떤 콘텐츠도 변경하지 마세요. 전체 '+rows.length+'건, 확인 '+(rows.length-unchecked)+'건, 통과 '+pass+'건, 문제 또는 확인 필요 '+issues.length+'건, 미확인 '+unchecked+'건. '+(detail||'확인된 문제 주소 없음.')+' 본문 품질과 robots.txt는 확인하지 않았습니다.');
 };
 return <div style={{border:'1px solid #dedede',borderRadius:12,padding:12,margin:'10px 0',fontSize:12}}>
  <strong>공개 기사 자체 점검</strong><div style={{margin:'6px 0'}}>전체 {rows.length} · 통과 {pass} · 문제/확인 필요 {issues.length} · 미점검 {unchecked}</div>
  <button type="button" disabled={busy||rows.length===unchecked} onClick={report} style={{border:'1px solid #aaa',borderRadius:6,padding:'5px 9px'}}>마일로에게 결과 보고</button>
  <div style={{color:'#666',marginTop:6}}>결과는 이 화면에서만 유지됩니다.</div>
 </div>;
}
