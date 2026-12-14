// In-browser stand-in for @supabase/supabase-js used ONLY for local UI tests.
// Shared "database" lives in localStorage; realtime is simulated with BroadcastChannel,
// so two tabs signed in as different partners see each other's changes live.
// Visibility rules mirror the SQL row-level security policies.
/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;
const A = '00000000-0000-4000-8000-00000000000a';
const L = '00000000-0000-4000-8000-00000000000b';
const H = '00000000-0000-4000-8000-0000000000aa';
const USERS: Record<string, string> = { 'arjen@example.com': A, 'lyudmila@example.com': L };
const DB_KEY = 'mockdb.v1';
const bc = new BroadcastChannel('mock-realtime');

function load(): Record<string, Row[]> {
  const raw = localStorage.getItem(DB_KEY);
  if (raw) return JSON.parse(raw);
  const now = new Date().toISOString();
  const db: Record<string, Row[]> = {
    households: [{ id: H, name: 'Arjen & Lyudmila', vision: '', target_move_date: null, fi_multiplier: 25, created_at: now }],
    profiles: [
      { id: A, household_id: H, display_name: 'Arjen', language: 'nl', currency: 'EUR', created_at: now },
      { id: L, household_id: H, display_name: 'Lyudmila', language: 'ru', currency: 'EUR', created_at: now },
    ],
    invitations: [],
  };
  for (const t of ['goals', 'roadmap_items', 'events', 'budget_items', 'assets', 'appreciations', 'checkins', 'health_logs', 'journal_entries', 'decisions', 'decision_votes']) db[t] = [];
  localStorage.setItem(DB_KEY, JSON.stringify(db));
  return db;
}
const save = (db: Record<string, Row[]>) => localStorage.setItem(DB_KEY, JSON.stringify(db));
const uid = () => JSON.parse(sessionStorage.getItem('mock.session') || 'null')?.user?.id as string | undefined;

const PERSONAL = ['checkins', 'health_logs', 'journal_entries'];
function visible(t: string, r: Row, me: string | undefined) {
  if (!me) return false;
  if (PERSONAL.includes(t)) return r.author_id === me || r.is_shared;
  if (t === 'goals') return !r.owner_id || r.owner_id === me || !r.is_private;
  return true;
}
function canWrite(t: string, r: Row, me: string) {
  if (PERSONAL.includes(t) || t === 'appreciations') return r.author_id === me;
  if (t === 'goals') return !r.owner_id || r.owner_id === me;
  if (t === 'profiles') return r.id === me;
  if (t === 'decision_votes') return r.user_id === me;
  return true;
}
function emit(table: string, eventType: string, n: Row | null, o: Row | null) {
  const msg = { table, eventType, new: n, old: o };
  bc.postMessage(msg);
  deliver(msg);
}
const channels: { table: string; cb: (p: any) => void }[] = [];
function deliver(msg: any) {
  const me = uid();
  for (const c of channels) {
    if (c.table !== msg.table) continue;
    if (msg.eventType === 'DELETE') c.cb({ eventType: 'DELETE', old: msg.old });
    else if (visible(msg.table, msg.new, me)) c.cb({ eventType: msg.eventType, new: msg.new });
  }
}
bc.onmessage = (e) => deliver(e.data);

function recompute(db: Record<string, Row[]>, id: string) {
  const d = db.decisions.find((x) => x.id === id); if (!d) return;
  const approvals = db.decision_votes.filter((v) => v.decision_id === id && v.vote === 'approve').length;
  const status = d.withdrawn ? 'withdrawn' : approvals === 2 ? 'approved' : 'open';
  if (status !== d.status) {
    d.status = status; d.decided_at = status === 'approved' ? new Date().toISOString() : null; d.version++;
    emit('decisions', 'UPDATE', { ...d }, null);
  }
}

