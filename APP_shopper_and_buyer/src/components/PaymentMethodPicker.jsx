import Icon from './Icon';
import { t as translate } from '../i18n/core';

// Cash on delivery is the only active payment method. Card, PayPal and
// mobile money are paused: shown disabled and labelled "(paused)" /
// « (en pause) » so shoppers are never promised a method they cannot
// actually use at checkout.
const METHODS = [
  { id: 'COD', label: 'Cash on Delivery', icon: 'local_shipping', sub: 'Pay when your order arrives', paused: false },
  { id: 'CARD', label: 'Credit / Debit card', icon: 'credit_card', sub: 'Visa, Mastercard, Amex', paused: true },
  { id: 'PAYPAL', label: 'PayPal', icon: 'account_balance_wallet', sub: 'You will be redirected', paused: true },
  { id: 'MOBILE_MONEY', label: 'Mobile Money', icon: 'phone_iphone', sub: 'M-Pesa, MTN MoMo, Airtel, Orange', paused: true },
];

export default function PaymentMethodPicker({ value, onChange }) {
  return (
    <div className="space-y-2" role="radiogroup" aria-label={translate("Payment method")}>
      {METHODS.map((m) => {
        const active = !m.paused && value === m.id;
        return (
          <button
            key={m.id}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={m.paused}
            aria-disabled={m.paused || undefined}
            onClick={() => { if (!m.paused) onChange(m.id); }}
            className={`w-full min-h-[44px] flex items-center gap-3 p-4 rounded-lg border transition ${
              m.paused
                ? 'border-outline-variant/30 bg-surface-low opacity-60 cursor-not-allowed'
                : active
                  ? 'border-primary bg-primary/5'
                  : 'border-outline-variant/40 bg-white hover:border-primary/40'
            }`}
          >
            <div className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${active ? 'bg-primary text-white' : 'bg-surface-high text-on-surface-variant'}`}>
              <Icon name={m.icon} className="text-[22px]" />
            </div>
            <div className="flex-1 text-left min-w-0">
              <div className="font-semibold text-on-surface">
                {translate(m.label)}{m.paused ? ` ${translate('(paused)')}` : ''}
              </div>
              <div className="text-label-md text-on-surface-variant">{translate(m.sub)}</div>
            </div>
            <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${active ? 'border-primary' : 'border-outline-variant'}`}>
              {active && <div className="w-2.5 h-2.5 rounded-full bg-primary" />}
            </div>
          </button>
        );
      })}
    </div>
  );
}

export { METHODS as PAYMENT_METHODS };
export function PaymentMethodDisplay({ method }) {
  const m = METHODS.find((x) => x.id === method);
  if (!m) return null;
  return (
    <div className="flex items-center gap-2">
      <Icon name={m.icon} className="text-[18px] text-primary" />
      <span className="text-sm font-medium">{translate(m.label)}</span>
    </div>
  );
}
