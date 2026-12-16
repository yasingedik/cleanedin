import { defineConfig } from 'wxt';
import manifest from './manifest.json';

export default defineConfig({
  manifestVersion: 3,
  manifest: ({ browser }) => ({
    ...manifest,
    ...(browser === 'firefox' && {
      browser_specific_settings: {
        gecko: {
          id: 'cleanedin@yasingedik.github.io',
          strict_min_version: '128.0',
          data_collection_permissions: { required: ['none'] }
        }
      }
    })
  }),
  hooks: {
    'entrypoints:resolved'(wxt, entries) {
      // 0.1.x used a module worker at background.js. Give the new classic
      // settings writer its own URL so upgrades cannot reuse that registration.
      if (wxt.config.browser !== 'chrome') return;
      const writer = entries.find(entry => entry.type === 'background');
      if (writer) writer.name = 'settings-worker';
    },
    'build:manifestGenerated'(wxt, generated) {
      if (wxt.config.browser !== 'safari') return;
      // WXT defaults to a worker for non-Firefox MV3. Reuse its emitted
      // classic bundle as an MV3 event page. Apple's packager rejects the
      // redundant MV2 persistent key.
      const entry = generated.background;
      if (!entry || !('service_worker' in entry) || entry.type === 'module') {
        throw new Error('Expected a classic Safari background entry');
      }
      generated.background = { scripts: [entry.service_worker] };
    }
  },
  zip: { zipSources: false, artifactTemplate: 'cleanedin-{{browser}}.zip' },
  imports: false,
  webExt: { disabled: true },
  vite: () => ({
    build: { target: ['chrome128', 'edge128', 'firefox128', 'safari18'] }
  })
});
