import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useT } from '../i18n';
import { useAppData } from '../state/AppData';
import { Button } from '../components/Button';
import s from './pages.module.css';

/** `?debug=1` may sit before the hash (…/?debug=1#/dev/simulate) or inside it (…#/dev/simulate?debug=1). */
export function isDebug(routerSearch: string): boolean {
  const on = (q: string) => new URLSearchParams(q).get('debug') === '1';
  return on(routerSearch) || on(window.location.search);
}

export function Shell() {
  const { t, toggleLang, lang } = useT();
  const { ctx, lock } = useAppData();
  const loc = useLocation();
  const debug = isDebug(loc.search) || sessionStorage.getItem('luckydraw.debug') === '1';
  const q = debug ? '?debug=1' : '';
  return (
    <div className={s.shell}>
      <header className={`${s.topbar} no-print`}>
        <span className={s.brand}>{t('app.name')}</span>
        <nav className={s.nav}>
          <NavLink to={`/${q}`} end>
            {t('nav.stage')}
          </NavLink>
          <NavLink to={`/setup${q}`}>{t('nav.setup')}</NavLink>
          <NavLink to={`/roster${q}`}>{t('nav.roster')}</NavLink>
          <NavLink to={`/history${q}`}>{t('nav.history')}</NavLink>
          <NavLink to={`/settings${q}`}>{t('nav.settings')}</NavLink>
          {debug ? <NavLink to="/dev/simulate?debug=1">{t('nav.simulate')}</NavLink> : null}
        </nav>
        <span className="spacer" />
        {ctx.rehearsal ? <span className="badge badge-orange">{t('common.rehearsalBadge')}</span> : null}
        {lock === 'viewer' ? <span className="badge badge-red">{t('err.viewOnly')}</span> : null}
        <Button size="small" onClick={toggleLang} title="L">
          {lang === 'th' ? 'TH · en' : 'th · EN'}
        </Button>
      </header>
      <main className={s.main}>
        <Outlet />
      </main>
    </div>
  );
}
