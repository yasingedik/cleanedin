const MAX_HEIGHT = 8192;

export function heightMessage(height: number) {
  return {
    source: 'cleanedin-popup',
    type: 'popup-height',
    height: Math.min(MAX_HEIGHT, Math.ceil(height))
  } as const;
}

export function readPanelHeight(event: MessageEvent, frame: HTMLIFrameElement, popupUrl: string): number | null {
  const url = new URL(popupUrl);
  // Extension schemes may serialize URL.origin as "null" outside the browser.
  if (
    !url.host ||
    event.origin !== url.protocol + '//' + url.host ||
    !frame.contentWindow ||
    event.source !== frame.contentWindow ||
    frame.src !== url.href
  )
    return null;
  const data: unknown = event.data;
  if (
    !data ||
    typeof data !== 'object' ||
    Array.isArray(data) ||
    Object.keys(data).length !== 3 ||
    !Object.hasOwn(data, 'source') ||
    !Object.hasOwn(data, 'type') ||
    !Object.hasOwn(data, 'height')
  )
    return null;
  const { source, type, height } = data as Record<string, unknown>;
  if (
    source !== 'cleanedin-popup' ||
    type !== 'popup-height' ||
    typeof height !== 'number' ||
    !Number.isInteger(height) ||
    height < 1 ||
    height > MAX_HEIGHT
  )
    return null;
  return height;
}
