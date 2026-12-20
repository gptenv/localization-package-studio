const encoder=new TextEncoder();
const stamp=/^(\d{2,}):(\d{2}):(\d{2})[,.](\d{3})$/;
function milliseconds(s){if(/^\d{2}:\d{2}\.\d{3}$/.test(s))s='00:'+s;const m=stamp.exec(s);if(!m||+m[2]>59||+m[3]>59)throw Error('Invalid timestamp '+s);return ((+m[1]*60 + +m[2])*60 + +m[3])*1000 + +m[4]}
export function parseTrack(text){
  if(typeof text!=='string'||encoder.encode(text).length>131072)throw Error('Track must be at most 128 KiB');
  const blocks=text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').trim().split(/\n\s*\n/), cues=[];
  for(const block of blocks){const lines=block.split('\n');if(/^(WEBVTT|NOTE|STYLE|REGION)(\s|$)/.test(lines[0]))continue;
    const i=lines.findIndex(x=>x.includes('-->'));if(i<0)throw Error('Missing cue timing');
    const m=lines[i].match(/^(\S+)\s+-->\s+(\S+)(?:\s+(.*))?$/);if(!m)throw Error('Invalid cue timing');
    cues.push({start:milliseconds(m[1]),end:milliseconds(m[2]),text:lines.slice(i+1).join('\n'),settings:m[3]||''});
    if(cues.length>2000)throw Error('Too many cues');
  }return cues;
}
function format(ms,sep){ms=Math.max(0,Math.round(ms));const p=(n,k=2)=>String(n).padStart(k,'0');return p(Math.floor(ms/3600000))+':'+p(Math.floor(ms/60000)%60)+':'+p(Math.floor(ms/1000)%60)+sep+p(ms%1000,3)}
export function render(cues,formatName='vtt'){if(!['vtt','srt'].includes(formatName))throw Error('Format must be vtt or srt');const sep=formatName==='srt'?',':'.';return (formatName==='vtt'?'WEBVTT\n\n':'')+cues.map((c,i)=>(formatName==='srt'?String(i+1)+'\n':'')+format(c.start,sep)+' --> '+format(c.end,sep)+(formatName==='vtt'&&c.settings?' '+c.settings:'')+'\n'+c.text).join('\n\n')+'\n'}
export function retime(text,{offset=0,scale=1,format='vtt'}={}){
  if(!Number.isFinite(offset)||!Number.isFinite(scale)||scale<=0||scale>10||Math.abs(offset)>3600000)throw Error('Invalid timing adjustment');
  const cues=parseTrack(text).map(c=>({...c,start:Math.round(c.start*scale+offset),end:Math.round(c.end*scale+offset)}));
  if(cues.some(c=>c.start<0||c.end<=c.start))throw Error('Adjustment produces invalid cue times');
  return {text:render(cues,format),cueCount:cues.length};
}
export function auditTrack(text,options={}){
  const cues=parseTrack(text),maxCps=options.maxCps??20,maxLine=options.maxLine??42;
  if(!Number.isFinite(maxCps)||maxCps<=0||!Number.isFinite(maxLine)||maxLine<=0)throw Error('Invalid thresholds');
  const findings=[];const add=(i,code,severity)=>findings.push({cue:i+1,code,severity});
  let prev=-1; cues.forEach((c,i)=>{const plain=c.text.replace(/<[^>]*>/g,''),duration=c.end-c.start;
    if(duration<=0)add(i,'invalid_duration','error');if(c.start<prev)add(i,'overlap_or_out_of_order','error');
    if(!plain.trim())add(i,'empty_text','error');if(duration>0&&[...plain.replace(/\n/g,'')].length*1000/duration>maxCps)add(i,'reading_speed','warning');
    if(plain.split('\n').some(l=>[...l].length>maxLine))add(i,'line_length','warning');if(plain.split('\n').length>2)add(i,'line_count','warning');prev=c.end;
  });return {cueCount:cues.length,valid:!findings.some(f=>f.severity==='error'),findings};
}
export function compareTracks(reference,candidate,tolerance=250){
  if(!Number.isFinite(tolerance)||tolerance<0)throw Error('Invalid tolerance');
  const a=parseTrack(reference),b=parseTrack(candidate),differences=[];let matched=0;
  for(let i=0;i<Math.max(a.length,b.length);i++){if(!a[i]||!b[i]){differences.push({cue:i+1,code:a[i]?'missing':'extra'});continue}
    const startDelta=b[i].start-a[i].start,endDelta=b[i].end-a[i].end;
    if(Math.abs(startDelta)>tolerance||Math.abs(endDelta)>tolerance)differences.push({cue:i+1,code:'timing_difference',startDelta,endDelta});else matched++;
  }return {referenceCues:a.length,candidateCues:b.length,matched,differences,method:'Cue index comparison; split and merged cues require human review.'};
}
export function alignTracks(reference,candidate){
  const a=parseTrack(reference),b=parseTrack(candidate),pairs=[];
  for(const cues of [a,b])if(cues.some((c,i)=>i>0&&c.start<cues[i-1].start))throw Error('Alignment requires chronological cues');
  let overlapCount=0;
  let j=0;
  for(let i=0;i<a.length;i++){
    while(j<b.length&&b[j].end<=a[i].start)j++;
    const overlaps=[];
    for(let k=j;k<b.length&&b[k].start<a[i].end;k++){
      const overlap=Math.min(a[i].end,b[k].end)-Math.max(a[i].start,b[k].start);
      if(overlap>0){if(++overlapCount>10000)throw Error('Too many overlapping cues');overlaps.push({cue:k+1,overlapMs:overlap})}
    }
    pairs.push({referenceCue:i+1,candidateCues:overlaps});
  }
  return {pairs,unmatchedReference:pairs.filter(p=>!p.candidateCues.length).map(p=>p.referenceCue)};
}
export function estimateTiming(reference,candidate){
  const a=parseTrack(reference),b=parseTrack(candidate);
  if(a.length!==b.length||a.length<2)throw Error('Timing estimation requires equal cue counts of at least two');
  const points=a.map((c,i)=>({x:c.start,y:b[i].start}));
  const mean=k=>points.reduce((sum,p)=>sum+p[k],0)/points.length;
  const x=mean('x'),y=mean('y'),variance=points.reduce((sum,p)=>sum+(p.x-x)**2,0);
  if(!variance)throw Error('Reference timestamps must differ');
  const scale=points.reduce((sum,p)=>sum+(p.x-x)*(p.y-y),0)/variance;
  const offsetMs=y-scale*x;
  const residualMs=Math.sqrt(points.reduce((sum,p)=>sum+(p.y-(scale*p.x+offsetMs))**2,0)/points.length);
  return {scale,offsetMs,residualMs,method:'Linear fit of cue starts by index. Review cue correspondence before applying.'};
}
export function inspectPackage(input){
  if(!Array.isArray(input?.tracks)||!input.tracks.length||input.tracks.length>12)throw Error('Provide 1–12 tracks');
  const seen=new Set(),tracks=input.tracks.map(t=>{if(!t||typeof t.language!=='string'||!/^[a-zA-Z0-9-]{2,35}$/.test(t.language)||seen.has(t.language.toLowerCase()))throw Error('Invalid or duplicate language');seen.add(t.language.toLowerCase());return {language:t.language,filename:t.filename||null,...auditTrack(t.text,input.thresholds)}});
  const comparisons=input.tracks.slice(1).map(t=>({language:t.language,...compareTracks(input.tracks[0].text,t.text,input.tolerance??250)}));
  const expected=input.expectedLanguages??[];if(!Array.isArray(expected)||expected.length>50||expected.some(x=>typeof x!=='string'))throw Error('Invalid expected languages');
  const missingLanguages=expected.filter(x=>!seen.has(x.toLowerCase()));
  const assets=input.assets??[],required=input.requiredAssets??[];
  if(!Array.isArray(assets)||!Array.isArray(required)||assets.length>100||required.length>100||[...assets,...required].some(x=>typeof x!=='string'))throw Error('Invalid asset lists');
  const alignments=input.tracks.slice(1).map(t=>({language:t.language,...alignTracks(input.tracks[0].text,t.text)}));
  return {version:1,tracks,comparisons,alignments,missingLanguages,missingAssets:required.filter(x=>!assets.includes(x)),ready:tracks.every(t=>t.valid)&&!missingLanguages.length&&required.every(x=>assets.includes(x))&&!comparisons.some(c=>c.differences.length)};
}
export function deliveryReport(input){
  const report=inspectPackage(input);
  const normalized=input.tracks.map(t=>({language:t.language,text:render(parseTrack(t.text),'vtt')}));
  const rows=[['language','cue','code','severity'],...report.tracks.flatMap(t=>t.findings.map(f=>[t.language,f.cue,f.code,f.severity]))];
  const csv=rows.map(row=>row.map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(',')).join('\n');
  return {report,normalizedWebVtt:normalized,findingsCsv:csv};
}
