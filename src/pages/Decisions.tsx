import type { Key } from '../lib/dictionary';
import { useState } from 'react';
import { useStore, type Row } from '../lib/store';
import { useI18n } from '../lib/i18n';
import { PILLARS } from '../lib/constants';
import { Empty, Field, Icon, PageHead, Sheet, confirmDelete } from '../components/ui';

export default function Decisions() {
  const { t, fmtDate } = useI18n();
  const { data, userId, update, remove, upsertVote, nameOf } = useStore();
  const [editing, setEditing] = useState<Row | 'new' | null>(null);
  const [comments, setComments] = useState<Record<string, string>>({});
  const [changing, setChanging] = useState<Record<string, boolean>>({});

  const order = { open: 0, approved: 1, withdrawn: 2 } as Record<string, number>;
  const list = data.decisions.slice().sort((a, b) => order[a.status] - order[b.status] || b.created_at.localeCompare(a.created_at));

  const respond = async (d: Row, vote: 'approve' | 'discuss') => {
    const ok = await upsertVote(d.id, vote, comments[d.id] ?? '');
    if (ok) { setComments({ ...comments, [d.id]: '' }); setChanging({ ...changing, [d.id]: false }); }
  };

  return (
    <div className="stack">
      <PageHead title={t('nav_decisions')} intro={t('decisionsIntro')}
        action={<button className="primary" onClick={() => setEditing('new')}><Icon name="plus" size={16} /> {t('propose')}</button>} />
      {list.length === 0 && <section className="card"><Empty /></section>}
      {list.map((d) => {
        const votes = data.decision_votes.filter((v) => v.decision_id === d.id);
        const mine = votes.find((v) => v.user_id === userId);
        const canRespond = d.status !== 'withdrawn' && (!mine || changing[d.id]);
        return (
          <section key={d.id} className={`card decision status-${d.status}`}>
            <div className="card-head">
              <span className={`pill dstatus-${d.status}`}>{t(`dstatus_${d.status}` as Key)}{d.decided_at ? ` · ${fmtDate(d.decided_at)}` : ''}</span>
              <span className="muted small">{t('pillar_' + d.pillar as 'pillar_home')}</span>
            </div>
            <h2>{d.title}</h2>
            {d.details && <p className="pre">{d.details}</p>}
            <p className="muted small">{t('by', { name: nameOf(d.created_by) ?? t('formerMember') })} · {fmtDate(d.created_at)}</p>
            <ul className="votes">
              {data.profiles.map((p) => {
                const v = votes.find((x) => x.user_id === p.id);
                return (
                  <li key={p.id} className={v ? `v-${v.vote}` : 'v-none'}>
                    <strong>{p.display_name}</strong> {t(v ? (`vote_${v.vote}` as 'vote_approve') : 'vote_none')}
                    {v?.comment && <span className="vote-comment">“{v.comment}”</span>}
                  </li>
                );
              })}
            </ul>
            {canRespond && (
              <div className="respond">
                <Field label={`${t('comment')} (${t('optional')})`}>{(id) => (
                  <input id={id} maxLength={2000} value={comments[d.id] ?? ''} onChange={(e) => setComments({ ...comments, [d.id]: e.target.value })} />)}</Field>
                <div className="actions left">
                  <button className="primary" onClick={() => respond(d, 'approve')}>{t('approve')}</button>
                  <button className="secondary" onClick={() => respond(d, 'discuss')}>{t('discuss')}</button>
                </div>
              </div>
            )}
            <div className="actions left small-actions">
              {mine && !changing[d.id] && d.status !== 'withdrawn' && <button className="link" onClick={() => setChanging({ ...changing, [d.id]: true })}>{t('changeMind')}</button>}
              {d.status === 'open' && <button className="link" onClick={() => setEditing(d)}>{t('edit')}</button>}
              {d.status !== 'approved' && <button className="link" onClick={() => update('decisions', d, { withdrawn: !d.withdrawn })}>{d.withdrawn ? t('reopen') : t('withdraw')}</button>}
              {d.created_by === userId && d.status !== 'approved' && <button className="link danger" onClick={() => confirmDelete(t('confirmDelete')) && remove('decisions', d)}>{t('delete')}</button>}
            </div>
          </section>
        );
      })}
      {editing && <DecisionForm d={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function DecisionForm({ d, onClose }: { d: Row | null; onClose: () => void }) {
  const { t } = useI18n();
  const { insert, update } = useStore();
  const [f, setF] = useState({ title: d?.title ?? '', details: d?.details ?? '', pillar: d?.pillar ?? 'home' });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const values = { ...f, title: f.title.trim() };
    if (!values.title) return;
    const ok = d ? await update('decisions', d, values) : await insert('decisions', values);
    if (ok) onClose();
  };
  return (
    <Sheet title={d ? t('edit') : t('newProposal')} onClose={onClose}>
      <form onSubmit={submit}>
        <Field label={t('title')}>{(id) => <input id={id} required maxLength={200} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />}</Field>
        <Field label={t('pillar')}>{(id) => (
          <select id={id} value={f.pillar} onChange={(e) => setF({ ...f, pillar: e.target.value })}>
            {PILLARS.map((p) => <option key={p} value={p}>{t(`pillar_${p}`)}</option>)}
          </select>)}</Field>
        <Field label={t('details')}>{(id) => <textarea id={id} rows={6} maxLength={8000} value={f.details} onChange={(e) => setF({ ...f, details: e.target.value })} />}</Field>
        {d && <p className="notice">{t('editResets')}</p>}
        <div className="actions"><button type="button" className="ghost" onClick={onClose}>{t('cancel')}</button><button className="primary">{t('save')}</button></div>
      </form>
    </Sheet>
  );
}
