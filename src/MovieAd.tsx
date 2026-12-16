'use client';
import {useEffect,useRef,useState} from 'react';

type MetricsConfig={version:2;projectId:'lunai-ai';apiKey:string;slotId:string;siteId:string};
type Ad={id:string;headline:string;image:string;link:string;button:string;metricsConfig?:MetricsConfig};
const safeId=(value:unknown):value is string=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(value);
const AD_API='https://miload-ai.vercel.app/api/ad';

function attachTracking(el:HTMLElement,ad:Ad,contentId:string,slot:string){
 const c=ad.metricsConfig;
 if(!c||c.version!==2||c.projectId!=='lunai-ai'||c.slotId!==slot||!safeId(c.siteId)||!safeId(c.slotId)||!safeId(ad.id)||typeof c.apiKey!=='string'||!c.apiKey||!contentId||contentId.length>180)return ()=>{};
 const img=el.querySelector('img'),link=el.querySelector('a');
 let closed=false,visible=false,seen=false,clicked=false,timer:ReturnType<typeof setTimeout>|undefined;
 const record=async(event:'impression'|'click')=>{
  if(closed)return;
  const root='projects/lunai-ai/databases/(default)/documents';
  const fields={siteId:{stringValue:c.siteId},slotId:{stringValue:c.slotId},contentId:{stringValue:contentId},adId:{stringValue:ad.id},event:{stringValue:event}};
  try{
   await fetch('https://firestore.googleapis.com/v1/'+root+':commit?key='+encodeURIComponent(c.apiKey),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({writes:[{update:{name:root+'/miload_metric_events/'+crypto.randomUUID(),fields},updateTransforms:[{fieldPath:'createdAt',setToServerValue:'REQUEST_TIME'}],currentDocument:{exists:false}}]}),keepalive:true});
  }catch{/* Ad rendering must not depend on telemetry. */}
 };
 const clear=()=>{if(timer!==undefined)clearTimeout(timer);timer=undefined;};
 const schedule=()=>{clear();if(closed||seen||!visible||document.visibilityState!=='visible'||!img?.complete||!img.naturalWidth)return;timer=setTimeout(()=>{if(!closed&&!seen&&visible&&document.visibilityState==='visible'){seen=true;void record('impression');}},1000);};
 const observer=typeof IntersectionObserver==='function'?new IntersectionObserver(entries=>{visible=entries.some(x=>x.isIntersecting&&x.intersectionRatio>=.5);schedule();},{threshold:[0,.5]}):null;
 observer?.observe(el);img?.addEventListener('load',schedule);document.addEventListener('visibilitychange',schedule);
 const click=(e:MouseEvent)=>{if(!e.isTrusted||clicked||(e.type==='auxclick'&&e.button!==1))return;clicked=true;void record('click');};
 link?.addEventListener('click',click);link?.addEventListener('auxclick',click);
 return()=>{closed=true;clear();observer?.disconnect();img?.removeEventListener('load',schedule);document.removeEventListener('visibilitychange',schedule);link?.removeEventListener('click',click);link?.removeEventListener('auxclick',click);};
}
export default function MiloAdSlot({slot,contentId,compact=false,placement='inline'}:{slot:string;contentId:string;compact?:boolean;placement?:'inline'|'sidebar'}){
 const [ad,setAd]=useState<Ad|null>(null),[loading,setLoading]=useState(true);
 const section=useRef<HTMLElement|null>(null);
 useEffect(()=>{const controller=new AbortController();setAd(null);setLoading(true);
  fetch(AD_API+'?slot='+encodeURIComponent(slot)+'&content='+encodeURIComponent(contentId),{signal:controller.signal,cache:'no-store'})
   .then(r=>r.ok&&r.status!==204?r.json():null).then(value=>{
    if(controller.signal.aborted||!value||!safeId(value.id)||typeof value.image!=='string'||!/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(value.image)||value.image.length>700000)return;
    try{const link=new URL(value.link);if(link.protocol==='https:'||link.protocol==='http:')setAd({id:value.id,headline:String(value.headline||'').slice(0,120),image:value.image,link:link.href,button:String(value.button||'자세히 보기').slice(0,40),metricsConfig:value.metricsConfig});}catch{}
   }).catch(()=>{}).finally(()=>{if(!controller.signal.aborted)setLoading(false)});
  return ()=>controller.abort();
 },[slot,contentId]);
 useEffect(()=>{if(!ad||!section.current)return;return attachTracking(section.current,ad,contentId,slot);},[ad,contentId,slot]);
 const inline=slot==='jSqPPFOXz8ZB2iiSSi3m'&&placement!=='sidebar';
 // Do not reserve an empty card when the platform has no active ad.
 if(!ad&&!loading)return null;
 return <section ref={section} aria-label="광고" data-miload-placement={slot} data-placement={placement} className={inline?'rounded-2xl border border-[#e4e7ef] bg-white p-3 sm:p-4':'rounded-[20px] border border-[#e4e7ef] bg-white p-4'}>
   <div className="mb-2 text-[10px] font-medium text-[#848b9d]">광고</div>
   {ad?<a href={ad.link} rel="sponsored noopener noreferrer" target="_blank" className={inline?'flex items-center gap-3 sm:gap-5':compact?'flex flex-col gap-3 sm:flex-row sm:items-center':'flex flex-col gap-3'}>
     <img src={ad.image} alt={ad.headline||'광고 이미지'} className={inline?'h-[100px] w-[100px] shrink-0 rounded-lg bg-[#f7f8fb] object-contain sm:h-[132px] sm:w-[132px]':compact?'w-full rounded-xl object-contain sm:w-[46%]':'w-full max-h-[220px] aspect-square rounded-xl bg-[#f7f8fb] object-contain'} loading="lazy" decoding="async"/>
     <div className="flex min-w-0 flex-col gap-2"><strong className="break-words text-sm text-[#222940]">{ad.headline}</strong><span className="text-xs text-[#6856b8]">{ad.button} ↗</span></div>
   </a>:<div className={'animate-pulse rounded-xl bg-[#fafbfe] '+(inline?'min-h-[100px] sm:min-h-[132px]':compact?'min-h-[100px]':'min-h-[180px]')} aria-busy="true"/>}
 </section>;
}
