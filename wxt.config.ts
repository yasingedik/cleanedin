import { defineConfig } from 'wxt';
import manifest from './manifest.json';

export default defineConfig({
  manifestVersion: 3,
  manifest,
  imports: false,
  webExt: { disabled: true },
  vite: () => ({
    build: { target: ['chrome128', 'edge128', 'firefox128', 'safari18'] }
  })
});
