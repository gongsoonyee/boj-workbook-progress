#!/usr/bin/env bash
# 브라우저별 배포용 zip 생성
#   dist/boj-workbook-progress-chromium-v<ver>.zip  → Chrome 웹 스토어, 네이버 웨일 스토어
#   dist/boj-workbook-progress-firefox-v<ver>.zip   → Firefox Add-ons (AMO)
set -euo pipefail

cd "$(dirname "$0")/.."
ROOT="$(pwd)"
FILES=(content.js styles.css popup.html popup.js icons/icon16.png icons/icon32.png icons/icon48.png icons/icon128.png)

VERSION="$(python3 -c 'import json;print(json.load(open("manifest.json"))["version"])')"
DIST="$ROOT/dist"
mkdir -p "$DIST"

build() {
  local target="$1"
  local out="$DIST/boj-workbook-progress-$target-v$VERSION.zip"
  local tmp
  tmp="$(mktemp -d)"
  trap 'rm -rf "$tmp"' RETURN

  mkdir -p "$tmp/icons"
  for f in "${FILES[@]}"; do cp "$f" "$tmp/$f"; done

  python3 - "$target" "$tmp/manifest.json" <<'PY'
import json, sys
target, out = sys.argv[1], sys.argv[2]
m = json.load(open("manifest.json", encoding="utf-8"))
if target == "firefox":
    m["browser_specific_settings"] = {
        "gecko": {
            "id": "boj-workbook-progress@gongsoonyee.github.io",
            "strict_min_version": "140.0",
            # AMO 필수: 수집·전송하는 데이터 없음
            "data_collection_permissions": {"required": ["none"]},
        }
    }
json.dump(m, open(out, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
PY

  rm -f "$out"
  (cd "$tmp" && zip -qr -X "$out" manifest.json "${FILES[@]}")
  echo "built: dist/$(basename "$out")"
}

build chromium
build firefox
