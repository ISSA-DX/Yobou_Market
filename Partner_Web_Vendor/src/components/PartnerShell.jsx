import { useEffect, useState } from 'react';
import { Outlet, NavLink, useNavigate } from 'react-router-dom';
import { useStore } from '../store';
import { api } from '../api';
import { useNotifications } from '../lib/useNotifications';
import Icon from './Icon';
import GeometricBackground from './GeometricBackground';
import partnerMark from '../assets/yobou-partner-mark.svg';
import partnerLogo from '../assets/yobou-partner-logo.svg';
import { t as translate, getLocale } from '../i18n/core';
import { notificationPath } from '../lib/notificationLink';
import { prefetchRoute } from '../routes';

function NotificationBell() {
  const { notifications, unreadCount, markRead, markAllRead } = useNotifications(20);
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();

  function handleClick(note) {
    markRead(note.id);
    setOpen(false);
    const path = notificationPath(note.link);
    if (path) navigate(path);
  }

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className="relative p-2 min-w-[44px] min-h-[44px] rounded-md hover:bg-surface-low"
        aria-label={translate('Notifications ({count} unread)', { count: unreadCount })}
      >
        <Icon name="notifications" className="text-[22px]" />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-error text-white text-[11px] font-bold flex items-center justify-center">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-20" onClick={() => setOpen(false)} />
          <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white rounded-lg shadow-xl border border-outline-variant/30 z-30 overflow-hidden">
            <div className="flex items-center justify-between px-4 py-2 border-b border-outline-variant/30">
              <div className="font-semibold text-sm">{translate("Notifications")}</div>
              {unreadCount > 0 && (
                <button
                  onClick={(e) => { e.stopPropagation(); markAllRead(); }}
                  className="text-xs text-primary hover:underline min-h-[36px] px-2"
                > {translate("Mark all read")} </button>
              )}
            </div>
            <div className="max-h-[480px] overflow-y-auto">
              {notifications.length === 0 ? (
                <div className="p-6 text-center text-on-surface-variant text-sm">{translate("No notifications yet.")}</div>
              ) : (
                notifications.map((n) => (
                  <button
                    key={n.id}
                    onClick={() => handleClick(n)}
                    className={`w-full text-left px-4 py-3 border-b border-outline-variant/20 hover:bg-surface-low ${
                      !n.readAt ? 'bg-primary/5' : ''
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      {!n.readAt && <span className="mt-1.5 w-2 h-2 rounded-full bg-primary flex-shrink-0" />}
                      <div className="flex-1 min-w-0">
                        <div className="font-medium text-sm truncate">{translate(n.title || "")}</div>
                        <div className="text-xs text-on-surface-variant line-clamp-2">{translate(n.body || "")}</div>
                        <div className="text-[11px] text-on-surface-variant/70 mt-1">
                          {new Date(n.createdAt).toLocaleString(getLocale())}
                        </div>
                      </div>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function NavItem({ to, label, icon, end, badge }) {
  return (
    <NavLink
      to={to}
      end={end}
      onMouseEnter={() => prefetchRoute(to)}
      onFocus={() => prefetchRoute(to)}
      onTouchStart={() => prefetchRoute(to)}
      className={({ isActive }) =>
        `relative flex items-center gap-3 px-3 py-2.5 rounded-md text-sm transition ${
          isActive
            ? 'partner-nav-active font-semibold'
            : 'text-[#d8c9a3] font-medium hover:bg-white/10 hover:text-white'
        }`
      }
    >
      {({ isActive }) => (
        <>
          <Icon name={icon} fill={isActive} className="text-[20px]" />
          <span className="flex-1">{translate(label)}</span>
          {badge > 0 && (
            <span className="min-w-[22px] px-1.5 py-0.5 rounded-full bg-orange text-navy text-label-sm font-bold text-center tabular-nums">
              {badge > 99 ? '99+' : badge}
            </span>
          )}
        </>
      )}
    </NavLink>
  );
}

const NAV_GROUPS = [
  { label: 'My store', items: [
    { to: '/dashboard', label: 'Dashboard', icon: 'space_dashboard', end: true },
    { to: '/orders', label: 'Orders', icon: 'receipt_long', badgeKey: 'openOrders' },
    { to: '/operations', label: 'Deliveries & refunds', icon: 'two_wheeler' },
    { to: '/products', label: 'Products', icon: 'inventory_2' },
  ]},
  { label: 'Requests', items: [
    { to: '/changes', label: 'My requests', icon: 'pending_actions', badgeKey: 'pendingChanges' },
    { to: '/promotions', label: 'Promotions', icon: 'campaign' },
  ]},
  { label: 'Money & account', items: [
    { to: '/payouts', label: 'Payouts', icon: 'account_balance_wallet' },
    { to: '/analytics', label: 'Analytics', icon: 'monitoring' },
    { to: '/notifications', label: 'Inbox', icon: 'inbox' },
    { to: '/profile', label: 'Profile', icon: 'account_circle' },
  ]},
];
const NAV_ITEMS = NAV_GROUPS.flatMap((g) => g.items);

// Pending badges (admin sidebar pattern), scoped to this store only:
// open orders to process + requests waiting for Yobou admin.
function usePendingBadges() {
  const [counts, setCounts] = useState({ openOrders: 0, pendingChanges: 0 });
  useEffect(() => {
    let alive = true;
    async function load() {
      try {
        const d = await api('/api/vendor/analytics?days=1');
        if (alive) setCounts({
          openOrders: d?.kpis?.openOrders || 0,
          pendingChanges: d?.kpis?.pendingChanges || 0,
        });
      } catch { /* not approved yet / offline — badges stay hidden */ }
    }
    load();
    const t = setInterval(load, 30000);
    return () => { alive = false; clearInterval(t); };
  }, []);
  return counts;
}

const BOTTOM_NAV = [
  { to: '/dashboard', label: 'Home', icon: 'space_dashboard', end: true },
  { to: '/products', label: 'Products', icon: 'inventory_2' },
  { to: '/orders', label: 'Orders', icon: 'receipt_long' },
  { to: '/changes', label: 'My requests', icon: 'pending_actions' },
  { to: '/profile', label: 'You', icon: 'account_circle' },
];

export default function PartnerShell() {
  const user = useStore((s) => s.user);
  const logout = useStore((s) => s.logout);
  const toggleDark = useStore((s) => s.toggleDark);
  const dark = useStore((s) => s.dark);
  const navigate = useNavigate();
  const counts = usePendingBadges();
  const [globalQ, setGlobalQ] = useState('');
  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        document.getElementById('partner-global-search')?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  async function handleLogout() {
    await logout();
    navigate('/login', { replace: true });
  }
  const safeToggleDark = () => { Promise.resolve(toggleDark()).catch(() => {}); };

  return (
    <div className="relative min-h-screen bg-surface flex">
      <GeometricBackground variant="light" className="geo-bg-fixed" />
      {/* Sidebar (desktop) */}
      <aside className="partner-sidebar relative z-10 hidden md:flex flex-col w-64 p-4 sticky top-0 h-screen overflow-hidden">
        <GeometricBackground variant="dark" density={0.8} />
        <div className="relative z-10 mb-6">
          <div className="partner-logo-card">
            <img src={partnerLogo} alt="Yobou Partner" className="w-full h-auto" />
          </div>
          <div className="partner-awning mt-2" aria-hidden="true" />
          <div className="mt-3 px-1">
            <div className="font-display font-bold">{user?.vendor?.businessName || translate("Vendor portal")}</div>
            <div className="text-label-sm partner-rise font-bold">{translate('Your shop, rising.')}</div>
          </div>
        </div>
        <nav className="relative z-10 flex-1 overflow-y-auto pr-1" aria-label={translate('Menu')}>
          {NAV_GROUPS.map((group) => (
            <div key={group.label} className="mb-4">
              <div className="px-3 pb-1 text-[11px] uppercase tracking-[0.12em] text-[#d8c9a3]/70 font-bold">{translate(group.label)}</div>
              <div className="space-y-0.5">
                {group.items.map((it) => (
                  <NavItem key={it.to} {...it} badge={it.badgeKey ? counts[it.badgeKey] : 0} />
                ))}
              </div>
            </div>
          ))}
        </nav>
        <div className="relative z-10 border-t border-gold/30 pt-3 space-y-1">
          <button
            onClick={safeToggleDark}
            className="w-full flex items-center gap-3 px-3 py-2 rounded-md text-sm text-on-surface-variant hover:bg-white/10"
          >
            <Icon name={dark ? 'light_mode' : 'dark_mode'} className="text-[20px]" />
            {dark ? translate("Light") : translate("Dark")} {translate("mode")} </button>
          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-3 py-2.5 min-h-[44px] rounded-md text-sm text-[#d8c9a3] hover:bg-white/10"
          >
            <Icon name="logout" className="text-[20px]" /> {translate("Logout")} </button>
        </div>
      </aside>

      {/* Main column */}
      <div className="relative z-10 flex-1 flex flex-col min-w-0">
        {/* Top bar */}
        <header className="sticky top-0 z-10 bg-ivory/90 backdrop-blur border-b border-gold/30">
          <div className="flex items-center justify-between px-4 md:px-8 h-16">
            <div className="md:hidden flex items-center gap-2">
              <img src={partnerMark} alt="Yobou Partner" className="h-9 w-auto rounded-lg bg-white px-1 shadow-pop ring-1 ring-orange/50" />
              <div className="font-bold">{translate("Yobou")} <span className="text-on-surface-variant text-xs font-normal">/ {translate("Partner")}</span></div>
            </div>
            <form
              className="hidden md:flex flex-1 max-w-xl mx-4 relative"
              onSubmit={(e) => { e.preventDefault(); navigate(`/products?q=${encodeURIComponent(globalQ.trim())}`); }}
            >
              <Icon name="search" className="absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant text-[20px]" />
              <input
                id="partner-global-search"
                value={globalQ}
                onChange={(e) => setGlobalQ(e.target.value)}
                placeholder={translate('Search my products…')}
                className="input pl-10 pr-16"
                aria-label={translate('Search my products')}
              />
              <kbd className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-bold text-on-surface-variant border border-outline-variant/50 rounded px-1.5 py-0.5">Ctrl K</kbd>
            </form>
            <div className="flex items-center gap-2">
              <NotificationBell />
              <button onClick={safeToggleDark} className="md:hidden p-2 min-w-[44px] min-h-[44px] rounded-md hover:bg-surface-low" aria-label={translate("Toggle dark mode")}>
                <Icon name={dark ? 'light_mode' : 'dark_mode'} className="text-[20px]" />
              </button>
              <div className="hidden md:flex items-center gap-3 pl-2">
                <div className="text-right">
                  <div className="text-sm font-semibold">{user?.name}</div>
                  <div className="text-label-sm text-on-surface-variant">{user?.email}</div>
                </div>
                <div className="w-9 h-9 rounded-full bg-gradient-to-br from-orange to-gold text-navy ring-1 ring-gold/60 flex items-center justify-center font-bold">
                  {user?.name?.[0] || 'V'}
                </div>
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 md:p-8 max-w-screen-2xl w-full pb-24 md:pb-8">
          <Outlet />
        </main>

        {/* Mobile bottom nav */}
        <nav className="md:hidden fixed bottom-16 inset-x-0 z-20 px-3 pb-2">
          <div className="flex gap-2 overflow-x-auto">
            {NAV_ITEMS.filter((it) => ['/operations', '/payouts', '/promotions', '/analytics', '/notifications'].includes(it.to)).map((it) => (
              <NavLink key={it.to} to={it.to} className={({ isActive }) => `flex items-center gap-1.5 px-3 py-2 min-h-[44px] rounded-full text-xs font-semibold shadow-pop whitespace-nowrap ${isActive ? 'bg-gold text-navy' : 'bg-navy text-[#d8c9a3]'}`}>
                <Icon name={it.icon} className="text-[18px]" />{translate(it.label)}
              </NavLink>
            ))}
          </div>
        </nav>
        <nav className="partner-bottom md:hidden fixed bottom-0 inset-x-0 bg-navy border-t border-gold/40 z-20">
          <div className="grid grid-cols-5">
            {BOTTOM_NAV.map((it) => (
              <NavLink
                key={it.to}
                to={it.to}
                end={it.end}
                className={({ isActive }) =>
                  `flex flex-col items-center justify-center gap-0.5 py-2.5 text-[10px] font-medium ${
                    isActive ? 'text-gold-light' : 'text-[#d8c9a3]'
                  }`
                }
              >
                <Icon name={it.icon} className="text-[22px]" />
                {translate(it.label)}
              </NavLink>
            ))}
          </div>
        </nav>
      </div>
    </div>
  );
}
