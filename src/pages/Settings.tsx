import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useStore } from '../lib/store';
import { LANGS, useI18n, type Lang } from '../lib/i18n';
import { Field, Icon, PageHead } from '../components/ui';

const CURRENCIES = ['EUR', 'USD', 'GBP', 'CHF', 'PLN', 'CZK', 'SEK', 'NOK', 'DKK', 'RUB', 'UAH', 'KZT', 'GEL', 'TRY', 'AED'];

type InstallEvent = Event & { prompt: () => Promise<void> };

export default function Settings() {
  const { t } = useI18n();
  const { me, household, data, userId, update, notify, session } = useStore();
  const [name, setName] = useState(me?.display_name ?? '');
  const [hname, setHname] = useState(household?.name ?? '');
  const [inv, setInv] = useState({ email: '', name: '', language: 'en' as Lang });
  const [confirmText, setConfirmText] = useState('');
  const [busy, setBusy] = useState(false);
  const [installEvt, setInstallEvt] = useState<InstallEvent | null>(null);
  const [pending, setPending] = useState<{ email: string }[]>([]);

  useEffect(() => { setName(me?.display_name ?? ''); }, [me?.display_name]);
  useEffect(() => { setHname(household?.name ?? ''); }, [household?.name]);
  useEffect(() => {
    const h = (e: Event) => { e.preventDefault(); setInstallEvt(e as InstallEvent); };
    window.addEventListener('beforeinstallprompt', h);
    return () => window.removeEventListener('beforeinstallprompt', h);
  }, []);
  const loadPending = async () => {
    const { data: rows } = await supabase.from('invitations').select('email, accepted_at').is('accepted_at', null);
    setPending(rows ?? []);
  };
  useEffect(() => { loadPending(); }, [data.profiles.length]);

  const saveProfile = (patch: Record<string, unknown>) => me && update('profiles', { ...me, version: undefined }, patch);

  const invite = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const { error } = await supabase.rpc('invite_partner', { partner_email: inv.email.trim(), partner_name: inv.name.trim(), partner_language: inv.language });
    setBusy(false);
    if (error) notify(t('error'), 'error');
    else { notify(t('inviteSent', { email: inv.email.trim() })); setInv({ email: '', name: '', language: 'en' }); loadPending(); }
  };

  const exportData = async () => {
    const { data: json, error } = await supabase.rpc('export_my_data');
    if (error) return notify(t('error'), 'error');
    const blob = new Blob([JSON.stringify(json, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `together-export-${new Date().toLocaleDateString('sv-SE')}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  const deleteAccount = async () => {
    if (confirmText !== 'DELETE') return;
    setBusy(true);
    const { error } = await supabase.rpc('delete_my_account');
    if (error) { setBusy(false); notify(t('error'), 'error'); return; }
    await supabase.auth.signOut();
    try { localStorage.clear(); } catch { /* ignore */ }
    window.location.replace('/');
  };

  const seatFree = data.profiles.length + pending.length < 2;

  return (
    <div className="stack narrow">
      <PageHead title={t('nav_settings')} />

      <section className="card">
        <h2>{t('profileSection')}</h2>
        <p className="muted small">{session.user.email}</p>
        <Field label={t('displayName')}>{(id) => (
          <input id={id} maxLength={60} value={name} onChange={(e) => setName(e.target.value)}
            onBlur={() => name.trim() && name.trim() !== me?.display_name && saveProfile({ display_name: name.trim() })} />)}</Field>
        <Field label={t('language')} hint={t('languageNote')}>{(id) => (
          <select id={id} value={me?.language ?? 'en'} onChange={(e) => saveProfile({ language: e.target.value })}>
            {LANGS.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
          </select>)}</Field>
        <Field label={t('currency')}>{(id) => (
          <select id={id} value={me?.currency ?? 'EUR'} onChange={(e) => saveProfile({ currency: e.target.value })}>
            {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>)}</Field>
      </section>

      <section className="card">
        <h2>{t('householdSection')}</h2>
        <Field label={t('householdName')}>{(id) => (
          <input id={id} maxLength={80} value={hname} onChange={(e) => setHname(e.target.value)}
            onBlur={() => household && hname.trim() && hname.trim() !== household.name && update('households', { ...household, version: undefined }, { name: hname.trim() })} />)}</Field>
        <p className="small"><b>{t('members')}:</b> {data.profiles.map((p) => p.display_name + (p.id === userId ? ' ✓' : '')).join(' · ')}</p>
        {pending.map((p) => <p key={p.email} className="notice">{t('pendingInvite', { email: p.email })}</p>)}
        {seatFree && (
          <form onSubmit={invite} className="invite">
            <h3>{t('inviteSection')}</h3>
            <p className="muted small">{t('inviteExplain')}</p>
            <Field label={t('email')}>{(id) => <input id={id} type="email" required autoComplete="off" value={inv.email} onChange={(e) => setInv({ ...inv, email: e.target.value })} />}</Field>
            <div className="row">
              <Field label={t('partnerName')}>{(id) => <input id={id} required maxLength={60} value={inv.name} onChange={(e) => setInv({ ...inv, name: e.target.value })} />}</Field>
              <Field label={t('language')}>{(id) => (
                <select id={id} value={inv.language} onChange={(e) => setInv({ ...inv, language: e.target.value as Lang })}>
                  {LANGS.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
                </select>)}</Field>
            </div>
            <button className="primary" disabled={busy}>{t('invite')}</button>
          </form>
        )}
      </section>

      <section className="card">
        <h2>{t('installSection')}</h2>
        <p className="small">{t('installExplain')}</p>
        {installEvt && <button className="secondary" onClick={() => installEvt.prompt()}>{t('installNow')}</button>}
      </section>

      <section className="card">
        <h2>{t('privacySection')}</h2>
        <p className="small">{t('exportExplain')}</p>
        <button className="secondary" onClick={exportData}><Icon name="download" size={16} /> {t('exportData')}</button>
        <hr />
        <h3 className="danger">{t('deleteAccount')}</h3>
        <p className="small">{t('deleteExplain')}</p>
        <Field label={t('typeDelete')}>{(id) => <input id={id} autoComplete="off" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} />}</Field>
        <button className="danger-btn" disabled={confirmText !== 'DELETE' || busy} onClick={deleteAccount}>{t('deleteAccount')}</button>
      </section>

      <button className="ghost" onClick={() => supabase.auth.signOut()}>{t('signOut')}</button>
    </div>
  );
}
