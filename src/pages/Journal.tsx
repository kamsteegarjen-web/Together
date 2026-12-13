import { useState } from 'react';
import { useStore, type Row } from '../lib/store';
import { useI18n } from '../lib/i18n';
import { Empty, Field, Icon, PageHead, Sheet, Visibility, confirmDelete } from '../components/ui';

const MOODS = ['', '☁', '◐', '○', '◑', '☀'];

export default function Journal() {
  const { t, fmtDate } = useI18n();
  const { data, userId, partner, update, remove } = useStore();
  const pname = partner?.display_name ?? '';
  const [editing, setEditing] = useState<Row | 'new' | null>(null);
  const mine = data.journal_entries.filter((j) => j.author_id === userId).sort((a, b) => b.created_at.localeCompare(a.created_at));
  const fromPartner = data.journal_entries.filter((j) => j.author_id !== userId).sort((a, b) => b.created_at.localeCompare(a.created_at));

  return (
    <div className="stack">
      <PageHead title={t('nav_journal')} intro={t('journalIntro')}
        action={<button className="primary" onClick={() => setEditing('new')}><Icon name="plus" size={16} /> {t('newEntry')}</button>} />
      <section className="card">
        <h2>{t('myEntries')}</h2>
        {mine.length ? (
          <ul className="journal">{mine.map((j) => (
            <li key={j.id}>
              <div className="card-head">
                <strong>{j.title || fmtDate(j.created_at, { weekday: 'long', day: 'numeric', month: 'long' })}</strong>
                <span className="mood" aria-label={t('mood')}>{MOODS[j.mood ?? 0]}</span>
              </div>
              <p className="pre clamp">{j.body}</p>
              <div className="meta">
                <span>{fmtDate(j.created_at)}</span>
                <Visibility shared={j.is_shared} partnerName={pname} />
                {partner && <button className="link small" onClick={() => update('journal_entries', j, { is_shared: !j.is_shared })}>{j.is_shared ? t('stopSharing') : t('shareWith', { name: pname })}</button>}
                <button className="icon-btn" aria-label={t('edit')} onClick={() => setEditing(j)}><Icon name="pencil" size={16} /></button>
                <button className="icon-btn" aria-label={t('delete')} onClick={() => confirmDelete(t('confirmDelete')) && remove('journal_entries', j)}><Icon name="trash" size={16} /></button>
              </div>
            </li>))}
          </ul>) : <Empty />}
      </section>
      {fromPartner.length > 0 && (
        <section className="card">
          <h2>{t('partnerShared', { name: pname })}</h2>
          <ul className="journal">{fromPartner.map((j) => (
            <li key={j.id}>
              <strong>{j.title || fmtDate(j.created_at)}</strong>
              <p className="pre">{j.body}</p>
              <span className="muted small">{fmtDate(j.created_at)}</span>
            </li>))}
          </ul>
        </section>
      )}
      {editing && <EntryForm entry={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function EntryForm({ entry, onClose }: { entry: Row | null; onClose: () => void }) {
  const { t } = useI18n();
  const { insert, update, partner } = useStore();
  const [f, setF] = useState({ title: entry?.title ?? '', body: entry?.body ?? '', mood: entry?.mood ?? null as number | null, is_shared: entry?.is_shared ?? false });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!f.body.trim()) return;
    const ok = entry ? await update('journal_entries', entry, f) : await insert('journal_entries', f);
    if (ok) onClose();
  };
  return (
    <Sheet title={entry ? t('edit') : t('newEntry')} onClose={onClose}>
      <form onSubmit={submit}>
        <Field label={`${t('title')} (${t('optional')})`}>{(id) => <input id={id} maxLength={200} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />}</Field>
        <Field label={t('mood')}>{() => (
          <div className="moods" role="radiogroup" aria-label={t('mood')}>
            {[1, 2, 3, 4, 5].map((m) => <button type="button" key={m} role="radio" aria-checked={f.mood === m} className={f.mood === m ? 'on' : ''} onClick={() => setF({ ...f, mood: f.mood === m ? null : m })}>{MOODS[m]}</button>)}
          </div>)}</Field>
        <Field label={t('nav_journal')}>{(id) => <textarea id={id} rows={10} required maxLength={50000} placeholder={t('write')} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} />}</Field>
        {partner && <label className="check"><input type="checkbox" checked={f.is_shared} onChange={(e) => setF({ ...f, is_shared: e.target.checked })} /> <span>{t('shareEntry', { name: partner.display_name })}</span></label>}
        <div className="actions"><button type="button" className="ghost" onClick={onClose}>{t('cancel')}</button><button className="primary">{t('save')}</button></div>
      </form>
    </Sheet>
  );
}
