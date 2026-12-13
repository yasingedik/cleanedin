import type { PageStorage, StorageArea } from '../platform/contracts';

export const PANEL_LAYOUT_KEY = 'cleanedin:floating-panel-layout:v1';

// The renderer still consumes a synchronous preference port during #23.
// Only the initial migration reads page storage; writes go to extension local.
function sanitizeLayout(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 2048) return null;
  try {
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const source = parsed as Record<string, unknown>;
    const result: Record<string, boolean | number> = {};
    if (typeof source.undocked === 'boolean') result.undocked = source.undocked;
    for (const key of ['left', 'top', 'width', 'height']) {
      const number = source[key];
      if (typeof number === 'number' && Number.isFinite(number)) result[key] = number;
    }
    return Object.keys(result).length ? JSON.stringify(result) : null;
  } catch {
    return null;
  }
}

export async function loadPanelPreferences(
  local: StorageArea,
  legacy: Pick<PageStorage, 'getItem'>,
  onError: (error: unknown) => void
): Promise<PageStorage> {
  const initial = (await local.get([PANEL_LAYOUT_KEY]))[PANEL_LAYOUT_KEY];
  let persisted = sanitizeLayout(initial);
  // Some storage implementations include missing keys with value undefined.
  // A stored empty object marks a completed migration with no usable layout.
  if (initial === undefined) {
    const candidate = sanitizeLayout(legacy.getItem(PANEL_LAYOUT_KEY));
    const latest = (await local.get([PANEL_LAYOUT_KEY]))[PANEL_LAYOUT_KEY];
    if (latest !== undefined) {
      persisted = sanitizeLayout(latest);
    } else {
      await local.set({ [PANEL_LAYOUT_KEY]: candidate ?? '{}' });
      persisted = candidate;
    }
  }

  let cached = persisted;
  let revision = 0;
  let queue = Promise.resolve();
  return {
    getItem(key) {
      return key === PANEL_LAYOUT_KEY ? cached : null;
    },
    setItem(key, value) {
      if (key !== PANEL_LAYOUT_KEY) throw new Error('Unknown panel preference');
      const next = sanitizeLayout(value);
      if (next === null) throw new Error('Invalid panel geometry');
      cached = next;
      const attempt = ++revision;
      queue = queue.then(async () => {
        try {
          await local.set({ [PANEL_LAYOUT_KEY]: next });
          persisted = next;
        } catch (error) {
          if (attempt === revision) cached = persisted;
          onError(error);
        }
      });
    }
  };
}
