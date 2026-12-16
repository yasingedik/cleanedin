// In a scrolled cross-origin frame a browser can retarget the compatibility
// click even when both touch events hit the same switch. Keep the normal
// click handler as the single activation path, including keyboard input.
export function bindEmbeddedSwitchTaps(signal: AbortSignal) {
  let tap: { button: HTMLButtonElement; start: Touch } | undefined;
  const reset = () => {
    tap = undefined;
  };
  const passive = { signal, passive: true };
  document.addEventListener(
    'touchstart',
    (event) => {
      reset();
      const button =
        event.target instanceof Element ? event.target.closest<HTMLButtonElement>('button[data-action-switch]') : null;
      if (button && event.touches.length === 1) tap = { button, start: event.touches[0] };
    },
    passive
  );
  document.addEventListener('touchcancel', reset, passive);
  document.addEventListener(
    'touchmove',
    (event) => {
      if (!tap) return;
      const point = event.touches[0];
      if (!point || Math.hypot(point.clientX - tap.start.clientX, point.clientY - tap.start.clientY) > 10) reset();
    },
    passive
  );
  document.addEventListener(
    'touchend',
    (event) => {
      const candidate = tap;
      reset();
      if (!candidate || !event.cancelable || event.defaultPrevented || event.touches.length) return;
      const { button, start } = candidate;
      const end = event.changedTouches[0];
      if (!end || end.identifier !== start.identifier) return;
      if (!button.contains(document.elementFromPoint(end.clientX, end.clientY))) return;
      event.preventDefault();
      button.click();
    },
    { signal, passive: false }
  );
}