class Query implements PromiseLike<any> {
  private filters: [string, any][] = [];
  private op: 'select' | 'insert' | 'update' | 'delete' | 'upsert' = 'select';
  private payload: any; private one = false;
  constructor(private table: string) {}
  select() { return this; }
  insert(v: any) { this.op = 'insert'; this.payload = v; return this; }
  upsert(v: any) { this.op = 'upsert'; this.payload = v; return this; }
  update(v: any) { this.op = 'update'; this.payload = v; return this; }
  delete() { this.op = 'delete'; return this; }
  eq(k: string, v: any) { this.filters.push([k, v]); return this; }
  is(k: string, v: any) { this.filters.push([k, v]); return this; }
  order() { return this; }
  single() { this.one = true; return this; }
  then<A, B>(res?: ((v: any) => A) | null, rej?: ((e: any) => B) | null) { return Promise.resolve().then(() => this.run()).then(res, rej); }
  private match = (r: Row) => this.filters.every(([k, v]) => r[k] === v);
  private run() {
    const me = uid(); if (!me) return { data: null, error: { message: 'JWT missing' } };
    const db = load(); const list = db[this.table] ?? [];
    const now = new Date().toISOString();
    const out = (rows: Row[]) => ({ data: this.one ? rows[0] ?? null : rows, error: null });
    if (this.op === 'select') return out(list.filter((r) => visible(this.table, r, me) && this.match(r)));
    if (this.op === 'insert' || this.op === 'upsert') {
      const v = { ...this.payload };
      if (this.table === 'decision_votes') {
        const ex = list.find((r) => r.decision_id === v.decision_id && r.user_id === me);
        if (ex) { Object.assign(ex, v, { updated_at: now }); save(db); emit(this.table, 'UPDATE', { ...ex }, null); recompute(db, ex.decision_id); save(db); return out([ex]); }
        const row = { ...v, user_id: me, household_id: H, created_at: now, updated_at: now };
        list.push(row); save(db); emit(this.table, 'INSERT', row, null); recompute(db, row.decision_id); save(db); return out([row]);
      }
      const row: Row = { id: crypto.randomUUID(), household_id: H, created_at: now, updated_at: now, updated_by: me, version: 1, ...v };
      if (['checkins', 'health_logs', 'journal_entries', 'appreciations'].includes(this.table)) row.author_id = me; else row.created_by = me;
      if (this.table === 'decisions') { row.status = 'open'; row.withdrawn = row.withdrawn ?? false; }
      if (this.table === 'goals' && row.owner_id && row.owner_id !== me) return { data: null, error: { message: 'new row violates row-level security policy' } };
      list.push(row); save(db); emit(this.table, 'INSERT', row, null); return out([row]);
    }
    if (this.op === 'update') {
      const hit = list.filter((r) => visible(this.table, r, me) && canWrite(this.table, r, me) && this.match(r));
      for (const r of hit) {
        const before = { title: r.title, details: r.details, withdrawn: r.withdrawn };
        Object.assign(r, this.payload, { updated_at: now, updated_by: me });
        if (typeof r.version === 'number') r.version++;
        emit(this.table, 'UPDATE', { ...r }, null);
        if (this.table === 'decisions') {
          if (before.title !== r.title || before.details !== r.details) {
            for (const v of db.decision_votes.filter((x) => x.decision_id === r.id)) emit('decision_votes', 'DELETE', null, { decision_id: v.decision_id, user_id: v.user_id });
            db.decision_votes = db.decision_votes.filter((x) => x.decision_id !== r.id);
          }
          recompute(db, r.id);
        }
      }
      save(db); return out(hit.map((r) => ({ ...r })));
    }
    const del = list.filter((r) => canWrite(this.table, r, me) && this.match(r));
    db[this.table] = list.filter((r) => !del.includes(r)); save(db);
    for (const r of del) emit(this.table, 'DELETE', null, { id: r.id });
    return out(del);
  }
}

export function createClient() {
  const listeners: ((e: string, s: any) => void)[] = [];
  const session = () => JSON.parse(sessionStorage.getItem('mock.session') || 'null');
  return {
    auth: {
      getSession: async () => ({ data: { session: session() } }),
      onAuthStateChange: (cb: any) => { listeners.push(cb); return { data: { subscription: { unsubscribe() {} } } }; },
      signInWithOtp: async ({ email }: any) => USERS[email] ? { error: null } : { error: { message: 'Database error saving new user' } },
      verifyOtp: async ({ email, token }: any) => {
        if (token !== '123456') return { error: { message: 'Token has expired or is invalid' } };
        const s = { access_token: 'mock', user: { id: USERS[email], email } };
        sessionStorage.setItem('mock.session', JSON.stringify(s)); listeners.forEach((l) => l('SIGNED_IN', s)); return { error: null };
      },
      signOut: async () => { sessionStorage.removeItem('mock.session'); listeners.forEach((l) => l('SIGNED_OUT', null)); return { error: null }; },
    },
    from: (t: string) => new Query(t),
    rpc: async (fn: string) => {
      if (fn === 'export_my_data') {
        const me = uid(); const db = load();
        return { data: Object.fromEntries(Object.entries(db).map(([t, rows]) => [t, rows.filter((r) => visible(t, r, me))])), error: null };
      }
      return { data: null, error: null };
    },
    channel: () => {
      const mine: typeof channels = [];
      const ch = {
        on: (_k: string, f: any, cb: any) => { const c = { table: f.table, cb }; mine.push(c); channels.push(c); return ch; },
        subscribe: (cb: any) => { setTimeout(() => cb('SUBSCRIBED'), 50); return ch; },
        _mine: mine,
      };
      return ch;
    },
    removeChannel: (ch: any) => { for (const c of ch._mine) channels.splice(channels.indexOf(c), 1); },
  };
}
