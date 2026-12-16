import { expect, it, vi } from 'vitest';
import { bindEmbeddedSwitchTaps } from '../../../src/popup/embedded-taps';

it('activates only a completed single tap and leaves swipes, cancellation, pinch and keyboard alone', () => {
  const lifetime = new AbortController();
  const button = document.createElement('button');
  button.dataset.actionSwitch = '1';
  document.body.append(button);
  const clicked = vi.fn();
  button.addEventListener('click', clicked);
  const original = Object.getOwnPropertyDescriptor(document, 'elementFromPoint');
  const hit = vi.fn().mockReturnValue(button);
  Object.defineProperty(document, 'elementFromPoint', { value: hit, configurable: true });
  const point = { identifier: 1, clientX: 10, clientY: 10 };
  function touch(type: string, touches: (typeof point)[] = [point]) {
    return button.dispatchEvent(
      Object.assign(new Event('touch' + type, { bubbles: true, cancelable: true }), {
        touches,
        changedTouches: [point]
      })
    );
  }
  try {
    bindEmbeddedSwitchTaps(lifetime.signal);
    touch('start');
    touch('move', [{ ...point, clientY: 70 }]);
    expect(touch('end', [])).toBe(true);
    touch('start');
    touch('cancel', []);
    touch('end', []);
    touch('start');
    touch('start', [point, { ...point, identifier: 2 }]);
    touch('end', []);
    touch('start');
    hit.mockReturnValueOnce(null);
    touch('end', []);
    expect(clicked).not.toHaveBeenCalled();
    touch('start');
    expect(touch('end', [])).toBe(false);
    expect(clicked).toHaveBeenCalledTimes(1);
    button.click();
    expect(clicked).toHaveBeenCalledTimes(2);
    lifetime.abort();
    touch('start');
    touch('end', []);
    expect(clicked).toHaveBeenCalledTimes(2);
  } finally {
    lifetime.abort();
    button.remove();
    if (original) Object.defineProperty(document, 'elementFromPoint', original);
    else Reflect.deleteProperty(document, 'elementFromPoint');
  }
});
