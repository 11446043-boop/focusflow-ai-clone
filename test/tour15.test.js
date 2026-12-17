import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { createTutor, mediaSeconds } from "../tour-ai.js";
import { createApp } from "../tour-app.js";
import { videoInfo } from "../tour-video.js";
const id = "M7lc1UVf-VE";
const fixture = {answer:"測試影音重點", observed:true, sources:[{timestamp:"06:22",text:"觀察到的示例"}]};
const response = result => Response.json({candidates:[{finishReason:"STOP",content:{parts:[{text:JSON.stringify(result)}]}}]});
function opts(t, request) {
  const directory = mkdtempSync(join(tmpdir(),"ff15-"));
  t.after(()=>rmSync(directory,{recursive:true,force:true}));
  return {directory, env:{GEMINI_API_KEY:"test-only",GEMINI_MODEL:"gemini-3.1-flash-lite"},request};
}
const direct = {scope:"current",task:"ask",question:"這部影片說了什麼？",video:2,youtube:{id,title:"新影片"}};
test("五種新影片任務提供真正 YouTube 影音 Part，完全不傳內建字幕", async t => {
  const requests=[];
  const tutor=createTutor(opts(t,async (url,o)=>{
    requests.push(JSON.parse(o.body));
    assert.match(url,/gemini-3\.1-flash-lite:generateContent$/);
    assert.equal(o.headers["x-goog-api-key"],"test-only");
    return response(fixture);
  }));
  for(const [i,task] of ["ask","summary","analysis","locate","script"].entries()) {
    const result=await tutor.run({...direct,task},"person"+i);
    assert.equal(result.evidence,"youtube-estimate");
    assert.deepEqual(result.sources,[{i:2,t:382,title:"新影片",text:"觀察到的示例"}]);
  }
  for(const r of requests) {
    assert.equal(r.contents[0].parts[0].fileData.fileUri,"https://www.youtube.com/watch?v="+id);
    assert.doesNotMatch(JSON.stringify(r),/主鍵|姓名可能重複|subtitles/);
    assert.match(r.systemInstruction.parts[0].text,/不得猜測/);
  }
});
test("本片字幕問答、摘要、腳本和定位皆只使用指定新增片",async t=>{
  const tutor=createTutor(opts(t,async (_,o)=>{
    const payload=JSON.parse(o.body);
    const prompt=JSON.parse(payload.contents[0].parts[0].text);
    assert.deepEqual(prompt.subtitles,[{id:0,title:"新增教材",t:21,text:"觀察星空"}]);
    return response({answer:"星空",sources:[0]});
  }));
  for(const [i,task] of ["ask","summary","analysis","locate","script"].entries()) {
    const r=await tutor.run({scope:"current",task,question:"如何觀察？",video:2,extra:[{title:"新增教材",cues:[{t:21,text:"觀察星空"}]}]},"p"+i);
    assert.deepEqual(r.sources,[{i:2,title:"新增教材",t:21,text:"觀察星空"}]);
  }
});
test("無影片證據、錯誤引用、不可讀影片、逾時或限額時拒絕用內建教材替代",async t=>{
  for(const [i,request] of [
    async()=>response({...fixture,observed:false}),
    async()=>response({...fixture,sources:[{timestamp:"6.22",text:"假位置"}]}),
    async()=>new Response("private",{status:403}),
    async()=>new Response("quota",{status:429}),
    async()=>{throw Error("network");}
  ].entries()) {
    const tutor=createTutor(opts(t,request));
    await assert.rejects(tutor.run(direct,"p"+i),e=>[422,429,503].includes(e.status)&&/字幕/.test(e.message));
  }
  const tutor=createTutor(opts(t,async()=>{assert.fail("should not call upstream");}));
  for(const invalid of [
    {...direct,youtube:{id:"https://evil.test",title:"x"}},
    {...direct,extra:[{title:"x",cues:[{t:0,text:"x"}]}]},
    {...direct,youtube:undefined},
    {...direct,scope:undefined},
  ]) await assert.rejects(tutor.run(invalid,"p"),{status:400});
});
test("只查 oEmbed，沒有授權不讀取字幕 API；錯誤仍可播放",async()=>{
  const calls=[];
  const info=await videoInfo(id,{env:{},videoRequest:async(url,o)=>{
    calls.push(url); assert.equal(o.headers,undefined);
    return Response.json({title:"真的標題",author_name:"頻道"});
  }});
  assert.equal(calls.length,1);
  assert.match(calls[0],/^https:\/\/www.youtube.com\/oembed\?/);
  assert.deepEqual(info,{title:"真的標題",author:"頻道",cues:[],captionStatus:"manual"});
  const fallback=await videoInfo(id,{env:{},videoRequest:async()=>{throw Error("failed");}});
  assert.equal(fallback.captionStatus,"manual");
  assert.equal(fallback.title,"");
});
test("公開授權白名單及官方 OAuth 路徑，自動下載 VTT 並保留時間；私密影片不下載",async()=>{
  for(const privacyStatus of ["public","private"]) {
    let count=0;
    const info=await videoInfo(id,{env:{TOUR_PUBLIC_CAPTION_IDS:id,TOUR_YOUTUBE_CAPTION_TOKEN:"test-token"},videoRequest:async(url,o)=>{
      count++;
      if(url.includes("/oembed")) return Response.json({title:"公開影片"});
      assert.equal(o.headers.Authorization,"Bearer test-token");
      if(url.includes("/videos?")) return Response.json({items:[{id,status:{privacyStatus}}]});
      if(url.includes("/captions?")) return Response.json({items:[{id:"caption123",snippet:{videoId:id,language:"zh-TW",status:"serving",isDraft:false}}]});
      assert.match(url,/\/captions\/caption123\?tfmt=vtt$/);
      return new Response("WEBVTT\n\n00:08.000 --> 00:10.000\n測試字幕");
    }});
    assert.equal(count,privacyStatus==="public"?4:2);
    assert.deepEqual(info.cues,privacyStatus==="public"?[{t:8,text:"測試字幕"}]:[]);
    assert.equal(info.captionStatus,privacyStatus==="public"?"official":"manual");
    assert.doesNotMatch(JSON.stringify(info),/test-token/);
  }
});
test("影片資訊路由保護來源、拒絕任意 ID、健康檢查 v1.6",async t=>{
  const server=createApp({env:{},videoRequest:async()=>Response.json({title:"Metadata"})}).listen(0,"127.0.0.1");
  t.after(()=>server.close()); await once(server,"listening");
  const base="http://127.0.0.1:"+server.address().port;
  assert.equal((await fetch(base+"/api/tour/video/"+id)).status,403);
  assert.equal((await fetch(base+"/api/tour/video/bad",{headers:{"x-focusflow":"tour"}})).status,400);
  const r=await fetch(base+"/api/tour/video/"+id,{headers:{"x-focusflow":"tour"}});
  assert.equal(r.status,200);assert.equal((await r.json()).title,"Metadata");
  assert.equal((await (await fetch(base+"/api/health")).json()).version,"1.7.0");
});

test("影音定位明確解析分鐘及小時，拒絕小數歧義",()=>{
  assert.equal(mediaSeconds("06:22"),382);
  assert.equal(mediaSeconds("01:02:03"),3723);
  assert.equal(mediaSeconds("00:00"),0);
  for(const bad of [6.22,"6.22","00:77","01:78:00",null]) assert.equal(mediaSeconds(bad),null);
});
