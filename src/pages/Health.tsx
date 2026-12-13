import { useEffect, useState } from 'react';
import { useStore, today } from '../lib/store';
import { useI18n } from '../lib/i18n';
import { Empty, Field, PageHead, Visibility, confirmDelete } from '../components/ui';

export default function Health() {
  const { t, fmtDate } = useI18n();
  const { data, userId, partner, insert, update, remove } = useStore();
  const pname = partner?.display_name ?? '';
  const [day, setDay] = useState(today());
  const existing = data.health_logs.find((h) => h.author_id === userId && h.log_date === day);
  const blank = { sleep_hours: '', exercise_minutes: '', movement: '', nutrition: '', energy: '', notes: '', is_shared: false };
  const [f, setF] = useState(blank);
  useEffect(() => {
    setF(existing ? {
      sleep_hours: existing.sleep_hours ?? '', exercise_minutes: existing.exercise_minutes ?? '', movement: existing.movement,
      nutrition: existing.nutrition, energy: existing.energy ?? '', notes: existing.notes, is_shared: existing.is_shared,
    } : blank);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [day, existing?.id, existing?.version]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const n = (v: string | number) => (v === '' || v === null ? null : Number(v));
    const values = { ...f, sleep_hours: n(f.sleep_hours), exercise_minutes: n(f.exercise_minutes), energy: n(f.energy), log_date: day };
    if (existing) await update('health_logs', existing, values); else await insert('health_logs', values);
  };

  const mine = data.health_logs.filter((h) => h.author_id === userId).sort((a, b) => b.log_date.localeCompare(a.log_date));
  const since = (days: number) => { const d = new Date(); d.setDate(d.getDate() - days + 1); return d.toLocaleDateString('sv-SE'); };
  const last14 = mine.filter((h) => h.log_date >= since(14));
  const sleeps = last14.filter((h) => h.sleep_hours != null).map((h) => Number(h.sleep_hours));
  const avgSleep = sleeps.length ? sleeps.reduce((a, b) => a + b, 0) / sleeps.length : null;
  const active7 = mine.filter((h) => h.log_date >= since(7)).reduce((s, h) => s + (h.exercise_minutes ?? 0), 0);
  const partnerShared = data.health_logs.filter((h) => h.author_id !== userId).sort((a, b) => b.log_date.localeCompare(a.log_date)).slice(0, 7);

  return (
    <div className="stack">
      <PageHead title={t('nav_health')} intro={t('healthIntro')} />
      <div className="grid-2">
        <section className="card">
          <h2>{t('todayLog')}</h2>
          <form onSubmit={submit}>
            <Field label={t('date')}>{(id) => <input id={id} type="date" max={today()} value={day} onChange={(e) => setDay(e.target.value || today())} />}</Field>
            <div className="row">
              <Field label={t('sleepHours')}>{(id) => <input id={id} type="number" min={0} max={24} step={0.5} inputMode="decimal" value={f.sleep_hours} onChange={(e) => setF({ ...f, sleep_hours: e.target.value })} />}</Field>
              <Field label={t('exerciseMinutes')}>{(id) => <input id={id} type="number" min={0} max={1440} step={5} inputMode="numeric" value={f.exercise_minutes} onChange={(e) => setF({ ...f, exercise_minutes: e.target.value })} />}</Field>
              <Field label={t('energy')}>{(id) => (
                <select id={id} value={f.energy} onChange={(e) => setF({ ...f, energy: e.target.value })}>
                  <option value="">—</option>{[1, 2, 3, 4, 5].map((v) => <option key={v} value={v}>{v}</option>)}
                </select>)}</Field>
            </div>
            <Field label={t('movement')}>{(id) => <input id={id} maxLength={300} value={f.movement} onChange={(e) => setF({ ...f, movement: e.target.value })} />}</Field>
            <Field label={t('nutrition')}>{(id) => <textarea id={id} rows={2} maxLength={1000} value={f.nutrition} onChange={(e) => setF({ ...f, nutrition: e.target.value })} />}</Field>
            <Field label={t('notes')}>{(id) => <textarea id={id} rows={2} maxLength={2000} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />}</Field>
            {partner && <label className="check"><input type="checkbox" checked={f.is_shared} onChange={(e) => setF({ ...f, is_shared: e.target.checked })} /> <span>{t('shareWith', { name: pname })}</span></label>}
            <div className="actions left"><button className="primary">{t('save')}</button></div>
          </form>
        </section>
        <section className="card">
          <h2>{t('last14')}</h2>
          <div className="stats two">
            <div><small>{t('avgSleep')}</small><b>{avgSleep === null ? '—' : t('hours', { n: avgSleep.toFixed(1) })}</b></div>
            <div><small>{t('activeWeek')}</small><b>{t('minutes', { n: active7 })}</b></div>
          </div>
          {last14.length ? (
            <ul className="lines">{last14.map((h) => (
              <li key={h.id}>
                <button className="line-btn" onClick={() => setDay(h.log_date)}>
                  <span>{fmtDate(h.log_date, { weekday: 'short', day: 'numeric', month: 'short' })}<small>{[h.movement, h.energy ? `⚡${h.energy}` : ''].filter(Boolean).join(' · ')}</small></span>
                  <span>{h.sleep_hours != null ? t('hours', { n: h.sleep_hours }) : '—'} · {t('minutes', { n: h.exercise_minutes ?? 0 })}</span>
                </button>
                <div className="meta"><Visibility shared={h.is_shared} partnerName={pname} />
                  <button className="link danger small" onClick={() => confirmDelete(t('confirmDelete')) && remove('health_logs', h)}>{t('delete')}</button></div>
              </li>))}
            </ul>) : <Empty />}
        </section>
      </div>
      {partnerShared.length > 0 && (
        <section className="card">
          <h2>{t('partnerShared', { name: pname })}</h2>
          <ul className="lines">{partnerShared.map((h) => (
            <li key={h.id}><div className="line-static">
              <span>{fmtDate(h.log_date)}<small>{h.movement}</small></span>
              <span>{h.sleep_hours != null ? t('hours', { n: h.sleep_hours }) : '—'} · {t('minutes', { n: h.exercise_minutes ?? 0 })}</span>
            </div></li>))}
          </ul>
        </section>
      )}
    </div>
  );
}
