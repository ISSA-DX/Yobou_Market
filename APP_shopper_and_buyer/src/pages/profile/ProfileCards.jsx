import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../api';
import Icon from '../../components/Icon';
import { useApi, RetryError } from '../../useApi.jsx';
import { t as translate } from '../../i18n/core';

const BRAND_ICON = {
  visa: 'credit_card',
  mastercard: 'credit_card',
  amex: 'credit_card',
  discover: 'credit_card',
  card: 'credit_card',
};

export default function ProfileCards() {
  const navigate = useNavigate();
  const { data, error, loading, refetch } = useApi('/api/payments');
  const [busyId, setBusyId] = useState(null);

  const methods = Array.isArray(data?.methods) ? data.methods : [];

  async function setDefault(id) {
    setBusyId(id);
    try {
      await api(`/api/payments/${id}/default`, { method: 'PATCH' });
      await refetch();
    } finally {
      setBusyId(null);
    }
  }

  async function remove(id) {
    setBusyId(id);
    try {
      await api(`/api/payments/${id}`, { method: 'DELETE' });
      await refetch();
    } finally {
      setBusyId(null);
    }
  }

  if (loading && !data) return <div className="p-8 text-center text-on-surface-variant">{translate("Loading…")}</div>;
  if (error && !data) return <RetryError message={translate("Couldn't load payment methods.")} onRetry={refetch} />;

  return (
    <div className="px-4 pt-4 pb-6 max-w-screen-md mx-auto">
      <header className="flex items-center justify-between mb-5">
        <button type="button" onClick={() => navigate('/profile')} className="w-11 h-11 -ml-2 flex items-center justify-center" aria-label={translate("Back")}><Icon name="arrow_back" className="text-[24px]" /></button>
        <h1 className="font-bold text-lg">{translate("Payment methods")}</h1>
        <span className="w-10" />
      </header>

      {/* Card payment is paused (cash on delivery only): adding a card
          would promise a checkout method that is not available. Saved
          cards below can still be removed. */}
      <div className="card p-4 mb-4 space-y-1">
        <p className="font-semibold flex items-center gap-2"><Icon name="payments" className="text-primary" /> {translate("Cash on delivery")}</p>
        <p className="text-sm text-on-surface-variant">{translate("Cash on delivery is the only payment method available right now. Card, PayPal and mobile money are paused.")}</p>
      </div>
      <button
        type="button"
        disabled
        aria-disabled="true"
        className="w-full min-h-[44px] card p-4 flex items-center justify-center gap-2 text-on-surface-variant font-semibold mb-4 opacity-60 cursor-not-allowed"
      >
        <Icon name="add" />
        {translate("Add new card")} {translate("(paused)")}
      </button>

      <div className="reveal-stagger stagger-flip space-y-3">
        {methods.map((m) => (
          <div key={m.id} className={`card p-4 flex items-center gap-3 relative ${m.isDefault ? 'border-primary/40' : ''}`}>
            <div className="w-12 h-12 rounded-lg bg-surface-low flex items-center justify-center text-primary">
              <Icon name={BRAND_ICON[m.brand] || 'credit_card'} className="text-[28px]" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="font-semibold capitalize">{m.brand} {translate("ending in")} {m.last4}</div>
              <div className="text-sm text-on-surface-variant">{translate("Expires")} {m.expiryMonth}/{m.expiryYear}</div>
            </div>
            <div className="flex flex-col items-end gap-2">
              {m.isDefault ? (
                <span className="chip bg-primary/10 text-primary border-0 text-[10px]">{translate("Default")}</span>
              ) : (
                <button
                  onClick={() => setDefault(m.id)}
                  disabled={busyId === m.id}
                  className="text-xs text-primary font-semibold px-3 min-h-[44px] rounded bg-primary/10 disabled:opacity-50"
                > {translate("Set default")} </button>
              )}
              <button
                onClick={() => remove(m.id)}
                disabled={busyId === m.id}
                className="text-xs text-error font-semibold px-3 min-h-[44px] rounded bg-error/10 disabled:opacity-50"
              > {translate("Remove")} </button>
            </div>
          </div>
        ))}
        {methods.length === 0 && (
          <div className="text-center py-12 text-on-surface-variant">
            <Icon name="credit_card" className="text-[44px] mx-auto" />
            <p className="mt-2">{translate("No saved cards yet.")}</p>
          </div>
        )}
      </div>
    </div>
  );
}
