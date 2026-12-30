// Platform rules — the business limits the admin controls for partners,
// payouts and couriers. Server: lib/platformRules.js. Every change applies
// immediately and is written to the audit log.
import { useEffect, useMemo, useState } from 'react';
import { api } from '../../api';
import Icon from '../../components/Icon';
import { useApi, RetryError } from '../../useApi.jsx';
import { t as translate } from '../../i18n/core';

const FCFA = 'FCFA';
const groups = () => [
  {
    title: translate('Platform switches'), icon: 'power_settings_new',
    rules: [
      { key: 'acceptingOrders', label: translate('Accept new orders'), help: translate('Turn off to pause all checkouts, for example during a stock count or an incident. Browsing keeps working.') },
      { key: 'acceptingPartnerApplications', label: translate('Accept partner applications'), help: translate('Turn off when you have enough stores to manage.') },
    ],
  },
  {
    title: translate('Partner products'), icon: 'inventory_2',
    rules: [
      { key: 'partnerStockAutoApply', label: translate('Partners update stock without approval'), help: translate('Only quantities. Names, prices and photos always need your approval. Recommended: customers stop seeing sold-out items as available.') },
      { key: 'partnerMaxProducts', label: translate('Products per store'), unit: translate('products') },
      { key: 'partnerMaxPendingChanges', label: translate('Requests waiting per store'), unit: translate('requests') },
      { key: 'partnerMaxDiscountPercent', label: translate('Largest discount a partner can show'), unit: '%', help: translate('Blocks fake “was” prices.') },
    ],
  },
  {
    title: translate('Partner money'), icon: 'account_balance',
    rules: [
      { key: 'payoutHoldDays', label: translate('Hold earnings after delivery'), unit: translate('days'), help: translate('Earnings can be paid out after this delay, so refunds are still covered. Customers can ask for a refund for 15 days.') },
      { key: 'payoutMinFcfa', label: translate('Smallest payout'), unit: FCFA },
      { key: 'partnerSelfDelivery', label: translate('Partners may deliver orders themselves'), help: translate('They then keep the cash and owe Yobou the commission. Turn off to send every order through Yobou couriers.') },
      { key: 'partnerMaxDebtFcfa', label: translate('Commission a store may owe'), unit: FCFA, help: translate('Above this, the store cannot deliver by itself until it pays.') },
    ],
  },
  {
    title: translate('Couriers'), icon: 'two_wheeler',
    rules: [
      { key: 'courierCashLimitFcfa', label: translate('Cash one courier may carry'), unit: FCFA, help: translate('Counts cash not handed in yet plus cash still to collect. New cash orders are refused above it.') },
    ],
  },
];

export default function PlatformRules() {
  const { data, error, loading, refetch, setData } = useApi('/api/admin/platform-rules');
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  useEffect(() => { if (data?.rules) setDraft(data.rules); }, [data]);
  const changed = useMemo(() => {
    if (!data?.rules || !draft) return {};
    return Object.fromEntries(Object.entries(draft).filter(([k, v]) => v !== data.rules[k]));
  }, [data, draft]);
  const count = Object.keys(changed).length;
  const invalid = Object.values(changed).some((v) => v === '' || (typeof v === 'number' && (!Number.isInteger(v) || v < 0)));

  if (error && !data) return <RetryError message="Couldn't load the platform rules." onRetry={refetch} />;
  if ((loading && !data) || !draft) return <div className="p-8 text-center text-on-surface-variant">{translate("Loading…")}</div>;

  const set = (key, value) => { setMsg(null); setDraft((d) => ({ ...d, [key]: value })); };

  async function save() {
    if (busy || invalid || count === 0) return;
    if (changed.acceptingOrders === false && !window.confirm(translate('Customers will not be able to order until you turn this back on. Continue?'))) return;
    setBusy(true); setMsg(null);
    try {
      setData(await api('/api/admin/platform-rules', { method: 'PATCH', body: changed }));
      setMsg({ ok: true, text: translate('Rules saved. They apply now.') });
    } catch (e) {
      setMsg({
        ok: false,
        text: e?.data?.error === 'PERMISSION_DENIED' ? translate('Your access does not include this action.')
          : e?.data?.error === 'INVALID_INPUT' ? translate('One of the values is outside the allowed range.')
            : translate('Could not save the rules.'),
      });
    } finally { setBusy(false); }
  }

  return (
    <div className="space-y-5 max-w-4xl pb-24">
      <div>
        <h1 className="text-headline-lg font-bold">{translate("Platform rules")}</h1>
        <p className="text-on-surface-variant text-sm">{translate("The limits every partner and courier works within. Changes apply immediately and are recorded in the audit log.")}</p>
      </div>
      {groups().map((g) => (
        <section key={g.title} className="card p-5">
          <h2 className="font-bold text-lg flex items-center gap-2 mb-2"><Icon name={g.icon} className="text-primary" />{g.title}</h2>
          <div className="divide-y divide-outline-variant/30">
            {g.rules.map((r) => (
              <div key={r.key} className="py-3 flex items-center justify-between gap-4 flex-wrap">
                <div className="flex-1 min-w-[220px]">
                  <label htmlFor={`rule-${r.key}`} className="font-semibold text-sm">{r.label}</label>
                  {r.help && <p id={`rule-${r.key}-help`} className="text-label-md text-on-surface-variant mt-0.5 max-w-xl">{r.help}</p>}
                </div>
                {typeof data.defaults[r.key] === 'boolean' ? (
                  <button
                    id={`rule-${r.key}`} type="button" role="switch" aria-checked={Boolean(draft[r.key])}
                    aria-describedby={r.help ? `rule-${r.key}-help` : undefined}
                    onClick={() => set(r.key, !draft[r.key])}
                    className="inline-flex items-center gap-2 min-h-[44px] font-semibold text-sm"
                  >
                    <span className={`w-12 h-7 rounded-full p-1 transition ${draft[r.key] ? 'bg-emerald-600' : 'bg-slate-400'}`} aria-hidden="true">
                      <span className={`block w-5 h-5 rounded-full bg-white transition-transform ${draft[r.key] ? 'translate-x-5' : ''}`} />
                    </span>
                    <span className="w-8 text-left">{draft[r.key] ? translate('On') : translate('Off')}</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <input
                      id={`rule-${r.key}`} type="number" inputMode="numeric" min="0" step="1" className="input w-36 text-right"
                      aria-describedby={r.help ? `rule-${r.key}-help` : undefined}
                      value={draft[r.key]}
                      onChange={(e) => set(r.key, e.target.value === '' ? '' : Number(e.target.value))}
                    />
                    <span className="text-sm text-on-surface-variant w-20">{r.unit}</span>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      ))}
      <div className="card p-4 sticky bottom-3 z-10 flex items-center justify-between gap-3 flex-wrap">
        <div role="status" className={`text-sm font-medium ${msg ? (msg.ok ? 'text-tertiary' : 'text-error') : 'text-on-surface-variant'}`}>
          {msg?.text || (count > 0 ? translate('{count} unsaved change(s)', { count }) : translate('No unsaved changes.'))}
        </div>
        <div className="flex gap-2">
          <button type="button" className="btn-secondary" disabled={count === 0 || busy} onClick={() => { setDraft(data.rules); setMsg(null); }}>{translate("Discard")}</button>
          <button type="button" className="btn-primary disabled:opacity-60" disabled={count === 0 || invalid || busy} onClick={save}>{translate("Save rules")}</button>
        </div>
      </div>
    </div>
  );
}
