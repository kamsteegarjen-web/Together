import { useEffect, useState } from 'react';
import { useStore, today } from '../lib/store';
import { useI18n } from '../lib/i18n';
import { PILLAR_GLYPH, daysUntil, go } from '../lib/constants';
import { Empty, Field } from '../components/ui';

export default function Today() {
  const { t, fmtDate } = useI18n();
  const { me, partner, household, data, userId, update, nameOf } = useStore();
  const [vision, setVision] = useState(household?.vision ?? '');
  const [move, setMove] = useState(household?.target_move_date ?? '');
  const [editing, setEditing] = useState(false);
  useEffect(() => { if (!editing) { setVision(household?.vision ?? ''); setMove(household?.target_move_date ?? ''); } }, [household, editing]);

  const hour = new Date().getHours();
  const greet = hour < 12 ? 'goodMorning' : hour < 18 ? 'goodAfternoon' : 'goodEvening';
  const upcoming = data.events.filter((e) => (e.ends_on ?? e.starts_on) >= today())
    .sort((a, b) => a.starts_on.localeCompare(b.starts_on)).slice(0, 4);
  const awaiting = data.decisions.filter((d) => d.status === 'open'
    && !data.decision_votes.some((v) => v.decision_id === d.id && v.user_id === userId));
  const focus = data.goals.filter((g) => g.horizon === '90d' && !g.owner_id && g.status === 'active');
  const lastAppreciation = data.appreciations.filter((a) => a.author_id !== userId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  const road = data.roadmap_items;
  const done = road.filter((r) => r.done).length;
  const days = household?.target_move_date ? daysUntil(household.target_move_date) : null;

  const saveVision = async () => {
    if (!household) return;
    // households have no version column; last write wins for this single shared field
    const ok = await update('households', { ...household, version: undefined }, { vision, target_move_date: move || null });
    if (ok) setEditing(false);
  };

  return (
    <div className="stack">
      <section className="hero">
        <p className="eyebrow">{fmtDate(new Date(), { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        <h1>{t(greet, { name: me?.display_name ?? '' })}</h1>
        {days !== null && days >= 0 && <p className="countdown">{t('daysToGo', { n: days })} · {fmtDate(household!.target_move_date)}</p>}
      </section>

      <section className="card vision">
        <div className="card-head">
          <h2>{t('ourVision')}</h2>
          {!editing && <button className="link" onClick={() => setEditing(true)}>{t('edit')}</button>}
        </div>
        {editing ? (
          <>
            <Field label={t('ourVision')}>{(id) => <textarea id={id} value={vision} maxLength={4000} placeholder={t('visionPlaceholder')} onChange={(e) => setVision(e.target.value)} />}</Field>
            <Field label={t('targetMove')}>{(id) => <input id={id} type="date" value={move} onChange={(e) => setMove(e.target.value)} />}</Field>
            <div className="actions"><button className="ghost" onClick={() => setEditing(false)}>{t('cancel')}</button><button className="primary" onClick={saveVision}>{t('save')}</button></div>
          </>
        ) : (
          <p className="vision-text">{household?.vision || <span className="muted">{t('visionPlaceholder')}</span>}</p>
        )}
      </section>

      <div className="grid-2">
        <section className="card">
          <h2>{t('focus90')}</h2>
          {focus.length ? <ul className="plain">{focus.map((g) => <li key={g.id}><span className="glyph">{PILLAR_GLYPH[g.pillar as keyof typeof PILLAR_GLYPH]}</span>{g.title}</li>)}</ul> : <Empty />}
          <button className="link" onClick={() => go('goals')}>{t('nav_goals')} →</button>
        </section>

        <section className="card">
          <h2>{t('roadTogether')}</h2>
          <p className="big-soft">{t('stepsDone', { done, total: road.length })}</p>
          <div className="bar" aria-hidden="true"><span style={{ width: `${road.length ? (done / road.length) * 100 : 0}%` }} /></div>
          <button className="link" onClick={() => go('roadmap')}>{t('nav_roadmap')} →</button>
        </section>

        <section className="card">
          <h2>{t('upcoming')}</h2>
          {upcoming.length ? (
            <ul className="plain dated">{upcoming.map((e) => (
              <li key={e.id}><time>{fmtDate(e.starts_on, { day: 'numeric', month: 'short' })}</time><span>{e.title}</span></li>
            ))}</ul>
          ) : <Empty />}
          <button className="link" onClick={() => go('calendar')}>{t('nav_calendar')} →</button>
        </section>

        <section className="card">
          <h2>{t('awaitingYou')}</h2>
          {awaiting.length ? <ul className="plain">{awaiting.map((d) => <li key={d.id}>{d.title}</li>)}</ul> : <Empty />}
          <button className="link" onClick={() => go('decisions')}>{t('nav_decisions')} →</button>
        </section>
      </div>

      {lastAppreciation && (
        <section className="card appreciation-card">
          <h2>{t('latestAppreciation')}</h2>
          <blockquote>{lastAppreciation.body}</blockquote>
          <p className="muted">— {nameOf(lastAppreciation.author_id) ?? partner?.display_name}</p>
        </section>
      )}

      <section className="card ritual">
        <h2>{t('weeklyRitual')}</h2>
        <p>{t('weeklyRitualText')}</p>
        <button className="primary" onClick={() => go('together')}>{t('startCheckin')}</button>
      </section>
    </div>
  );
}
