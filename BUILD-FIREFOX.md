# Rebuilding CleanedIn for Firefox

Extract the source archive into an empty directory. Use Linux with Node 24
and npm. The readiness report records the exact Node, zlib and WXT versions
and the package lock digest. Use the same versions to compare ZIP bytes.

```sh
npm ci
npm run build:firefox
sha256sum .output/cleanedin-firefox.zip
```

The install needs access to the npm registry. The build uses the locked
WXT toolchain and requires no account, API keys, signing keys or Git history.
Compare the hash with the Firefox entry in the readiness report. The candidate
renames the unsigned ZIP without modifying its contents.

WXT builds the content, background and popup entry points from entrypoints/
and src/. See manifest.json and wxt.config.ts for generated permissions,
the Firefox ID and the minimum version. The reviewer archive contains only
build inputs, the license and these instructions. Other package scripts
for tests, release and other browsers require the full repository.
