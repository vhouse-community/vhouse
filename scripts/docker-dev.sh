#!/usr/bin/env bash
set -euo pipefail

web_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
dev=(docker compose --project-directory "$web_dir" -f "$web_dir/docker-compose.dev.yml")
case "${1:-up}" in
  up)
    "${dev[@]}" up --build -d --wait --wait-timeout 300
    # Verify the same-origin proxy, not just each process in isolation.
    "${dev[@]}" exec -T web node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>{if(!r.ok)throw Error('API proxy returned '+r.status);console.log('Frontend → vhouse API → PostgreSQL: ready')}).catch(e=>{console.error(e.message);process.exit(1)})"
    echo "Open http://localhost:${WEB_PORT:-3100}"
    ;;
  down)
    "${dev[@]}" down
    ;;
  status)
    "${dev[@]}" ps
    ;;
  *) echo "Usage: $0 [up|down|status]" >&2; exit 2 ;;
esac
