import { useEffect, useRef, useState } from 'react';
import { Outlet, NavLink, Link, useNavigate } from 'react-router-dom';
import { prefetchRoute } from '../routes';
import { useStore } from '../store';
import { api } from '../api';
import { useApi } from '../useApi.jsx';
import { useNotifications } from '../lib/useNotifications';
import { useNotificationStream } from '../lib/useSse';
import Icon from './Icon';
import yobouMark from '../assets/yobou-logo-express-mark.svg';
import { t as translate, getLocale, getLanguage, setLanguage } from '../i18n/core';
import { notificationPath } from '../lib/notificationLink';

// PendingBadges — counts for the sidebar (Changes / Refunds).
//
// Exposes a refresh trigger via a singleton ref so the SSE notification
// handler (see NotificationBell below) can refetch the counts the moment
// a `product_change_submitted` or refund-related notification arrives —
// without waiting for the 30s poll. The poll is the fallback for cases
// where the SSE connection is throttled (background tab) or the server
// missed the event for any reason.
const countsRefreshBus = { current: null };
function PendingBadges() {
  const [counts, setCounts] = useState({ changes: 0, refunds: 0, payouts: 0, campaigns: 0 });
  const loadRef = useRef(null);

  useEffect(() => {
    let alive = true;
    async function load() {
      try {
        const [c, r, p, b] = await Promise.all([
          // One queue a delegate may not open must not blank the others.
          api('/api/product-changes?status=PENDING').catch(() => ({})),
          api('/api/refunds?status=PENDING').catch(() => ({})),
          api('/api/admin/payouts?status=REQUESTED').catch(() => ({})),
          api('/api/admin/campaigns?status=PENDING').catch(() => ({ pending: 0 })),
        ]);
        if (!alive) return;
        setCounts({
          changes: c.changes?.length || 0,
          refunds: r.refunds?.length || 0,
          payouts: p.payouts?.length || 0,
          campaigns: b.pending || 0,
        });
      } catch {
        // Non-admin (e.g. before login) won't have access — ignore.
      }
    }
    loadRef.current = load;
    countsRefreshBus.current = () => load();
    load();
    const t = setInterval(load, 30000);
    return () => {
      alive = false;
      clearInterval(t);
      if (countsRefreshBus.current === load) countsRefreshBus.current = null;
      loadRef.current = null;
    };
  }, []);
  return counts;
}

function NavItem({ to, label, icon, badge }) {
  return (
    <NavLink
      to={to}
      onMouseEnter={() => prefetchRoute(to)}
      onFocus={() => prefetchRoute(to)}
      onTouchStart={() => prefetchRoute(to)}
      className={({ isActive }) =>
        `admin-nav-item relative flex items-center gap-3 px-3 py-2 min-h-[40px] rounded-lg text-sm transition ${
          isActive ? 'active font-semibold' : 'font-medium'
        }`
      }
    >
      {({ isActive }) => (
        <>
          <Icon name={icon} fill={isActive} className="text-[20px]" />
          <span className="flex-1 min-w-0 break-words">{label}</span>
          {badge > 0 && (
            <span className="min-w-[22px] px-1.5 py-0.5 rounded-full bg-primary text-white text-label-sm font-bold text-center tabular-nums">
              {badge}
            </span>
          )}
        </>
      )}
    </NavLink>
  );
}

