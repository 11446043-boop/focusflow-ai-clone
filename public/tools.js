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
