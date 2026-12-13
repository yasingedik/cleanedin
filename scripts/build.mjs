import { build } from 'wxt';

// Only the production Chromium build feeds unpacked installs and store packaging.
// Leave development and other browser outputs in WXT's separate target directories.
await build({
  browser: 'chrome',
  manifestVersion: 3,
  outDir: 'dist',
  outDirTemplate: '.'
});
