#!/usr/bin/env bash
# Start a local single-node replica set for LOCAL_MODE / in-container testing.
# Change streams work on a single-node replica set; vector search is shimmed in code.
# Works on: macOS with mongod on PATH (brew install mongodb-community), or
# Linux (downloads the mongod tarball over HTTPS on first run).
set -euo pipefail

PORT="${LOCAL_MONGO_PORT:-27717}"
DBPATH="${LOCAL_MONGO_DBPATH:-.local-mongo/data}"
LOGPATH="${LOCAL_MONGO_DBPATH:-.local-mongo}/mongod.log"
CACHE="${XDG_CACHE_HOME:-$HOME/.cache}/redial-mongo"

find_mongod() {
  if [ -n "${MONGOD_BIN:-}" ] && [ -x "$MONGOD_BIN" ]; then echo "$MONGOD_BIN"; return; fi
  if command -v mongod >/dev/null 2>&1; then command -v mongod; return; fi
  local cached
  cached=$(ls "$CACHE"/mongodb-*/bin/mongod 2>/dev/null | head -1 || true)
  if [ -n "$cached" ]; then echo "$cached"; return; fi
  if [ "$(uname -s)" != "Linux" ]; then
    echo "ERROR: mongod not found. On macOS: brew tap mongodb/brew && brew install mongodb-community" >&2
    exit 1
  fi
  mkdir -p "$CACHE"
  # Try several known-good tarballs (first match wins)
  for v in ubuntu2404-8.0.12 ubuntu2404-8.0.9 ubuntu2404-8.0.5 ubuntu2204-8.0.12 ubuntu2204-7.0.14; do
    url="https://fastdl.mongodb.org/linux/mongodb-linux-x86_64-${v}.tgz"
    echo "trying $url" >&2
    if curl -fsSL --retry 2 -o "$CACHE/mongo.tgz" "$url"; then
      tar -xzf "$CACHE/mongo.tgz" -C "$CACHE"
      rm -f "$CACHE/mongo.tgz"
      ls "$CACHE"/mongodb-*/bin/mongod | head -1
      return
    fi
  done
  echo "ERROR: could not download mongod" >&2
  exit 1
}

MONGOD=$(find_mongod)
mkdir -p "$DBPATH"

if [ -f "$DBPATH/../mongod.pid" ] && kill -0 "$(cat "$DBPATH/../mongod.pid")" 2>/dev/null; then
  echo "mongod already running (pid $(cat "$DBPATH/../mongod.pid"), port $PORT)"
else
  "$MONGOD" --replSet rs0 --port "$PORT" --dbpath "$DBPATH" --bind_ip 127.0.0.1 \
    --fork --logpath "$LOGPATH" --pidfilepath "$(cd "$(dirname "$DBPATH")" && pwd)/mongod.pid"
  echo "mongod started on 127.0.0.1:$PORT (log: $LOGPATH)"
fi

# Initiate the replica set if needed (single node)
npx tsx scripts/rs-init.ts
echo "local replica set ready: mongodb://127.0.0.1:$PORT/?directConnection=true"
