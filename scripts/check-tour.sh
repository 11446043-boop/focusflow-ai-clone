#!/usr/bin/env bash
# 只執行本機映像檔，使用隨機替代值，不攜帶任何真實服務憑證。
set -euo pipefail
image=${1:-ff-preview:1.7}
id=
cleanup() {
  if [[ -n "$id" ]]; then docker logs "$id" || true; docker stop -t 2 "$id" >/dev/null || true; docker container rm "$id" >/dev/null; fi
}
trap cleanup EXIT
check() {
  local port="$1"
  shift
  id=$(docker run -d --cpus=0.1 --memory=512m -e PORT="$port" -e RENDER=true \
    -e GEMINI_API_KEY="$(openssl rand -hex 8)" -e TOUR_QUOTA_DATABASE_URL=invalid -e TOUR_CATALOG_DATABASE_URL=invalid \
    -e TOUR_URL=https://demo.example.invalid -e LINE_LOGIN_ID=123 -e LINE_LOGIN_SECRET="$(openssl rand -hex 8)" \
    -p "127.0.0.1::$port" "$image" "$@")
  local url="http://127.0.0.1:$(docker port "$id" "$port" | cut -d: -f2)"
  for i in {1..100}; do
    if curl --noproxy '*' -fs --max-time 1 "$url/api/health" | grep -q '"version":"1.7.0"';then break;fi
    sleep .1
  done
  curl --noproxy '*' -fsS --max-time 2 "$url/api/health" -w ' HTTP %{http_code} 健康檢查 %{time_total}s\n'
  curl --noproxy '*' -fsS --max-time 5 "$url/api/tour/status" | grep -q '"gemini":true'
  curl --noproxy '*' -fsS "$url/" | grep -q 'FocusFlow'
  curl --noproxy '*' -fsS "$url/catalog.js" >/dev/null
  test "$(curl --noproxy '*' -s -o /dev/null -w '%{http_code}' "$url/api/tour/catalog")" = 503
  curl --noproxy '*' -fsS "$url/youtube.js" >/dev/null
  curl --noproxy '*' -fsS --range 0-15 "$url/guides/ask.mp4" -o /dev/null -w '教學影片 %{http_code}\n'
  docker exec "$id" grep VmRSS /proc/1/status
  cleanup
  id=
}
check 10000
check 15732 node online.js
