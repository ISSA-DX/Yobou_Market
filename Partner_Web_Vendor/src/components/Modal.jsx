// Simple modal — backdrop + card, dismiss by clicking backdrop or pressing Esc.
import { useEffect } from 'react';
import Icon from './Icon';
import { t as translate } from '../i18n/core';

export default function Modal({ open, onClose, title, children, footer, size = 'md' }) {
  useEffect(() => {
    if (!open) return undefined;
    function onKey(e) { if (e.key === 'Escape') onClose?.(); }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const widthClass =
    size === 'sm' ? 'max-w-sm' :
    size === 'lg' ? 'max-w-2xl' :
    'max-w-md';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40" onClick={onClose}>
      <div
        className={`bg-white rounded-xl shadow-2xl w-full ${widthClass} max-h-[90vh] flex flex-col overflow-hidden`}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === 'string' ? title : undefined}
      >
        <div className="flex items-center justify-between px-5 py-3 border-b border-outline-variant/30">
          <h2 className="font-bold text-lg">{title}</h2>
          <button onClick={onClose} className="p-1 min-w-[44px] min-h-[44px] rounded-md hover:bg-surface-low flex items-center justify-center" aria-label={translate("Close")}>
            <Icon name="close" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto flex-1">{children}</div>
        {footer && (
          <div className="px-5 py-3 border-t border-outline-variant/30 flex justify-end gap-2 bg-surface-low">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}