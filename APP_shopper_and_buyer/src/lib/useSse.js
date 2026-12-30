// useSse — subscribe to the server's notification stream (shopper).
//
// Mirrors Internal_Web_Admin/src/lib/useSse.js. The shopper app and the
// admin app each get their own copy because the two apps have separate
// bundles (one ships inside the Capacitor APK).
//
// Adds useCatalogStream alongside useNotificationStream — the shopper
// catalog pages listen on the `event: catalog` SSE channel and refetch
// when a product_created/updated/deleted frame arrives (so the home and
// category pages stay in sync after admin/vendor CRUD without a manual
// page refresh).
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
  // No account yet: visitors get the public catalogue channel.
  const token = getAccessToken();
  close();
  const base = import.meta.env.VITE_API_BASE || '';
  const url = token
    ? `${base}/api/events?t=${encodeURIComponent(token)}`
    : `${base}/api/events/public`;
  let es;
  try {
    es = new EventSource(url, { withCredentials: true });
  } catch {
    scheduleReconnect();
    return;
  }
  eventSource = es;
  es.addEventListener('notification', (ev) => {
    try { dispatch(notificationSubscribers, JSON.parse(ev.data)); } catch { /* malformed frame */ }
  });
  // Catalog broadcast — drives the live "new product / new category" UX
  // on Home, Categories, CategoryDetail, Search, ProductDetails.
  es.addEventListener('catalog', (ev) => {
    try { dispatch(catalogSubscribers, JSON.parse(ev.data)); } catch { /* malformed frame */ }
  });
  // Live courier GPS while the shopper's order is out for delivery.
  es.addEventListener('courier', (ev) => {
    try { dispatch(courierSubscribers, JSON.parse(ev.data)); } catch { /* malformed frame */ }
  });
  es.addEventListener('hello', () => {
    retryMs = 3000;
    // Frames sent while we were offline are gone, so ask every open
    // product page to reload once.
    if (wasConnected) dispatch(catalogSubscribers, { event: 'product_updated', resync: true });
    wasConnected = true;
  });
  es.onerror = () => {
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
    if (getAccessToken()) {
      try { await api('/api/notifications?limit=1'); } catch { /* offline: retried below */ }
    }
    connect();
  }, retryMs);
  retryMs = Math.min(retryMs * 2, 60000);
}

let authListener = null;
function ensureAuthListener() {
  if (authListener) return;
  authListener = onAuthChange(({ user }) => {
    // Signed out: fall back to the public channel instead of going quiet.
    if (user || catalogSubscribers.size > 0) connect();
    else close();
  });
}

export function useNotificationStream(onNotification) {
  ensureAuthListener();
  const ref = useRef(onNotification);
  ref.current = onNotification;

  useEffect(() => {
    const wrapper = (note) => {
      try { ref.current?.(note); } catch { /* ignore */ }
    };
    notificationSubscribers.add(wrapper);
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
    if (!eventSource) connect();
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