const NAV_GROUPS = [
  { label: 'Overview', items: [
    { to: '/dashboard', label: 'Dashboard', icon: 'space_dashboard' },
    { to: '/orders', label: 'Orders', icon: 'receipt_long' },
    { to: '/deliveries', label: 'Deliveries', icon: 'two_wheeler' },
  ]},
  { label: 'Catalog', items: [
    { to: '/products', label: 'Products', icon: 'inventory_2' },
    { to: '/categories', label: 'Categories', icon: 'category' },
    { to: '/home-sections', label: 'Home & sections', icon: 'dashboard_customize' },
    { to: '/campaigns', label: 'Campaigns', icon: 'view_carousel', badgeKey: 'campaigns' },
    { to: '/promotions', label: 'Promotions', icon: 'sell' },
  ]},
  { label: 'Validation', items: [
    { to: '/changes', label: 'Changes', icon: 'pending_actions', badgeKey: 'changes' },
    { to: '/refunds', label: 'Refunds', icon: 'assignment_return', badgeKey: 'refunds' },
    { to: '/vendors', label: 'Vendors', icon: 'storefront' },
  ]},
  { label: 'Management', items: [
    { to: '/finance', label: 'Finance', icon: 'account_balance', badgeKey: 'payouts' },
    { to: '/users', label: 'Users', icon: 'group' },
    { to: '/broadcast', label: 'Broadcast', icon: 'campaign' },
    { to: '/rules', label: 'Platform rules', icon: 'rule_settings' },
    { to: '/team', label: 'Team', icon: 'shield_person', main: true },
    { to: '/audit', label: 'Audit log', icon: 'fact_check', main: true },
  ]},
];

// Which permission opens a page. The server enforces this on every
// request; here it only keeps a delegate from landing on "not allowed".
const PAGE_PERMISSIONS = {
  '/orders': ['orders.write', 'support.read', 'delivery.dispatch', 'refunds.approve'],
  '/deliveries': ['delivery.dispatch', 'delivery.settle_cash', 'support.read'],
  '/refunds': ['refunds.approve', 'support.read'],
  '/finance': ['payouts.pay', 'settings.manage'],
  '/users': ['support.read', 'users.manage'],
  '/broadcast': ['marketing.write'],
};
function visibleGroups(access) {
  const allowed = (it) => {
    if (!access || access.tier !== 'DELEGATE') return true;
    if (it.main) return false;
    const need = PAGE_PERMISSIONS[it.to];
    return !need || need.some((p) => access.permissions.includes(p));
  };
  return NAV_GROUPS.map((g) => ({ ...g, items: g.items.filter(allowed) })).filter((g) => g.items.length);
}

