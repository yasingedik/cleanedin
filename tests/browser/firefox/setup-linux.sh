#!/usr/bin/env bash
# Install only into an isolated CI runner directory. Never replace system Firefox.
set -euo pipefail
case "$1" in
  minimum) version=128.0 ;;
  esr|stable)
    key=LATEST_FIREFOX_VERSION
    if [[ "$1" == esr ]]; then key=FIREFOX_ESR; fi
    version=$(curl -fsS --retry 3 https://product-details.mozilla.org/1.0/firefox_versions.json |
      jq -er --arg key "$key" '.[$key]')
    ;;
  *) exit 1 ;;
esac
[[ "$version" =~ ^[0-9]+\.[0-9]+(\.[0-9]+)?(esr)?$ ]]
dir=$(mktemp -d "$RUNNER_TEMP/firefox.XXXXXXXX")
cd "$dir"
base="https://archive.mozilla.org/pub/firefox/releases/$version"
suffix=xz
if [[ "$version" == 128.0 ]]; then suffix=bz2; fi
archive="linux-x86_64/en-US/firefox-$version.tar.$suffix"
echo "Installing Firefox $version ($1)"
curl -fsSL --retry 3 "$base/SHA512SUMS" -o SHA512SUMS
digest=$(awk -v file="$archive" '$2 == file {print $1}' SHA512SUMS)
[[ "$digest" =~ ^[a-f0-9]{128}$ ]]
curl -fsSL --retry 3 "$base/$archive" -o browser.tar
printf '%s  browser.tar\n' "$digest" | sha512sum --check
tar -xf browser.tar
test -x firefox/firefox
{
  echo "FIREFOX_BINARY=$dir/firefox/firefox"
  echo "FIREFOX_RELEASE=$version"
  echo "FIREFOX_TARGET=$1"
} >> "$GITHUB_ENV"
