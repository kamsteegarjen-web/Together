import { useState } from 'react';
import { useStore, today } from '../lib/store';
import { useI18n } from '../lib/i18n';
import { PROMPTS } from '../lib/dictionary';
import { PILLARS, PILLAR_GLYPH } from '../lib/constants';
import { Empty, Field, Icon, PageHead, Visibility, confirmDelete } from '../components/ui';

export default function Together() {
  const { t, lang, fmtDate } = useI18n();
  const { data, userId, partner, insert, remove, nameOf } = useStore();
  const pname = partner?.display_name ?? '';
  const [ratings, setRatings] = useState<Record<string, number>>(() => Object.fromEntries(PILLARS.map((p) => [p, 6])));
  const [appreciation, setAppreciation] = useState('');
  const [need, setNeed] = useState('');
  const [share, setShare] = useState(true);
  const [note, setNote] = useState('');
  const [prompt, setPrompt] = useState(() => Math.floor(Math.random() * PROMPTS.en.length));

  const saveCheckin = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await insert('checkins', { ratings, appreciation, need, is_shared: share, checkin_date: today() });
    if (ok) { setAppreciation(''); setNeed(''); }
  };
  const sendAppreciation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!note.trim()) return;
    if (await insert('appreciations', { body: note.trim() })) setNote('');
  };

  const checkins = data.checkins.slice().sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 12);
  const wall = data.appreciations.slice().sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 30);

  return (
    <div className="stack">
      <PageHead title={t('nav_together')} intro={t('togetherIntro')} />

      <section className="card prompt-card">
        <p className="eyebrow">{t('conversationStarter')}</p>
        <p className="prompt">{PROMPTS[lang][prompt]}</p>
        <button className="link" onClick={() => setPrompt((prompt + 1) % PROMPTS[lang].length)}>{t('nextPrompt')} →</button>
      </section>

      <div className="grid-2">
        <section className="card">
          <h2>{t('checkinTitle')}</h2>
          <form onSubmit={saveCheckin}>
            <p className="muted small">{t('scaleHint')}</p>
            {PILLARS.map((p) => (
              <Field key={p} label={`${PILLAR_GLYPH[p]} ${t(`pillar_${p}`)} — ${ratings[p]}`}>{(id) => (
                <input id={id} type="range" min={1} max={10} value={ratings[p]} onChange={(e) => setRatings({ ...ratings, [p]: Number(e.target.value) })} />)}</Field>
            ))}
            <Field label={t('appreciateQ')}>{(id) => <textarea id={id} maxLength={2000} value={appreciation} onChange={(e) => setAppreciation(e.target.value)} />}</Field>
            <Field label={t('needQ')}>{(id) => <textarea id={id} maxLength={2000} value={need} onChange={(e) => setNeed(e.target.value)} />}</Field>
            {partner && <label className="check"><input type="checkbox" checked={share} onChange={(e) => setShare(e.target.checked)} /> <span>{t('shareWith', { name: pname })}</span></label>}
            <div className="actions left"><button className="primary">{t('saveCheckin')}</button></div>
          </form>
        </section>

        <section className="card">
          <h2>{t('appreciationWall')}</h2>
          <form onSubmit={sendAppreciation} className="inline-form">
            <textarea aria-label={t('appreciationWall')} maxLength={2000} rows={2} value={note}
              placeholder={t('appreciationPlaceholder', { name: pname || '…' })} onChange={(e) => setNote(e.target.value)} />
            <button className="primary">{t('send')}</button>
          </form>
          {wall.length ? (
            <ul className="wall">{wall.map((a) => (
              <li key={a.id} className={a.author_id === userId ? 'from-me' : 'from-partner'}>
                <p>{a.body}</p>
                <small>{nameOf(a.author_id)} · {fmtDate(a.created_at)}
                  {a.author_id === userId && <button className="icon-btn" aria-label={t('delete')} onClick={() => confirmDelete(t('confirmDelete')) && remove('appreciations', a)}><Icon name="trash" size={14} /></button>}
                </small>
              </li>))}
            </ul>) : <Empty />}
        </section>
      </div>

      <section className="card">
        <h2>{t('recentCheckins')}</h2>
        {checkins.length ? (
          <ul className="checkins">{checkins.map((c) => (
            <li key={c.id}>
              <div className="card-head">
                <strong>{nameOf(c.author_id)} · {fmtDate(c.checkin_date)}</strong>
                {c.author_id === userId && <Visibility shared={c.is_shared} partnerName={pname} />}
              </div>
              <p className="ratings">{PILLARS.filter((p) => c.ratings?.[p]).map((p) => <span key={p} title={t(`pillar_${p}`)}>{PILLAR_GLYPH[p]} {c.ratings[p]}</span>)}</p>
              {c.appreciation && <p><em>{t('appreciateQ')}</em> {c.appreciation}</p>}
              {c.need && <p><em>{t('needQ')}</em> {c.need}</p>}
              {c.author_id === userId && <button className="link danger small" onClick={() => confirmDelete(t('confirmDelete')) && remove('checkins', c)}>{t('delete')}</button>}
            </li>))}
          </ul>) : <Empty />}
      </section>
    </div>
  );
}
