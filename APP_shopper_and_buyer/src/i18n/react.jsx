import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  SUPPORTED_LANGUAGES,
  getLanguage,
  setLanguage,
  subscribeLanguage,
  t,
} from './core';

const I18nContext = createContext({ language: getLanguage(), setLanguage, t });

/**
 * Wrap the app once (main.jsx). On language change the tree remounts
 * (key={language}) so every t() call — including module-level helpers,
 * toasts and status labels — re-renders in the new language instantly,
 * with no restart and no reload. Durable state lives in zustand /
 * localStorage, so remounting loses no cart, session or preferences.
 */
export function I18nProvider({ children }) {
  const [language, setLanguageState] = useState(getLanguage());
  useEffect(() => subscribeLanguage(setLanguageState), []);
  return (
    <I18nContext.Provider value={{ language, setLanguage, t }}>
      <React.Fragment key={language}>{children}</React.Fragment>
    </I18nContext.Provider>
  );
}

export function useI18n() {
  return useContext(I18nContext);
}

export function useTranslation() {
  const { language, setLanguage: changeLanguage } = useI18n();
  return { t, language, setLanguage: changeLanguage, i18n: { language, changeLanguage } };
}

/**
 * Settings language picker (Français / English). Switching applies
 * immediately to the whole app; onChange lets the host screen persist
 * the choice to the user profile server-side.
 */
export function LanguageSettings({ onChange, disabled = false, className = '' }) {
  const { language } = useI18n();
  return (
    <div className={className} role="group" aria-label={t('Language')}>
      <div className="grid grid-cols-2 gap-3">
        {SUPPORTED_LANGUAGES.map((option) => {
          const active = language === option.code;
          return (
            <button
              key={option.code}
              type="button"
              disabled={disabled}
              aria-pressed={active}
              onClick={() => {
                // Explicit user choice (login / onboarding / settings):
                // applies everywhere immediately, persists across
                // restart and login/logout, and wins over the server
                // profile language (store.js syncs the profile to it).
                setLanguage(option.code, { explicit: true });
                if (onChange) onChange(option.code);
              }}
              className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-left transition ${
                active
                  ? 'border-primary bg-primary/5 text-primary'
                  : 'border-outline-variant/40 hover:bg-surface-low text-on-surface'
              } ${disabled ? 'opacity-60' : ''}`}
            >
              <span className="text-sm font-medium">{option.name}</span>
              {active && <span aria-hidden="true">✓</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
