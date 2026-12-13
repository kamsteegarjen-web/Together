import { useState } from 'react';
import { supabase, configured } from '../lib/supabase';
import { LANGS, useI18n, type Lang } from '../lib/i18n';
import { Field } from '../components/ui';

export default function Login({ setLang }: { setLang: (l: Lang) => void }) {
  const { t, lang } = useI18n();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const explain = (msg: string) => {
    const m = msg.toLowerCase();
    if (m.includes('database error') || m.includes('invitation') || m.includes('signups not allowed')) return t('notInvited');
    if (m.includes('rate') || m.includes('seconds')) return t('rateLimited');
    if (m.includes('expired') || m.includes('invalid') || m.includes('token')) return t('badCode');
    return t('error');
  };

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr('');
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim().toLowerCase(),
      options: { shouldCreateUser: true, emailRedirectTo: window.location.origin },
    });
    setBusy(false);
    if (error) setErr(explain(error.message)); else setStep('code');
  };
  const verify = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr('');
    const { error } = await supabase.auth.verifyOtp({ email: email.trim().toLowerCase(), token: code.trim(), type: 'email' });
    setBusy(false);
    if (error) setErr(explain(error.message));
  };

  return (
    <div className="login">
      <div className="login-card">
        <div className="brand-mark" aria-hidden="true"><span /><span /></div>
        <p className="eyebrow">{t('subtitle')}</p>
        <h1>{t('signInTitle')}</h1>
        <p className="muted">{t('signInIntro')}</p>
        {!configured ? <p className="notice">{t('notConfigured')}</p> : step === 'email' ? (
          <form onSubmit={send}>
            <Field label={t('email')}>{(id) => <input id={id} type="email" required autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} />}</Field>
            <button className="primary wide" disabled={busy}>{t('sendCode')}</button>
          </form>
        ) : (
          <form onSubmit={verify}>
            <p className="notice">{t('codeSent', { email })}</p>
            <Field label={t('code')}>{(id) => <input id={id} required autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6,10}" maxLength={10} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />}</Field>
            <button className="primary wide" disabled={busy}>{t('verify')}</button>
            <button type="button" className="link" onClick={() => { setStep('email'); setCode(''); setErr(''); }}>{t('otherEmail')}</button>
          </form>
        )}
        {err && <p className="error" role="alert">{err}</p>}
        <div className="lang-switch" role="group" aria-label="Language">
          {LANGS.map((l) => <button key={l.code} className={l.code === lang ? 'on' : ''} onClick={() => setLang(l.code)}>{l.label}</button>)}
        </div>
        <p className="tagline">{t('tagline')}</p>
      </div>
    </div>
  );
}
