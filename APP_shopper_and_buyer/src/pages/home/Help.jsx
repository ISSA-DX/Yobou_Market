import { Link } from 'react-router-dom';

import Icon from '../../components/Icon';
import { t as translate } from '../../i18n/core';


const FAQS = [

  { q: 'How do I track my order?', a: 'Go to Orders and tap any order to see live tracking and status updates.' },

  { q: 'What payment methods are accepted?', a: 'Cash on delivery is the only payment method available right now. Card, PayPal and mobile money are paused.' },

  { q: 'How do I become a seller?', a: 'Tap “Become a Partner” on the login screen and submit your business details for approval.' },

  { q: 'How can I contact support?', a: 'Email support@yobou.market.' },

];

export default function Help() {

  return (
    <div className="px-4 pt-4 pb-6 space-y-5">

      <header className="flex items-center gap-2">
        <Link to="/home" className="w-11 h-11 -ml-2 flex items-center justify-center" aria-label={translate("Back")}><Icon name="arrow_back" className="text-[24px]" /></Link>
        <h1 className="text-headline-md font-bold flex-1">{translate("Help & Support")}</h1>

      </header>

      <div className="reveal reveal-zoom anim-shine relative overflow-hidden card p-5 bg-gradient-to-br from-primary to-primary-container text-white">

        <h2 className="font-bold text-headline-md text-white">{translate("Need help?")}</h2>

        <p className="mt-1 opacity-90">{translate("Our support team is available 24/7 to assist you.")}</p>

        <div className="mt-4 flex gap-3">
          <a href="mailto:support@yobou.market" className="btn-secondary flex-1 min-h-[44px] py-2">{translate("Email support")}</a>
        </div>

      </div>

      <div className="reveal-stagger stagger-up space-y-3">

        {FAQS.map((f, i) => (
          <div key={i} className="card p-4">
            <div className="font-semibold">{translate(f.q)}</div>
            <div className="mt-1 text-sm text-on-surface-variant">{translate(f.a)}</div>
          </div>
        ))}

      </div>

    </div>

  );

}
