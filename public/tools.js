const encodeFile=file=>new Promise((resolve,reject)=>{
 if(!file||file.size>16777216)return reject(Error('請選擇 16 MB 內的檔案'))
 const reader=new FileReader()
 reader.onload=()=>resolve(reader.result.split(',')[1])
 reader.onerror=()=>reject(Error('無法讀取'))
 reader.readAsDataURL(file)
})
document.querySelector('#subtitle').onchange=async e=>{const f=e.target.files[0];if(f&&f.size<=750000)$('#manual').value=await f.text();else toast('請選擇小於 750 KB 的字幕')}
function tool(panel,title,html){
 panel.insertAdjacentHTML('beforeend',`<details class="box extra"><summary>${title}</summary><div>${html}</div></details>`)
 return panel.lastElementChild.lastElementChild
}
function bind(box,action){
 box.onclick=async e=>{
 const b=e.target.closest('button')
 if(!b||b.disabled)return
 b.disabled=true
 try{await action(b)}catch(err){toast(err.message)}finally{b.disabled=false}
 }
}
function extensions(panel,data,can){
 const id=data.course.id
if(can)analytics(panel,id)
 if(can){
 const box=tool(panel,'上傳教學影片',`<label>影片名稱<input maxlength="149"></label><label>MP4 或 WebM，最多 16 MB<input type="file" accept="video/mp4,video/webm"></label><label>SRT 或 VTT 字幕<input type="file" accept=".srt,.vtt"></label><button class="solid">上傳並建立索引</button>`)
 bind(box,async()=>{
 const [title,file,caps]=box.querySelectorAll('input')
 if(!caps.files.length||caps.files[0].size>750000)throw Error('請提供字幕')
 await post('/media/'+id,{title:title.value,file:await encodeFile(file.files[0]),caption:await caps.files[0].text()})
 if(campus.id===id)await campus.open(id)
 toast('已新增影片，可至教材與助教設定章節')
 })
 }
}
async function enterPlatform(){
 await show("home")
 const match=location.hash.match(/^#lesson=([a-f0-9-]{36})\/([\w-]{11})\/(\d+(?:\.\d+)?)$/)
 if(!match)return
 history.replaceState(null,"","/")
 await campus.open(match[1],"media")
 $("#vsel").value=match[2]
 if($("#vsel").value)await studio.pick(Number(match[3]))
}
function analytics(panel,id){
 const box=tool(panel,'學習難點與熱門提問','<p>近 30 天最新 500 筆學生同意分享的提問，依命中教材與相似字詞分群。次數僅供參考。</p><button class="solid">查看排行</button><button>AI 教學建議</button><button>匯出 CSV</button><div></div>')
 bind(box,async b=>{
 const advice=b===box.children[2]
 const r=await post('/insights/'+id,{advice})
 box.lastChild.innerHTML=r.list.map(g=>'<p>'+esc(g.topic)+' · '+esc(g.question)+'　'+g.count+' 次</p><progress max="'+r.list[0].count+'" value="'+g.count+'"></progress>').join('')||'尚無已分享的問題'
 if(advice&&r.list.length)box.lastChild.insertAdjacentHTML('afterbegin','<p class="prose">'+esc(r.advice||'尚未取得 Gemini 建議')+'</p>')
 if(b===box.children[3]){
 const a=document.createElement('a')
 const csv=[['教材','問題','次數'],...r.list.map(g=>[g.topic,g.question,g.count])].map(row=>row.map(x=>'"'+(/^[\s]*[=+@-]/.test(x)?"'":"")+String(x).replaceAll('"','""')+'"').join(',')).join('\r\n')
 a.href=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv'}));a.download='提問統計.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)
 }
 })
}
