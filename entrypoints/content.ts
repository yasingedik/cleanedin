import { defineContentScript } from 'wxt/utils/define-content-script';
import { startContent } from '../src/content';
import '../src/content/styles.css';

export default defineContentScript({
  matches: ['https://www.linkedin.com/*'],
  runAt: 'document_idle',
  registration: 'manifest',
  cssInjectionMode: 'manifest',
  main: startContent
});