function NotificationBell() {
  const { notifications, unreadCount, markRead, markAllRead } = useNotifications(10);
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();

  // When a notification that affects the sidebar counts arrives, refresh
  // the PendingBadges bus synchronously. The bell already increments
  // its own badge via useNotifications, but the sidebar Changes/Refunds
  // counts are owned by a separate poller — without this hook they'd
  // lag by up to 30 seconds.
  useNotificationStream((note) => {
    if (!note || !note.kind) return;
    if (['product_change_submitted', 'refund_requested', 'payout_requested'].includes(note.kind)) {
      countsRefreshBus.current?.();
    }
  });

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
        className="relative p-2.5 min-w-[44px] min-h-[44px] rounded-md hover:bg-surface-low"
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
          <div className="absolute right-0 mt-2 w-[min(20rem,calc(100vw-2rem))] sm:w-96 bg-white rounded-lg shadow-xl border border-outline-variant/30 z-30 overflow-hidden">
            <div className="flex items-center justify-between px-4 py-2 border-b border-outline-variant/30">
              <div className="font-semibold text-sm">{translate("Notifications")}</div>
              {unreadCount > 0 && (
                <button
                  onClick={(e) => { e.stopPropagation(); markAllRead(); }}
                  className="text-xs text-primary hover:underline min-h-[44px] px-2"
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
                        <div className="font-medium text-sm truncate">{translate(n.title)}</div>
                        <div className="text-xs text-on-surface-variant line-clamp-2">{translate(n.body)}</div>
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

function MobileNav({ counts, onLogout, groups }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="md:hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={open ? translate("Close menu") : translate("Menu")}
        className="p-2.5 min-w-[44px] min-h-[44px] rounded-md hover:bg-surface-low"
      >
        <Icon name={open ? 'close' : 'menu'} className="text-[22px]" />
      </button>
      {open && (
        <nav className="absolute left-0 right-0 top-full bg-white border-b border-outline-variant/30 shadow-lg p-3 grid grid-cols-2 gap-1 z-20" aria-label={translate("Menu")}>
          {groups.flatMap((g) => g.items).map((it) => (
            <span key={it.to} onClick={() => setOpen(false)}>
              <NavItem to={it.to} label={translate(it.label)} icon={it.icon} badge={it.badgeKey ? counts[it.badgeKey] : 0} />
            </span>
          ))}
          <span onClick={() => setOpen(false)}>
            <NavItem to="/preferences/appearance" label={translate("Appearance")} icon="palette" />
          </span>
          <span onClick={() => setOpen(false)}>
            <NavItem to="/preferences/notifications" label={translate("Notifications")} icon="notifications" />
          </span>
          <button type="button" onClick={() => { setOpen(false); onLogout(); }} className="flex items-center gap-3 px-3 py-2.5 min-h-[44px] rounded-md text-sm text-on-surface-variant font-medium hover:bg-surface-low text-left">
            <Icon name="logout" className="text-[20px]" /> {translate("Logout")}
          </button>
        </nav>
      )}
    </div>
  );
}

export default function AdminShell() {
  const user = useStore((s) => s.user);
  const logout = useStore((s) => s.logout);
  const toggleDark = useStore((s) => s.toggleDark);
  const dark = useStore((s) => s.dark);
  const navigate = useNavigate();
  const counts = PendingBadges();
  const { data: access } = useApi('/api/admin/me');
  const groups = visibleGroups(access);
  const [globalQ, setGlobalQ] = useState('');
  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        document.getElementById('admin-global-search')?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  async function handleLogout() {
    await logout();
    navigate('/logout');
  }

  return (
    <div className="min-h-screen bg-surface flex">
      {/* Sidebar (desktop) */}
      <aside className="admin-sidebar hidden md:flex flex-col w-64 shrink-0 p-4 sticky top-0 h-screen">
        <div className="admin-logo-card mb-6">
          <img src={`${import.meta.env.BASE_URL}yobou-admin-express-horizontal-800.png`} alt="Yobou Express — E-commerce, Logistics, Transport" />
          <div className="admin-logo-label">{translate("Admin portal")}<small>{translate("Desktop platform · V3 Sahel Tissé")}</small></div>
        </div>
        <nav className="flex-1 overflow-y-auto pr-1" aria-label={translate("Menu")}>
          {groups.map((group) => (
            <div key={group.label} className="mb-4">
              <div className="px-3 pb-1 text-[11px] uppercase tracking-[0.12em] text-white/50 font-bold">{translate(group.label)}</div>
              <div className="space-y-0.5">
                {group.items.map((it) => (
                  <NavItem key={it.to} to={it.to} label={translate(it.label)} icon={it.icon} badge={it.badgeKey ? counts[it.badgeKey] : 0} />
                ))}
              </div>
            </div>
          ))}
        </nav>
        <div className="border-t border-white/15 pt-3 space-y-1">
          <div className="px-3 pt-1 pb-1 text-label-sm text-white/50 uppercase tracking-wide font-semibold"> {translate("Settings")} </div>
          <NavItem to="/preferences/appearance" label={translate("Appearance")} icon="palette" />
          <NavItem to="/preferences/notifications" label={translate("Notifications")} icon="notifications" />
          <button
            onClick={toggleDark}
            className="admin-nav-item w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm"
            aria-label={dark ? translate("Switch to light mode") : translate("Switch to dark mode")}
          >
            <Icon name={dark ? 'light_mode' : 'dark_mode'} className="text-[20px]" />
            {dark ? translate("Light") : translate("Dark")} {translate("mode")} <span className="ml-auto text-label-sm text-on-surface-variant">{translate("quick")}</span>
          </button>
          <button
            onClick={handleLogout}
            className="admin-nav-item w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm"
          >
            <Icon name="logout" className="text-[20px]" /> {translate("Logout")} </button>
        </div>
      </aside>

      {/* Main column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top bar */}
        <header className="sticky top-0 z-10 bg-white/80 backdrop-blur border-b border-outline-variant/30 relative">
          <div className="flex items-center justify-between px-4 md:px-8 h-16">
            <div className="md:hidden flex items-center gap-1 min-w-0">
              <MobileNav counts={counts} onLogout={handleLogout} groups={groups} />
              <img src={`${import.meta.env.BASE_URL}yobou-admin-express-horizontal-800.png`} alt="Yobou Express" className="h-9 w-auto rounded-md bg-white p-0.5 shrink-0" />
              <div className="font-bold truncate">{translate("Yobou")} <span className="hidden min-[420px]:inline text-on-surface-variant text-xs font-normal">/ {translate("Admin portal")}</span></div>
            </div>
            <form className="hidden md:flex flex-1 max-w-xl mx-4 relative" onSubmit={(e) => { e.preventDefault(); navigate(`/products?q=${encodeURIComponent(globalQ.trim())}`); }}>
              <Icon name="search" className="absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant text-[20px]" />
              <input id="admin-global-search" value={globalQ} onChange={(e) => setGlobalQ(e.target.value)} placeholder={translate("Search products…")} className="input pl-10 pr-16" aria-label={translate("Search products")} />
              <kbd className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-bold text-on-surface-variant border border-outline-variant/50 rounded px-1.5 py-0.5">Ctrl K</kbd>
            </form>
            <div className="flex items-center gap-2 shrink-0">
              <div className="hidden lg:flex rounded-lg border border-outline-variant/50 overflow-hidden" role="group" aria-label={translate("Language")}>
                {['fr','en'].map((code) => (
                  <button key={code} type="button" aria-pressed={getLanguage() === code} onClick={() => setLanguage(code, { explicit: true })} className={`px-2.5 min-h-[38px] text-xs font-bold uppercase ${getLanguage() === code ? 'bg-[#091F52] text-white' : 'bg-white text-on-surface-variant'}`}>{code}</button>
                ))}
              </div>
              <Link to="/products/new" className="btn-primary hidden sm:inline-flex"><Icon name="add" className="text-[18px]" />{translate("New product")}</Link>
              <NotificationBell />
              <button onClick={toggleDark} aria-label={dark ? translate("Switch to light mode") : translate("Switch to dark mode")} className="md:hidden p-2.5 min-w-[44px] min-h-[44px] rounded-md hover:bg-surface-low">
                <Icon name={dark ? 'light_mode' : 'dark_mode'} className="text-[20px]" />
              </button>
              <div className="hidden md:flex items-center gap-3 pl-2">
                <div className="text-right">
                  <div className="text-sm font-semibold">{user?.name}</div>
                  <div className="text-label-sm text-on-surface-variant">{user?.email}</div>
                </div>
                <div className="w-9 h-9 rounded-full bg-primary text-white flex items-center justify-center font-bold">
                  {user?.name?.[0] || 'A'}
                </div>
              </div>
            </div>
          </div>
          <nav className="admin-plan-strip flex items-center gap-2 overflow-x-auto whitespace-nowrap px-4 md:px-8 py-2 border-t border-outline-variant/20 text-xs font-semibold" aria-label={translate("Workspace")}>
            <span className="uppercase tracking-wide text-on-surface-variant">{translate("Workspace")} · 1 {translate("Verification") === 'Vérification' ? 'ligne' : 'line'} →</span>
            <Link className="hover:text-primary" to="/dashboard">1 {translate("Overview")}</Link><span aria-hidden="true">→</span>
            <Link className="hover:text-primary" to="/products">2 {translate("Products + bazin")}</Link><span aria-hidden="true">→</span>
            <Link className="hover:text-primary" to="/orders">3 {translate("Dashboard + orders")}</Link><span aria-hidden="true">→</span>
            <Link className="hover:text-primary" to="/changes">4 {translate("Validation")}</Link><span aria-hidden="true">→</span>
            <Link className="hover:text-primary" to="/audit">5 {translate("Verification")}</Link>
            <span className="ml-auto chip shrink-0 hidden 2xl:inline-flex">{translate("Cash on delivery only")} · {translate("Delivery fee to be confirmed")}</span>
          </nav>
        </header>

        <main className="flex-1 p-4 md:p-6 xl:p-8 max-w-[1600px] w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
