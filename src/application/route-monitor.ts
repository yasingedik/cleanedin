export interface RouteListener {
  change(url: URL | null): void;
  resume(): void;
}

// Fragment jumps and state-only history changes keep the current feed.
export function routeKey(url: URL | Location): string {
  return url.pathname + url.search;
}

export function monitorRoutes(listener: RouteListener): () => void {
  const events = new AbortController();
  const { signal } = events;
  let activeKey: string | undefined;
  let timer: number | undefined;
  let suspended = false;

  function check(): boolean {
    if (suspended || signal.aborted) return false;
    const key = routeKey(window.location);
    if (activeKey === key) return false;
    activeKey = key;
    listener.change(new URL(window.location.href));
    return true;
  }

  function pause() {
    if (timer !== undefined) window.clearInterval(timer);
    timer = undefined;
  }

  function syncPolling() {
    if (document.hidden || suspended || signal.aborted) pause();
    else if (timer === undefined) {
      // Covers page-world push/replace in hosts without Navigation events.
      // The steady-state check reads only the URL, never the DOM or storage.
      timer = window.setInterval(check, 500);
    }
  }

  function resume() {
    if (suspended) return;
    syncPolling();
    if (!check() && !document.hidden) listener.resume();
  }

  function stop() {
    pause();
    events.abort();
  }

  const navigation = (window as Window & { navigation?: EventTarget }).navigation;
  navigation?.addEventListener('currententrychange', check, { signal });
  window.addEventListener('popstate', check, { signal });
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) pause();
      else resume();
    },
    { signal }
  );
  document.addEventListener('resume', resume, { signal });
  window.addEventListener(
    'pagehide',
    (event) => {
      if (suspended) return;
      suspended = true;
      pause();
      activeKey = undefined;
      listener.change(null);
      if (!event.persisted) stop();
    },
    { signal }
  );
  window.addEventListener(
    'pageshow',
    (event) => {
      suspended = false;
      syncPolling();
      if (!check() && event.persisted) listener.resume();
    },
    { signal }
  );

  check();
  syncPolling();
  return stop;
}
