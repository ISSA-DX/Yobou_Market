import { t as translate } from '../i18n/core';
import Icon from './Icon';


const TRUST_SIGNALS = [

  { icon: 'verified_user', label: 'Secure checkout', desc: 'Encrypted payments' },

  { icon: 'local_shipping', label: 'Delivery', desc: 'Delivery fee to be confirmed' },

  { icon: 'payments', label: 'Pay on delivery', desc: 'Cash when your order arrives' },

  { icon: 'sync_alt', label: 'Easy returns', desc: '15-day policy' },

  { icon: 'support_agent', label: '24/7 support', desc: 'Always here' },

];


/**
 * Horizontal trust strip placed high on the homepage.
 *
 * Gives shoppers the confidence signals that reduce homepage bounce
 * (inspired by Jumia, AliExpress, and Shopify storefront patterns).
 *
 * NOTE (2026-12): the delivery fee in FCFA is undecided (see
 * APP_shopper_and_buyer/src/lib/currency.js — STANDARD_SHIPPING_FCFA
 * is null), so no free-delivery or amount claim is shown here, and
 * payment is cash on delivery only (card/mobile money paused).
 */
export default function TrustStrip() {

  return (
    <div className="relative -mx-4">

      <div className="flex gap-2 overflow-x-auto no-scrollbar scroll-smooth px-4 pb-1">

        {TRUST_SIGNALS.map((s) => (

          <div
            key={translate(s.label)}
            className="snap-start flex items-center gap-2 px-3 py-2 rounded-lg bg-white border border-outline-variant/20 shadow-sm min-w-[150px]"
          >

            <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center shrink-0">

              <Icon name={s.icon} className="text-[18px] text-primary" />

            </div>

            <div className="min-w-0">

              <div className="text-[11px] font-bold text-on-surface leading-tight">{translate(s.label)}</div>

              <div className="text-[10px] text-on-surface-variant leading-tight">{translate(s.desc)}</div>

            </div>

          </div>

        ))}

      </div>

    </div>

  );

}
