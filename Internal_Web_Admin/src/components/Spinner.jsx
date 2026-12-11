import { t as translate } from '../i18n/core';
export default function Spinner() {
  return (
    <div className="min-h-screen flex items-center justify-center text-on-surface-variant">
      <span className="material-symbols-outlined text-4xl animate-spin">{translate("progress_activity")}</span>
    </div>
  );
}