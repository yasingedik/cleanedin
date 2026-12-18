#!/usr/bin/env bash
# Pinned desktop builds. Extract into a disposable runner directory.
set -euo pipefail
dir=$(mktemp -d "$RUNNER_TEMP/desktop.XXXXXXXX")
cd "$dir"
case "$1" in
  chrome)
    url=https://storage.googleapis.com/chrome-for-testing-public/128.0.6613.137/linux64/chrome-linux64.zip
    sha=c5d7da679f3a353ae4e4420ab113de06d4bd459152f5b17558390c02d9520566
    binary=chrome-linux64/chrome
    ;;
  edge)
    url=https://packages.microsoft.com/repos/edge/pool/main/m/microsoft-edge-stable/microsoft-edge-stable_128.0.2739.42-1_amd64.deb
    sha=0307595f6127b36fab8472d857479f62c5d8053b366b9ec7c86cf693e20331e4
    binary=opt/microsoft/msedge/msedge
    ;;
  chrome-159)
    url=https://storage.googleapis.com/chrome-for-testing-public/159.0.8154.112/linux64/chrome-linux64.zip
    sha=6b10f4a9d82f26bff4c2ad4884f3ff955245de7cd8c9ec0745eee485fdd2f4eb
    binary=chrome-linux64/chrome
    ;;
  edge-159)
    url=https://packages.microsoft.com/repos/edge/pool/main/m/microsoft-edge-stable/microsoft-edge-stable_159.0.4402.55-1_amd64.deb
    sha=8795ce60b8125b5d9c8d8a9a2e87553f9fee923de8231ff2eacba2f423f214bb
    binary=opt/microsoft/msedge/msedge
    ;;
  *) exit 1 ;;
esac
curl -fsSL --retry 3 "$url" -o browser
echo "$sha  browser" | sha256sum --check
if [[ "$1" == chrome* ]]; then
  unzip -q browser
else
  dpkg-deb --extract browser .
fi
test -x "$binary"
echo "CLEANEDIN_BROWSER_BINARY=$dir/$binary" >> "$GITHUB_ENV"
