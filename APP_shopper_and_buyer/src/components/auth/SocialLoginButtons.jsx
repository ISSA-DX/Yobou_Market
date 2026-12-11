/**
 * SocialLoginButtons — Google / Apple sign-in (NOT YET AVAILABLE).
 *
 * The OAuth flows are not wired yet, so these buttons are deliberately
 * DISABLED: they render no link, no onClick and no navigation to any
 * (fake) sign-in flow. They only signal that Google / Apple sign-in is
 * coming soon. Do NOT re-enable them until a real OAuth integration
 * exists behind each provider.
 *
 * Same props as before ({ loading, showDivider }) so existing callers
 * keep working unchanged.
 */
import Icon from '../Icon';
import { t as translate } from '../../i18n/core';

export default function SocialLoginButtons({ loading = false, showDivider = true }) {
  const disabled = true; // OAuth not wired yet — see header comment.

  return (
    <>
      {showDivider && (
        <div className="my-5 flex items-center gap-3 text-label-md text-on-surface-variant">
          <div className="flex-1 h-px bg-outline-variant/40" /> {translate("OR CONTINUE WITH")} <div className="flex-1 h-px bg-outline-variant/40" />
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          disabled={disabled || loading}
          aria-disabled="true"
          title={translate("Bientôt disponible")}
          className="btn-secondary py-3 disabled:opacity-60 flex items-center justify-center gap-2 cursor-not-allowed"
        >
          <Icon name="account_circle" className="text-[20px]" />
          <span>{translate("Google · Bientôt disponible")}</span>
        </button>
        <button
          type="button"
          disabled={disabled || loading}
          aria-disabled="true"
          title={translate("Bientôt disponible")}
          className="btn-secondary py-3 disabled:opacity-60 flex items-center justify-center gap-2 cursor-not-allowed"
        >
          <Icon name="phone_iphone" className="text-[20px]" />
          <span>{translate("Apple · Bientôt disponible")}</span>
        </button>
      </div>

      <p className="mt-3 text-center text-label-md text-on-surface-variant"> {translate("La connexion Google et Apple arrive bientôt. En attendant, connectez-vous avec votre e-mail et votre mot de passe.")} </p>
    </>
  );
}
