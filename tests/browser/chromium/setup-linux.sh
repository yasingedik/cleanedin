#!/usr/bin/env bash
# Fixed desktop baselines only. Extract into a disposable runner directory.
set -euo pipefail
dir=$(mktemp -d "$RUNNER_TEMP/desktop-128.XXXXXXXX")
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
  *) exit 1 ;;
esac
curl -fsSL --retry 3 "$url" -o browser
echo "$sha  browser" | sha256sum --check
if [[ "$1" == chrome ]]; then
  unzip -q browser
else
  dpkg-deb --extract browser .
fi
test -x "$binary"
echo "CLEANEDIN_BROWSER_BINARY=$dir/$binary" >> "$GITHUB_ENV"
