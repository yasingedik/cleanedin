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
  zip: { zipSources: false, artifactTemplate: 'cleanedin-{{browser}}.zip' },
  imports: false,
  webExt: { disabled: true },
  vite: () => ({
    build: { target: ['chrome128', 'edge128', 'firefox128', 'safari18'] }
  })
});
