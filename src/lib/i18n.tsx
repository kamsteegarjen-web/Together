import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { D, type Key } from './dictionary';

export type Lang = 'en' | 'ru' | 'nl';
export const LANGS: { code: Lang; label: string }[] = [
  { code: 'en', label: 'English' },
  { code: 'ru', label: 'Русский' },
  { code: 'nl', label: 'Nederlands' },
];
const IDX: Record<Lang, number> = { en: 0, ru: 1, nl: 2 };
const LOCALE: Record<Lang, string> = { en: 'en-GB', ru: 'ru-RU', nl: 'nl-NL' };

export function guessLang(): Lang {
  try {
    const saved = localStorage.getItem('together.lang');
    if (saved === 'en' || saved === 'ru' || saved === 'nl') return saved;
  } catch { /* storage unavailable */ }
  const nav = (navigator.language || 'en').slice(0, 2);
  return nav === 'ru' || nav === 'nl' ? nav : 'en';
}

export type T = (key: Key, vars?: Record<string, string | number>) => string;

interface I18n {
  lang: Lang;
  locale: string;
  t: T;
  fmtDate: (d: string | Date, opts?: Intl.DateTimeFormatOptions) => string;
  fmtMoney: (n: number, currency: string) => string;
}

const Ctx = createContext<I18n | null>(null);

export function I18nProvider({ lang, children }: { lang: Lang; children: ReactNode }) {
  const value = useMemo<I18n>(() => {
    const locale = LOCALE[lang];
    const t: T = (key, vars) => {
      let s: string = D[key]?.[IDX[lang]] ?? D[key]?.[0] ?? key;
      if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
      return s;
    };
    return {
      lang,
      locale,
      t,
      fmtDate: (d, opts = { day: 'numeric', month: 'short', year: 'numeric' }) => {
        const date = typeof d === 'string' ? new Date(d.length === 10 ? d + 'T12:00:00' : d) : d;
        return new Intl.DateTimeFormat(locale, opts).format(date);
      },
      fmtMoney: (n, currency) => {
        try {
          return new Intl.NumberFormat(locale, { style: 'currency', currency, maximumFractionDigits: 0 }).format(n);
        } catch {
          return `${Math.round(n)} ${currency}`;
        }
      },
    };
  }, [lang]);
  if (typeof document !== 'undefined') document.documentElement.lang = lang;
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useI18n(): I18n {
  const v = useContext(Ctx);
  if (!v) throw new Error('I18nProvider missing');
  return v;
}
