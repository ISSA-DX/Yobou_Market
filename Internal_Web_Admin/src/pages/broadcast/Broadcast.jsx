// Admin broadcast composer.
//
// Posts a single notification that fans out to the chosen audience via the
// in-app inbox + SSE stream. The body and title are visible verbatim in the
// recipient's bell dropdown, so write them as you would an email subject +
// body. There's no scheduling yet — broadcasts are delivered immediately.
import { useEffect, useState } from 'react';
import { api } from '../../api';
import Icon from '../../components/Icon';
import { t as translate } from '../../i18n/core';

const AUDIENCES = [
  { value: 'all', label: 'Everyone', icon: 'groups' },
  { value: 'customers', label: 'Customers', icon: 'shopping_bag' },
  { value: 'vendors', label: 'Vendors', icon: 'storefront' },
  { value: 'admins', label: 'Admins', icon: 'shield' },
];

export default function Broadcast() {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [audience, setAudience] = useState('customers');
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(null);
  const [counts, setCounts] = useState(null);

  useEffect(() => {
    let alive = true;
    // True totals per role (limit=1 + server `total`), not a count of
    // the first 200 users, which understated every audience past 200.
    Promise.all([
      api('/api/admin/users?limit=1'),
      api('/api/admin/users?limit=1&role=CUSTOMER'),
      api('/api/admin/users?limit=1&role=VENDOR'),
      api('/api/admin/users?limit=1&role=ADMIN'),
    ]).then(([all, customers, vendors, admins]) => {
      if (!alive) return;
      setCounts({
        all: all.total || 0,
        customers: customers.total || 0,
        vendors: vendors.total || 0,
        admins: admins.total || 0,
      });
    }).catch(() => { /* ignore */ });
    return () => { alive = false; };
  }, []);

  async function send(e) {
    e.preventDefault();
    if (!title.trim() || !body.trim()) {
      setError(translate("Title and body are required."));
      return;
    }
    if (link.trim() && (!link.trim().startsWith('/') || link.trim().startsWith('//'))) {
      setError(translate("Banners can only open pages inside the app."));
      return;
    }
    const audienceLabel = translate(AUDIENCES.find((a) => a.value === audience)?.label || 'Everyone');
    if (!confirm(translate('Send to {audience}? This delivers immediately to {count} users.', { audience: audienceLabel, count: counts?.[audience] ?? '—' }))) return;
    setBusy(true); setError(''); setSuccess(null);
    try {
      const res = await api('/api/admin/broadcast', {
        method: 'POST',
        body: {
          title: title.trim(),
          body: body.trim(),
          audience,
          link: link.trim() || undefined,
        },
      });
      setSuccess({ recipientCount: res.recipientCount, created: res.created });
      setTitle(''); setBody(''); setLink('');
    } catch (e2) {
      setError(translate(e2?.data?.error === 'INVALID_INPUT' ? 'Check title/body/audience.' : 'Could not send broadcast.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5 max-w-3xl">
      <h1 className="text-headline-lg font-bold">{translate("Broadcast")}</h1>
      <p className="text-on-surface-variant text-sm"> {translate("Send an in-app notification to a segment of users. They see it as a bell badge with your title and body. Optional link deep-links them when they tap.")} </p>

      {error && <div className="card p-3 bg-error/10 text-error text-sm">{error}</div>}
      {success && (
        <div className="card p-3 bg-tertiary/20 text-on-surface text-sm flex items-center gap-2">
          <Icon name="check_circle" className="text-[20px]" /> {translate("Sent to")} {success.recipientCount} {translate("users (")}{success.created} {translate("new inbox rows).")} </div>
      )}

      <form onSubmit={send} className="card p-5 space-y-4">
        <div>
          <label className="block text-label-md text-on-surface-variant mb-1">{translate("Audience")}</label>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {AUDIENCES.map((a) => (
              <button
                type="button"
                key={a.value}
                aria-pressed={audience === a.value}
                onClick={() => setAudience(a.value)}
                className={`p-3 rounded-md border text-left ${
                  audience === a.value
                    ? 'border-primary bg-primary/5'
                    : 'border-outline-variant/30 hover:bg-surface-low'
                }`}
              >
                <div className="flex items-center gap-2">
                  <Icon name={a.icon} className="text-[18px]" />
                  <span className="font-medium text-sm">{translate(a.label)}</span>
                </div>
                <div className="text-label-sm text-on-surface-variant mt-1">
                  {counts ? translate('{count} users', { count: counts[a.value] }) : '…'}
                </div>
              </button>
            ))}
          </div>
        </div>

        <div>
          <label htmlFor="broadcast-title" className="block text-label-md text-on-surface-variant mb-1">{translate("Title")}</label>
          <input
            id="broadcast-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="input"
            maxLength={120}
            placeholder={translate("e.g. Weekend sale starts Friday")}
          />
        </div>

        <div>
          <label htmlFor="broadcast-body" className="block text-label-md text-on-surface-variant mb-1">{translate("Body")}</label>
          <textarea
            id="broadcast-body"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            rows={4}
            className="input"
            maxLength={1000}
            placeholder={translate("Tell them what's happening, why it matters, what to do next.")}
          />
        </div>

        <div>
          <label htmlFor="broadcast-link" className="block text-label-md text-on-surface-variant mb-1">{translate("Link (optional)")}</label>
          <input
            id="broadcast-link"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            className="input"
            placeholder={translate("e.g. /products?category=sale or /orders/abc/track")}
          />
        </div>

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => { setTitle(''); setBody(''); setLink(''); setError(''); }}
            className="btn-secondary"
          > {translate("Clear")} </button>
          <button type="submit" disabled={busy} className="btn-primary disabled:opacity-50">
            {busy ? translate("Sending…") : translate("Send broadcast")}
          </button>
        </div>
      </form>
    </div>
  );
}