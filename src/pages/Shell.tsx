import { NavLink, Outlet } from 'react-router-dom';
import { useT } from '../i18n';
import { useAppData } from '../state/AppData';
import { Button } from '../components/Button';
import s from './pages.module.css';

export function Shell() {
  const { t, toggleLang, lang } = useT();
  const { ctx, lock } = useAppData();
  return (
    <div className={s.shell}>
      <header className={`${s.topbar} no-print`}>
        <span className={s.brand}>{t('app.name')}</span>
        <nav className={s.nav}>
          <NavLink to="/" end>
            {t('nav.stage')}
          </NavLink>
          <NavLink to="/setup">{t('nav.setup')}</NavLink>
          <NavLink to="/roster">{t('nav.roster')}</NavLink>
          <NavLink to="/history">{t('nav.history')}</NavLink>
          <NavLink to="/settings">{t('nav.settings')}</NavLink>
          <NavLink to="/simulate">{t('nav.simulate')}</NavLink>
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
