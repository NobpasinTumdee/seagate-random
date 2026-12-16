import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { th } from './th';
import { en } from './en';
import type { Lang } from '../core/format/prizeLabel';
import { prizeLabel } from '../core/format/prizeLabel';
import { formatDateTime } from '../core/format/datetime';
import type { Prize } from '../core/types';

type Dict = typeof th;
export type StrKey = { [K in keyof Dict]: Dict[K] extends string ? K : never }[keyof Dict];
export type ArrKey = { [K in keyof Dict]: Dict[K] extends string[] ? K : never }[keyof Dict];
export type Params = Record<string, string | number>;

const DICTS: Record<Lang, Dict> = { th, en };
const LS_KEY = 'luckydraw.lang';

export function interpolate(s: string, params?: Params): string {
  if (!params) return s;
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (k in params ? String(params[k]) : m));
}

export interface I18n {
  lang: Lang;
  setLang: (l: Lang) => void;
  toggleLang: () => void;
  t: (key: StrKey, params?: Params) => string;
  tArr: (key: ArrKey) => string[];
  num: (n: number) => string;
  date: (iso: string | undefined, withSeconds?: boolean) => string;
  prize: (p: Prize) => string;
}

const Ctx = createContext<I18n | null>(null);

function readLang(): Lang {
  try {
    const v = localStorage.getItem(LS_KEY);
    return v === 'en' ? 'en' : 'th';
  } catch {
    return 'th';
  }
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(readLang);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    try {
      localStorage.setItem(LS_KEY, l);
    } catch {
      // ignore
    }
  }, []);
  const value = useMemo<I18n>(() => {
    const d = DICTS[lang];
    return {
      lang,
      setLang,
      toggleLang: () => setLang(lang === 'th' ? 'en' : 'th'),
      t: (key, params) => interpolate(d[key] as string, params),
      tArr: (key) => d[key] as string[],
      num: (n) => n.toLocaleString(lang === 'th' ? 'th-TH' : 'en-US', { maximumFractionDigits: 3 }),
      date: (iso, withSeconds) => formatDateTime(iso, lang, withSeconds),
      prize: (p) => prizeLabel(p, lang),
    };
  }, [lang, setLang]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useT(): I18n {
  const v = useContext(Ctx);
  if (!v) throw new Error('useT outside LanguageProvider');
  return v;
}
