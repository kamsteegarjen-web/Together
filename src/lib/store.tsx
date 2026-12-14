import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { RealtimeChannel, Session } from '@supabase/supabase-js';
import { supabase } from './supabase';

// Every table the app syncs. All are protected by row-level security;
// the client simply mirrors whatever the database allows this user to see.
export const TABLES = [
  'profiles', 'households', 'goals', 'roadmap_items', 'events', 'budget_items', 'assets',
  'appreciations', 'checkins', 'health_logs', 'journal_entries', 'decisions', 'decision_votes',
] as const;
export type Table = (typeof TABLES)[number];
export type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Data = Record<Table, Row[]>;
export type SyncState = 'connecting' | 'live' | 'offline';

const keyOf = (table: Table, r: Row) => (table === 'decision_votes' ? `${r.decision_id}:${r.user_id}` : String(r.id));
const empty = (): Data => Object.fromEntries(TABLES.map((t) => [t, []])) as unknown as Data;

export interface Toast { id: number; text: string; tone: 'info' | 'error' }

interface Store {
  session: Session;
  userId: string;
  data: Data;
  ready: boolean;
  sync: SyncState;
  me: Row | undefined;
  partner: Row | undefined;
  household: Row | undefined;
  nameOf: (id?: string | null) => string | undefined;
  insert: (table: Table, values: Row) => Promise<Row | null>;
  update: (table: Table, row: Row, patch: Row) => Promise<boolean>;
  remove: (table: Table, row: Row) => Promise<boolean>;
  upsertVote: (decisionId: string, vote: 'approve' | 'discuss', comment: string) => Promise<boolean>;
  refresh: (table?: Table) => Promise<void>;
  toasts: Toast[];
  notify: (text: string, tone?: 'info' | 'error') => void;
  messages: { conflict: string; error: string };
}

const Ctx = createContext<Store | null>(null);

