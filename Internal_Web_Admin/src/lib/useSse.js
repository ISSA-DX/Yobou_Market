// useSse — subscribe to the server's notification stream.
//
// Opens a single EventSource per call, listens for `event: notification`
// AND `event: catalog` frames, and exposes them via two hooks:
//   - useNotificationStream: per-user inbox pushes (notification rows).
//   - useCatalogStream: broadcast frames for "catalog changed" events
//     (product_created / product_updated / product_deleted / category_*).
//
// The same EventSource carries both channels (the server multiplexes them
// over one SSE connection). Reconnects automatically if the connection
// drops (EventSource's built-in retry).
//
// Usage:
//   useEffect(() => {
//     const off = useNotificationStream((note) => { ... });
//     const off2 = useCatalogStream((frame) => { ... });
//     return () => { off(); off2(); };
//   }, []);
//
// Returns an unsubscribe function. Safe to call with no token (becomes
// a no-op).
import { useEffect, useRef } from 'react';
import { api, getAccessToken, onAuthChange } from '../api';

const notificationSubscribers = new Set();
const catalogSubscribers = new Set();
const courierSubscribers = new Set();
let eventSource = null;
let reconnectTimer = null;
let retryMs = 3000;
// True once a stream has been open: a later `hello` means we were away
// (phone locked, tunnel, server restart) and may have missed changes.
let wasConnected = false;

function close() {
  if (eventSource) {
    try { eventSource.close(); } catch { /* ignore */ }
    eventSource = null;
  }
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
}

function dispatch(set, payload) {
  for (const fn of set) {
    try { fn(payload); } catch { /* ignore subscriber errors */ }
  }
}

function connect() {
  const token = getAccessToken();
  if (!token) return;
  close();
  const base = import.meta.env.VITE_API_BASE || '';
  // EventSource doesn't support custom headers — pass the token as a
  // query param instead. The server-side middleware reads it from the
  // query string when present.
  const url = `${base}/api/events?t=${encodeURIComponent(token)}`;
  let es;
  try {
    es = new EventSource(url, { withCredentials: true });
  } catch {
    scheduleReconnect();
    return;
  }
  eventSource = es;
  es.addEventListener('notification', (ev) => {
    try {
      dispatch(notificationSubscribers, JSON.parse(ev.data));
    } catch { /* malformed frame */ }
  });
  // Catalog broadcast (no DB row — pure SSE). Fires on product CRUD +
  // category CRUD so list pages can refetch without a round trip.
  es.addEventListener('catalog', (ev) => {
    try {
      dispatch(catalogSubscribers, JSON.parse(ev.data));
    } catch { /* malformed frame */ }
  });
  // Live courier GPS for the fleet map (no DB row) — see server/src/lib/tracking.js.
  es.addEventListener('courier', (ev) => {
    try {
      dispatch(courierSubscribers, JSON.parse(ev.data));
    } catch { /* malformed frame */ }
  });
  es.addEventListener('hello', () => {
    retryMs = 3000;
    // Frames sent while we were offline are gone, so ask every open
    // product page to reload once.
    if (wasConnected) dispatch(catalogSubscribers, { event: 'product_updated', resync: true });
    wasConnected = true;
  });
  es.onerror = () => {
    // EventSource auto-reconnects; we just track the state. If the
    // server dropped auth, close + reopen on next token change.
    if (es.readyState === EventSource.CLOSED) {
      scheduleReconnect();
    }
  };
}

function scheduleReconnect() {
  close();
  if (reconnectTimer) return;
  reconnectTimer = setTimeout(async () => {
    reconnectTimer = null;
    // The usual reason a stream is refused is an expired 15-minute token.
    // Any API call renews it; reconnecting with the old one would fail
    // forever and live updates would silently stop.
    try { await api('/api/notifications?limit=1'); } catch { /* offline: retried below */ }
    if (getAccessToken()) connect();
  }, retryMs);
  retryMs = Math.min(retryMs * 2, 60000);
}

let authListener = null;
function ensureAuthListener() {
  if (authListener) return;
  authListener = onAuthChange(({ user }) => {
    if (user) connect();
    else close();
  });
}

export function useNotificationStream(onNotification) {
  ensureAuthListener();
  // Use a ref so the subscription stays stable across renders.
  const ref = useRef(onNotification);
  ref.current = onNotification;

  useEffect(() => {
    const wrapper = (note) => {
      try { ref.current?.(note); } catch { /* ignore */ }
    };
    notificationSubscribers.add(wrapper);
    // Kick a connect if we have a token but no stream.
    if (!eventSource && getAccessToken()) connect();
    return () => {
      notificationSubscribers.delete(wrapper);
    };
  }, []);
}

export function useCatalogStream(onCatalog) {
  ensureAuthListener();
  const ref = useRef(onCatalog);
  ref.current = onCatalog;

  useEffect(() => {
    const wrapper = (frame) => {
      try { ref.current?.(frame); } catch { /* ignore */ }
    };
    catalogSubscribers.add(wrapper);
    if (!eventSource && getAccessToken()) connect();
    return () => {
      catalogSubscribers.delete(wrapper);
    };
  }, []);
}

export function useCourierStream(onCourier) {
  ensureAuthListener();
  const ref = useRef(onCourier);
  ref.current = onCourier;

  useEffect(() => {
    const wrapper = (frame) => {
      try { ref.current?.(frame); } catch { /* ignore */ }
    };
    courierSubscribers.add(wrapper);
    if (!eventSource && getAccessToken()) connect();
    return () => {
      courierSubscribers.delete(wrapper);
    };
  }, []);
}
