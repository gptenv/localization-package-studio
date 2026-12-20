import test from 'node:test';
import assert from 'node:assert/strict';
import worker from './worker.mjs';
import {parseTrack,render,retime,auditTrack,compareTracks,inspectPackage,deliveryReport,alignTracks,estimateTiming} from './core.mjs';
const s='1\n00:00:01,000 --> 00:00:03,000\nHello world';
const v='WEBVTT\n\n00:01.000 --> 00:03.000\nBonjour';
test('parse and convert SRT and short WebVTT timestamps',()=>{assert.equal(parseTrack(v)[0].start,1000);assert.equal(parseTrack(render(parseTrack(s),'vtt'))[0].end,3000)});
test('retime validates negative times and applies scale',()=>{assert.equal(parseTrack(retime(s,{offset:500,scale:2}).text)[0].start,2500);assert.throws(()=>retime(s,{offset:-2000}))});
test('audit detects overlapping and fast cues',()=>{const t=s+'\n\n2\n00:00:02,000 --> 00:00:02,100\nThis is a very long subtitle';const f=auditTrack(t).findings;assert.ok(f.some(x=>x.code==='overlap_or_out_of_order'));assert.ok(f.some(x=>x.code==='reading_speed'))});
test('comparison catches drift and missing cues',()=>{assert.equal(compareTracks(s,retime(s,{offset:500}).text).differences[0].code,'timing_difference');assert.equal(compareTracks(s,v).matched,1)});
test('package checks required assets and unique language',()=>{const p={tracks:[{language:'en',text:s},{language:'fr',text:v}],expectedLanguages:['en','de'],assets:['poster'],requiredAssets:['poster','video']};const r=inspectPackage(p);assert.deepEqual(r.missingLanguages,['de']);assert.deepEqual(r.missingAssets,['video']);assert.equal(r.ready,false);assert.throws(()=>inspectPackage({...p,tracks:[p.tracks[0],p.tracks[0]]}));assert.equal(deliveryReport(p).normalizedWebVtt.length,2)});
test('worker MCP and unpaid quote',async()=>{const req=(path,data)=>new Request('https://example.test'+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)});let r=await worker.fetch(req('/mcp',{jsonrpc:'2.0',id:1,method:'tools/list'}));assert.equal((await r.json()).result.tools.length,8);r=await worker.fetch(req('/v1/delivery-report',{tracks:[{language:'en',text:s}]}));assert.equal(r.status,402);assert.equal((await r.json()).accepts[0].amount,'3000000')});

test('temporal alignment handles split cues and timing fit',()=>{const a='1\n00:00:01,000 --> 00:00:03,000\nA\n\n2\n00:00:04,000 --> 00:00:06,000\nB';const b=retime(a,{offset:500,scale:2}).text;const fit=estimateTiming(a,b);assert.equal(fit.scale,2);assert.equal(fit.offsetMs,500);const split='1\n00:00:01,000 --> 00:00:02,000\nA\n\n2\n00:00:02,000 --> 00:00:03,000\nB';assert.equal(alignTracks(a,split).pairs[0].candidateCues.length,2)});