export function DataProvider({ session, messages, children }: {
  session: Session; messages: { conflict: string; error: string }; children: ReactNode;
}) {
  const userId = session.user.id;
  const [data, setData] = useState<Data>(empty);
  const [ready, setReady] = useState(false);
  const [sync, setSync] = useState<SyncState>('connecting');
  const [toasts, setToasts] = useState<Toast[]>([]);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const msgRef = useRef(messages);
  msgRef.current = messages;

  const notify = useCallback((text: string, tone: 'info' | 'error' = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, text, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4500);
  }, []);

  // Merge a row, never letting an older version overwrite a newer one.
  const apply = useCallback((table: Table, row: Row) => {
    setData((d) => {
      const k = keyOf(table, row);
      const list = d[table];
      const i = list.findIndex((r) => keyOf(table, r) === k);
      if (i >= 0) {
        const cur = list[i];
        if (typeof cur.version === 'number' && typeof row.version === 'number' && row.version < cur.version) return d;
        const next = list.slice();
        next[i] = { ...cur, ...row };
        return { ...d, [table]: next };
      }
      return { ...d, [table]: [...list, row] };
    });
  }, []);

  const drop = useCallback((table: Table, row: Row) => {
    setData((d) => {
      const k = keyOf(table, row);
      return { ...d, [table]: d[table].filter((r) => keyOf(table, r) !== k) };
    });
  }, []);

  const refresh = useCallback(async (only?: Table) => {
    const list = only ? [only] : TABLES;
    const results = await Promise.all(list.map((t) => supabase.from(t).select('*')));
    setData((d) => {
      const next = { ...d };
      results.forEach((res, i) => { if (!res.error && res.data) next[list[i]] = res.data as Row[]; });
      return next;
    });
    const failed = results.find((r) => r.error);
    if (failed?.error) console.warn('refresh failed', failed.error.message);
  }, []);

  // Initial load + realtime subscription
  useEffect(() => {
    let cancelled = false;
    (async () => {
      await refresh();
      if (cancelled) return;
      setReady(true);
    })();

    const ch = supabase.channel(`together:${userId}`);
    for (const table of TABLES) {
      ch.on('postgres_changes' as any, { event: '*', schema: 'public', table }, (payload: any) => { // eslint-disable-line @typescript-eslint/no-explicit-any
        if (payload.eventType === 'DELETE') drop(table, payload.old);
        else apply(table, payload.new);
      });
    }
    ch.subscribe((status: string) => {
      if (status === 'SUBSCRIBED') {
        setSync('live');
        // catch up on anything missed while disconnected
        refresh();
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        setSync(navigator.onLine ? 'connecting' : 'offline');
      }
    });
    channelRef.current = ch;

    const onFocus = () => { if (document.visibilityState === 'visible') refresh(); };
    const onOnline = () => { setSync('connecting'); refresh(); };
    const onOffline = () => setSync('offline');
    document.addEventListener('visibilitychange', onFocus);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    // Periodic reconciliation covers items that became hidden (e.g. a partner un-shares an entry)
    const timer = setInterval(() => { if (document.visibilityState === 'visible') refresh(); }, 60_000);

    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onFocus);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      supabase.removeChannel(ch);
    };
  }, [userId, apply, drop, refresh]);

  const fail = useCallback((err: { message?: string } | null) => {
    if (err) console.warn(err.message);
    notify(msgRef.current.error, 'error');
  }, [notify]);

  const insert = useCallback(async (table: Table, values: Row) => {
    const { data: row, error } = await supabase.from(table).insert(values).select().single();
    if (error || !row) { fail(error); return null; }
    apply(table, row as Row);
    return row as Row;
  }, [apply, fail]);

  // Optimistic concurrency: the update only succeeds if nobody changed the row in between.
  const update = useCallback(async (table: Table, row: Row, patch: Row) => {
    let q = supabase.from(table).update(patch).eq('id', row.id);
    if (typeof row.version === 'number') q = q.eq('version', row.version);
    const { data: rows, error } = await q.select();
    if (error) { fail(error); return false; }
    if (!rows || rows.length === 0) {
      notify(msgRef.current.conflict, 'info');
      await refresh(table);
      return false;
    }
    apply(table, rows[0] as Row);
    // database triggers may have reset votes / recomputed the status after the update
    if (table === 'decisions') await Promise.all([refresh('decisions'), refresh('decision_votes')]);
    return true;
  }, [apply, fail, notify, refresh]);

  const remove = useCallback(async (table: Table, row: Row) => {
    const { error } = await supabase.from(table).delete().eq('id', row.id);
    if (error) { fail(error); return false; }
    drop(table, row);
    return true;
  }, [drop, fail]);

  const upsertVote = useCallback(async (decisionId: string, vote: 'approve' | 'discuss', comment: string) => {
    const { data: row, error } = await supabase.from('decision_votes')
      .upsert({ decision_id: decisionId, user_id: userId, vote, comment }, { onConflict: 'decision_id,user_id' })
      .select().single();
    if (error || !row) { fail(error); return false; }
    apply('decision_votes', row as Row);
    await refresh('decisions');
    return true;
  }, [apply, fail, refresh, userId]);

  const value = useMemo<Store>(() => {
    const me = data.profiles.find((p) => p.id === userId);
    const partner = data.profiles.find((p) => p.id !== userId);
    const household = data.households[0];
    return {
      session, userId, data, ready, sync, me, partner, household,
      nameOf: (id) => data.profiles.find((p) => p.id === id)?.display_name,
      insert, update, remove, upsertVote, refresh, toasts, notify, messages,
    };
  }, [session, userId, data, ready, sync, insert, update, remove, upsertVote, refresh, toasts, notify, messages]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore(): Store {
  const v = useContext(Ctx);
  if (!v) throw new Error('DataProvider missing');
  return v;
}

export const today = () => new Date().toLocaleDateString('sv-SE'); // YYYY-MM-DD in local time
