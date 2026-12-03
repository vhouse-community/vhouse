#!/usr/bin/env bash
set -euo pipefail

web_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
backend_dir=${VHOUSE_BACKEND_DIR:-"$(dirname -- "$web_dir")/vhouse-backend"}
if [[ ! -f "$backend_dir/docker-compose.dev.yml" ]]; then
  echo "Backend checkout missing: $backend_dir (set VHOUSE_BACKEND_DIR)." >&2
  exit 1
fi
backend=(docker compose --project-directory "$backend_dir" -f "$backend_dir/docker-compose.dev.yml")
web=(docker compose --project-directory "$web_dir" -f "$web_dir/docker-compose.dev.yml")
case "${1:-up}" in
  up)
    "${backend[@]}" up --build -d --wait --wait-timeout 180
    "${web[@]}" up --build -d --wait --wait-timeout 240
    # Verify the same-origin proxy, not just each process in isolation.
    "${web[@]}" exec -T web node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>{if(!r.ok)throw Error('API proxy returned '+r.status);console.log('Frontend → API → PostgreSQL: ready')}).catch(e=>{console.error(e.message);process.exit(1)})"
    echo "Open http://localhost:${WEB_PORT:-3100}"
    ;;
  down)
    "${web[@]}" down
    "${backend[@]}" down
    ;;
  status)
    "${backend[@]}" ps
    "${web[@]}" ps
    ;;
  *) echo "Usage: $0 [up|down|status]" >&2; exit 2 ;;
esac
