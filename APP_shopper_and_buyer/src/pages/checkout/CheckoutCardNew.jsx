import { useNavigate, useLocation } from 'react-router-dom';
import Icon from '../../components/Icon';
import { t as translate } from '../../i18n/core';

// Card payment is paused: cash on delivery is the only active payment
// method. This route stays registered so old links/deep links land on
// an honest notice instead of a card form that would promise a method
// checkout no longer offers.
export default function CheckoutCardNew() {
  const navigate = useNavigate();
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  const rawReturn = params.get('return') || '/checkout/payment';
  // Internal paths only — never navigate to an attacker-supplied URL.
  const returnTo = rawReturn.startsWith('/') && !rawReturn.startsWith('//') ? rawReturn : '/checkout/payment';

  return (
    <div className="pt-4 space-y-5">
      <header className="flex items-center justify-between">
        <button type="button" onClick={() => navigate(returnTo)} className="w-11 h-11 -ml-2 flex items-center justify-center" aria-label={translate("Back")}><Icon name="arrow_back" className="text-[24px]" /></button>
        <h1 className="font-bold text-lg">{translate("Payment method")}</h1>
        <span className="w-11" />
      </header>

      <div className="card p-5 space-y-3 text-center">
        <Icon name="payments" className="text-primary text-[36px] mx-auto" />
        <p className="font-semibold">{translate("Credit / Debit card")} {translate("(paused)")}</p>
        <p className="text-sm text-on-surface-variant">
          {translate("Cash on delivery is the only payment method available right now. Card, PayPal and mobile money are paused.")}
        </p>
        <button type="button" onClick={() => navigate(returnTo)} className="btn-primary w-full min-h-[44px] py-3">
          {translate("Back to payment")}
        </button>
      </div>
    </div>
  );
}
