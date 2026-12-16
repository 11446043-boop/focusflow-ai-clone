#!/usr/bin/env bash
# 僅建立本次驗收專用的無外網容器，密碼不寫入磁碟。
set -euo pipefail
db=ff-db-$(openssl rand -hex 6)
app=ff-web-$(openssl rand -hex 6)
export POSTGRES_PASSWORD=$(openssl rand -hex 24)
export POSTGRES_DB=focusflow_showcase
export SHOWCASE_DATABASE_URL="postgresql://postgres:${POSTGRES_PASSWORD}@127.0.0.1:5432/$POSTGRES_DB"
for key in SHOWCASE_GATE SHOWCASE_STUDENT SHOWCASE_TEACHER SHOWCASE_ADMIN JWT_SECRET;do
 export "$key=$(openssl rand -hex 24)"
done
docker run -d --rm --network none --tmpfs /var/lib/postgresql/data -e POSTGRES_PASSWORD -e POSTGRES_DB --name "$db" pgvector/pgvector:pg16 >/dev/null
trap 'docker stop -t 2 "$app" "$db" >/dev/null 2>&1 || true' EXIT
sql(){ docker exec "$db" psql -U postgres -d "$POSTGRES_DB" -At -v ON_ERROR_STOP=1 -c "$1"; }
for i in {1..60}; do docker exec "$db" pg_isready -h 127.0.0.1 -U postgres >/dev/null && break; sleep 1;done
tls=()
if [[ ${TEST_TLS:-0} == 1 ]]; then
 # 在無外網的臨時資料庫產生一次性憑證，只有公開憑證交給測試站。
 docker exec -u postgres "$db" sh -ec '
 cd "$PGDATA"
 umask 077
 openssl req -x509 -newkey rsa:2048 -nodes -days 1 -keyout server.key -out server.crt -subj /CN=localhost -addext "subjectAltName=IP:127.0.0.1" 2>/dev/null
 sed -i "1i hostssl all all 127.0.0.1/32 scram-sha-256" pg_hba.conf
 '
 sql 'ALTER SYSTEM SET ssl=on'
 sql 'SELECT pg_reload_conf()'
 cert=$(mktemp)
 trap 'docker stop -t 2 "$app" "$db" >/dev/null 2>&1 || true; unlink "$cert"' EXIT
 docker exec "$db" sh -c 'cat "$PGDATA/server.crt"' > "$cert"
 chmod 644 "$cert"
 tls=(-v "$cert:/tmp/pg.crt:ro" -e NODE_EXTRA_CA_CERTS=/tmp/pg.crt)
 export SHOWCASE_DATABASE_URL="${SHOWCASE_DATABASE_URL}?sslmode=require&channel_binding=require"
fi
launch(){
 docker run -d --rm --name "$app" --network "container:$db" --memory 512m --cpus 0.5 -e DEMO_LOGIN=false -e JWT_SECRET -e SHOWCASE_DATABASE_URL -e SHOWCASE_GATE "${tls[@]}" "$@" ff-protected:1.4 node protected.js >/dev/null
 for i in {1..50}; do
 if docker exec "$app" node -e 'fetch("http://127.0.0.1:3000/api/health").then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))' 2>/dev/null; then return; fi
 docker logs "$app" > /dev/null || return 1
 sleep 1
 done
 docker logs "$app"; return 1
}
launch -e SHOWCASE_ADMIN -e SHOWCASE_STUDENT -e SHOWCASE_TEACHER
sql "select version();select extversion from pg_extension where extname='vector';select 1-('[1,0]'::vector <=> '[1,0]'::vector);select count(*) from ff_migrations;"
docker exec -i "$app" node --input-type=module <<'JS'
import assert from "node:assert/strict"
const base='http://127.0.0.1:3000',authorization='Basic '+Buffer.from('focusflow:'+process.env.SHOWCASE_GATE).toString('base64')
const headers={authorization,'content-type':'application/json','X-FocusFlow':'1'}
const get=(p,cookie='')=>fetch(base+p,{headers:{...headers,cookie}})
const post=(p,data={},cookie='')=>fetch(base+p,{method:'POST',headers:{...headers,cookie},body:JSON.stringify(data)})
assert.equal((await fetch(base)).status,200)
assert.equal((await get('/')).status,200)
assert.equal((await get('/api/courses')).status,401)
assert.equal((await post('/api/register')).status,403)
assert.equal((await fetch(base+'/line/webhook',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})).status,403)
for (const [login,role] of [['s01','student'],['t01','teacher'],['a01','admin']]){
 const r=await post(role==='admin'?'/api/admin/login':'/api/login',{login,password:process.env['SHOWCASE_'+role.toUpperCase()]})
 assert.equal(r.status,200)
 const session=r.headers.get('set-cookie')
 assert.ok(['Secure','HttpOnly','SameSite=Strict'].every(x=>session.includes(x)))
 const c=session.split(';')[0]
 assert.equal((await (await get('/api/me',c)).json()).role,role)
 assert.equal((await get('/api/admin/services',c)).status,role==='admin'?200:403)
 const {list}=await (await get('/api/courses',c)).json()
 const id=list.find(v=>v.code==='IM301').id
 assert.equal((await get('/api/videos/labvideo000/sample?course='+id,c)).status,200)
 if(role==='teacher'){
 const r=await post('/api/reel/'+id,{topic:'主鍵',script:'主鍵不能重複。'},c)
 assert.equal(r.status,200)
 console.log('成片大小',(await r.arrayBuffer()).byteLength)
 }
 console.log(role,'驗收通過')
}
JS
docker exec "$app" node -v
docker exec "$app" ffmpeg -version |head -1 || true
docker exec "$app" grep -E 'VmHWM|VmRSS' /proc/1/status
before=$(sql "select string_agg(id::text,',' order by code) from ff_users")
docker stop -t 2 "$app" >/dev/null
app=ff-web-$(openssl rand -hex 6)
launch
test "$(sql "select string_agg(id::text,',' order by code) from ff_users")" = "$before"
test "$(sql 'select count(*) from ff_users')" = 3
test "$(sql 'select count(*) from ff_courses')" = 4
echo 重啟保留三角色與四門課程
