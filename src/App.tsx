import { useEffect, useState, type ComponentType } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase, configured } from './lib/supabase';
import { I18nProvider, LANGS, guessLang, useI18n, type Lang } from './lib/i18n';
import { DataProvider, useStore } from './lib/store';
import { ROUTES, go, type Route } from './lib/constants';
import { Icon, Toasts } from './components/ui';
import Login from './pages/Login';
import Today from './pages/Today';
import Roadmap from './pages/Roadmap';
import Goals from './pages/Goals';
import Calendar from './pages/Calendar';
import Decisions from './pages/Decisions';
import Money from './pages/Money';
import Together from './pages/Together';
import Health from './pages/Health';
import Journal from './pages/Journal';
import Settings from './pages/Settings';

const PAGES: Record<Route, ComponentType> = {
  today: Today, roadmap: Roadmap, goals: Goals, calendar: Calendar, decisions: Decisions,
  money: Money, together: Together, health: Health, journal: Journal, settings: Settings,
};
const MOBILE_MAIN: Route[] = ['today', 'roadmap', 'together', 'money'];

function useRoute(): Route {
  const read = () => {
    const r = window.location.hash.replace(/^#\/?/, '') as Route;
    return ROUTES.includes(r) ? r : 'today';
  };
  const [route, setRoute] = useState<Route>(read);
  useEffect(() => {
    const h = () => { setRoute(read()); window.scrollTo({ top: 0 }); };
    window.addEventListener('hashchange', h);
    return () => window.removeEventListener('hashchange', h);
  }, []);
  return route;
}

export default function App() {
  const [session, setSession] = useState<Session | null | undefined>(configured ? undefined : null);
  const [lang, setLangState] = useState<Lang>(guessLang);
  const setLang = (l: Lang) => { setLangState(l); try { localStorage.setItem('together.lang', l); } catch { /* ignore */ } };

  useEffect(() => {
    if (!configured) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  if (session === undefined) return <I18nProvider lang={lang}><Splash /></I18nProvider>;
  if (!session) return <I18nProvider lang={lang}><Login setLang={setLang} /></I18nProvider>;
  return (
    <DataProvider key={session.user.id} session={session} messages={{ conflict: 'conflict', error: 'error' }}>
      <LangBridge fallback={lang} onLang={setLang} />
    </DataProvider>
  );
}

// The signed-in user's language comes from their own profile (independent per partner).
function LangBridge({ fallback, onLang }: { fallback: Lang; onLang: (l: Lang) => void }) {
  const { me } = useStore();
  const lang = (me?.language as Lang) ?? fallback;
  useEffect(() => { if (me?.language) onLang(me.language as Lang); }, [me?.language]); // eslint-disable-line react-hooks/exhaustive-deps
  return <I18nProvider lang={lang}><Shell /></I18nProvider>;
}

function Splash() {
  const { t } = useI18n();
  return <div className="splash"><div className="brand-mark"><span /><span /></div><p>{t('loading')}</p></div>;
}

function Shell() {
  const { t, lang } = useI18n();
  const { ready, me, sync, update } = useStore();
  const route = useRoute();
  const [moreOpen, setMoreOpen] = useState(false);
  useEffect(() => setMoreOpen(false), [route]);

  if (!ready) return <Splash />;
  if (!me) {
    return (
      <div className="splash">
        <p>{t('noProfile')}</p>
        <button className="secondary" onClick={() => supabase.auth.signOut()}>{t('signOut')}</button>
      </div>
    );
  }
  const Page = PAGES[route];
  const label = (r: Route) => t(`nav_${r}`);

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand"><div className="brand-mark small"><span /><span /></div><div><b>{t('appName')}</b><small>{t('subtitle')}</small></div></div>
        <nav aria-label="Main">
          {ROUTES.map((r) => (
            <a key={r} href={`#/${r}`} className={route === r ? 'active' : ''} aria-current={route === r ? 'page' : undefined}>
              <Icon name={r} /> <span>{label(r)}</span>
            </a>
          ))}
        </nav>
        <SyncBadge sync={sync} />
      </aside>

      <div className="main-col">
        <header className="topbar">
          <div className="brand compact"><div className="brand-mark small"><span /><span /></div><b>{t('appName')}</b></div>
          <SyncBadge sync={sync} />
          <select className="lang-mini" aria-label={t('language')} value={lang}
            onChange={(e) => update('profiles', { ...me, version: undefined }, { language: e.target.value })}>
            {LANGS.map((l) => <option key={l.code} value={l.code}>{l.code.toUpperCase()}</option>)}
          </select>
        </header>
        <main id="content"><Page /></main>
      </div>

      <nav className="bottom-nav" aria-label="Main">
        {MOBILE_MAIN.map((r) => (
          <a key={r} href={`#/${r}`} className={route === r ? 'active' : ''}><Icon name={r} /><span>{label(r)}</span></a>
        ))}
        <button className={!MOBILE_MAIN.includes(route) ? 'active' : ''} onClick={() => setMoreOpen(!moreOpen)} aria-expanded={moreOpen}>
          <Icon name="more" /><span>{t('more')}</span>
        </button>
      </nav>
      {moreOpen && (
        <div className="more-sheet" onClick={() => setMoreOpen(false)}>
          <div className="more-grid" onClick={(e) => e.stopPropagation()}>
            {ROUTES.filter((r) => !MOBILE_MAIN.includes(r)).map((r) => (
              <button key={r} className={route === r ? 'active' : ''} onClick={() => { go(r); setMoreOpen(false); }}><Icon name={r} size={24} /><span>{label(r)}</span></button>
            ))}
          </div>
        </div>
      )}
      <Toasts />
    </div>
  );
}

function SyncBadge({ sync }: { sync: string }) {
  const { t } = useI18n();
  return <span className={`sync sync-${sync}`} role="status"><i />{t(sync as 'live')}</span>;
}
