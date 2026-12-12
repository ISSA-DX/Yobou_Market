// useNotifications — load the user's inbox + react to SSE pushes.
// Shopper-side counterpart of Internal_Web_Admin/src/lib/useNotifications.js.
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { useNotificationStream } from './useSse';

export function useNotifications(limit = 20) {
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  // Mirrors for optimistic-update rollback (state updaters must stay pure).
  const notificationsRef = useRef(notifications);
  notificationsRef.current = notifications;
  const unreadRef = useRef(unreadCount);
  unreadRef.current = unreadCount;

  const refresh = useCallback(async () => {
    try {
      const res = await api(`/api/notifications?limit=${limit}`);
      setNotifications(Array.isArray(res.notifications) ? res.notifications : []);
      setUnreadCount(typeof res.unreadCount === 'number' ? res.unreadCount : 0);
    } catch {
      // If the call fails (logged out, server down), keep last-known state.
    }
  }, [limit]);

  useEffect(() => { refresh(); }, [refresh]);

  useNotificationStream((note) => {
    if (!note?.id) return;
    const isNew = !notificationsRef.current.some((n) => n.id === note.id);
    setNotifications((prev) => [note, ...prev.filter((n) => n.id !== note.id)].slice(0, limit));
    if (isNew && !note.readAt) setUnreadCount((c) => c + 1);
  });

  const markRead = useCallback(async (id) => {
    const target = notificationsRef.current.find((n) => n.id === id);
    const wasUnread = Boolean(target && !target.readAt);
    if (wasUnread) {
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, readAt: new Date().toISOString() } : n)));
      setUnreadCount((c) => Math.max(0, c - 1));
    }
    try {
      await api(`/api/notifications/${id}/read`, { method: 'PATCH' });
    } catch {
      // Revert the optimistic read — never show a fake success.
      if (wasUnread) {
        setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, readAt: null } : n)));
        setUnreadCount((c) => c + 1);
      }
    }
  }, []);

  const markAllRead = useCallback(async () => {
    const snapshot = notificationsRef.current;
    const prevCount = unreadRef.current;
    setNotifications((prev) => prev.map((n) => ({ ...n, readAt: n.readAt || new Date().toISOString() })));
    setUnreadCount(0);
    try {
      await api('/api/notifications/read-all', { method: 'POST' });
    } catch {
      setNotifications(snapshot);
      setUnreadCount(prevCount);
    }
  }, []);

  return { notifications, unreadCount, markRead, markAllRead, refresh };
}
