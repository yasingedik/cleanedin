import { heightMessage } from '../ui/panel-message';

// Only the production panel parent needs the intrinsic content height.
// Measuring the document scrollHeight would prevent a section from shrinking.
export function reportPanelSize(signal: AbortSignal) {
  const content = document.querySelector<HTMLElement>('.popup');
  if (!content) return;
  let lastHeight = 0;
  const report = () => {
    if (signal.aborted) return;
    const message = heightMessage(content.getBoundingClientRect().height);
    if (message.height < 1 || message.height === lastHeight) return;
    lastHeight = message.height;
    window.parent.postMessage(message, 'https://www.linkedin.com');
  };
  report();
  window.addEventListener('resize', report, { signal });
  if (typeof ResizeObserver === 'function') {
    const observer = new ResizeObserver(report);
    observer.observe(content);
    signal.addEventListener('abort', () => observer.disconnect(), { once: true });
  } else {
    content.addEventListener('toggle', report, { capture: true, signal });
  }
}
