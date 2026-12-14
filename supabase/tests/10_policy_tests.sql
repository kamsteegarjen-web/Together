-- Automated security tests: run with psql -v ON_ERROR_STOP=1
\set QUIET on
create schema tst;
grant usage on schema tst to authenticated, anon;
create table tst.results(n serial, name text, ok boolean);
grant insert, select on tst.results to authenticated, anon;
grant usage on sequence tst.results_n_seq to authenticated, anon;

create function tst.ok(cond boolean, name text) returns void language plpgsql as $$
begin
  insert into tst.results(name, ok) values (name, coalesce(cond,false));
  if not coalesce(cond,false) then raise warning 'FAIL: %', name; end if;
end $$;
create function tst.fails(stmt text, name text) returns void language plpgsql as $$
begin
  begin
    execute stmt;
  exception when others then
    perform tst.ok(true, name || '  [' || sqlerrm || ']'); return;
  end;
  perform tst.ok(false, name || '  [statement succeeded]');
end $$;
create function tst.rows(stmt text) returns int language plpgsql as $$
declare n int;
begin execute stmt; get diagnostics n = row_count; return n; end $$;
grant execute on all functions in schema tst to authenticated, anon;

-- ---------------------------------------------------------------- setup (admin)
select public.bootstrap_household('arjen@example.com','Arjen','nl','lyudmila@example.com','Lyudmila','ru') as hh \gset
select public.bootstrap_household('x@example.com','Xavier','en','y@example.com','Yana','en','Other') as hx \gset

-- invite-only registration
select tst.fails($$insert into auth.users(email) values ('stranger@example.com')$$, 'uninvited email cannot register');
insert into auth.users(email) values ('Arjen@Example.com') returning id as a \gset
insert into auth.users(email) values ('lyudmila@example.com') returning id as l \gset
insert into auth.users(email) values ('x@example.com') returning id as x \gset
select tst.ok((select count(*) from public.profiles where household_id = :'hh') = 2, 'both partners got profiles');
select tst.ok((select language from public.profiles where id = :'l') = 'ru', 'invited language applied');
select tst.fails($$insert into auth.users(email) values ('arjen2@example.com')$$, 'third account rejected');

-- ---------------------------------------------------------------- anonymous
set role anon;
select tst.fails('select * from public.goals', 'anon cannot read goals');
select tst.fails('select * from public.journal_entries', 'anon cannot read journals');
select tst.fails('select public.export_my_data()', 'anon cannot export');
reset role;

-- ---------------------------------------------------------------- Arjen writes
set role authenticated;
select set_config('request.jwt.claim.sub', :'a', false);
select tst.ok(public.my_household() = :'hh', 'Arjen resolves own household');
insert into public.goals(pillar,horizon,title) values ('home','90d','Joint: choose a city') returning id as g_joint \gset
insert into public.goals(pillar,horizon,title,owner_id) values ('body','1y','A: run 10k',:'a') returning id as g_a \gset
insert into public.goals(pillar,horizon,title,owner_id,is_private) values ('mind','5y','A: private',:'a',true) returning id as g_ap \gset
select tst.fails(format($$insert into public.goals(pillar,horizon,title,owner_id) values ('body','1y','for L', %L)$$, :'l'), 'cannot create a personal goal for partner');
select tst.fails(format($$insert into public.goals(household_id,pillar,horizon,title) values (%L,'home','1y','spoof')$$, :'hx'), 'cannot insert into another household');
insert into public.journal_entries(title, body) values ('secret','only mine') returning id as j_priv \gset
insert into public.journal_entries(title, body, is_shared) values ('open','for us both', true) returning id as j_shared \gset
insert into public.health_logs(sleep_hours, exercise_minutes) values (7.5, 30) returning id as hl \gset
insert into public.checkins(ratings, appreciation, need, is_shared) values ('{"home":7,"love":9}','thanks','time',true);
insert into public.checkins(ratings, is_shared) values ('{"mind":3}', false);
select tst.fails($$insert into public.checkins(ratings) values ('{"love":11}')$$, 'rating out of range rejected');
select tst.fails($$insert into public.checkins(ratings) values ('{"score":5}')$$, 'unknown rating key rejected');
insert into public.roadmap_items(category,title) values ('residence','Verify residence permit options') returning id as r1, version as r1v \gset
insert into public.budget_items(kind,label,monthly_amount,owner_id) values ('income','A salary',3000,:'a');
insert into public.events(title, starts_on, kind) values ('Visit Riga', '2027-02-01', 'visit');
insert into public.decisions(title, details) values ('Move to Utrecht', 'Trial year') returning id as d1 \gset
insert into public.appreciations(body) values ('Thank you for the call');
select tst.fails(format($$insert into public.events(title, starts_on, assignee_id) values ('x','2027-01-01',%L)$$, :'x'), 'cannot assign outsider');
select tst.ok(tst.rows(format($$update public.profiles set display_name='hacked' where id=%L$$, :'l')) = 0, 'cannot edit partner profile');
select tst.fails($$update public.profiles set household_id = gen_random_uuid() where id = auth.uid()$$, 'cannot move self to another household');
select tst.ok(tst.rows($$update public.profiles set language='en' where id = auth.uid()$$) = 1, 'can change own language');
select tst.ok(tst.rows($$update public.households set vision='A home by the sea' where id = public.my_household()$$) = 1, 'member can edit shared vision');
select tst.ok(tst.rows(format($$update public.households set vision='x' where id=%L$$, :'hx')) = 0, 'cannot edit other household');
select tst.fails($$select public.bootstrap_household('a@b.c','a','en','b@c.d','b','en')$$, 'member cannot bootstrap households');
select tst.fails($$insert into public.invitations(email,household_id,display_name) values ('z@z.z', public.my_household(), 'z')$$, 'member cannot write invitations directly');
select tst.fails($$select public.invite_partner('z@z.z','Zed')$$, 'no third seat via invite_partner');
reset role;

-- ---------------------------------------------------------------- Lyudmila reads
set role authenticated;
select set_config('request.jwt.claim.sub', :'l', false);
select tst.ok((select count(*) from public.journal_entries) = 1, 'partner sees only shared journal entry');
select tst.ok(not exists(select 1 from public.journal_entries where id = :'j_priv'), 'private journal invisible to partner');
select tst.ok(tst.rows(format($$update public.journal_entries set body='edited' where id=%L$$, :'j_shared')) = 0, 'partner cannot edit shared journal');
select tst.ok(tst.rows(format($$delete from public.journal_entries where id=%L$$, :'j_shared')) = 0, 'partner cannot delete shared journal');
select tst.ok((select count(*) from public.health_logs) = 0, 'health logs private by default');
select tst.ok((select count(*) from public.checkins) = 1, 'partner sees shared check-in only');
select tst.ok(exists(select 1 from public.goals where id = :'g_joint'), 'joint goal visible');
select tst.ok(exists(select 1 from public.goals where id = :'g_a'), 'partner personal goal visible');
select tst.ok(not exists(select 1 from public.goals where id = :'g_ap'), 'private personal goal hidden');
select tst.ok(tst.rows(format($$update public.goals set title='mine now' where id=%L$$, :'g_a')) = 0, 'cannot edit partner personal goal');
select tst.ok(tst.rows(format($$update public.goals set status='achieved' where id=%L$$, :'g_joint')) = 1, 'can edit joint goal (equal rights)');
-- optimistic concurrency: stale version updates nothing
select tst.ok(tst.rows(format($$update public.roadmap_items set done=true where id=%L and version=%s$$, :'r1', :r1v)) = 1, 'roadmap update with current version');
select tst.ok(tst.rows(format($$update public.roadmap_items set title='stale' where id=%L and version=%s$$, :'r1', :r1v)) = 0, 'stale concurrent edit detected');
select tst.ok((select updated_by from public.roadmap_items where id = :'r1') = :'l', 'editor recorded');
select tst.ok((select created_by from public.roadmap_items where id = :'r1') = :'a', 'creator preserved');
-- decisions: dual approval
select tst.fails(format($$update public.decisions set status='approved' where id=%L$$, :'d1'), 'cannot set decision status directly');
insert into public.decision_votes(decision_id, vote) values (:'d1','approve');
select tst.ok((select status from public.decisions where id=:'d1') = 'open', 'one approval is not enough');
select tst.fails(format($$insert into public.decision_votes(decision_id, user_id, vote) values (%L,%L,'approve')$$, :'d1', :'a'), 'cannot vote on behalf of partner');
reset role;

set role authenticated;
select set_config('request.jwt.claim.sub', :'a', false);
insert into public.decision_votes(decision_id, vote) values (:'d1','approve');
select tst.ok((select status from public.decisions where id=:'d1') = 'approved', 'approved when both approve');
select tst.ok(tst.rows(format($$delete from public.decisions where id=%L$$, :'d1')) = 0, 'approved decision cannot be deleted');
update public.decisions set details = 'Trial year, then review' where id = :'d1';
select tst.ok((select status from public.decisions where id=:'d1') = 'open', 'editing wording resets approval');
select tst.ok((select count(*) from public.decision_votes where decision_id=:'d1') = 0, 'votes cleared after edit');
reset role;

-- ---------------------------------------------------------------- outsider
set role authenticated;
select set_config('request.jwt.claim.sub', :'x', false);
select tst.ok((select count(*) from public.goals) = 0, 'outsider sees no goals');
select tst.ok((select count(*) from public.journal_entries) = 0, 'outsider sees no journals');
select tst.ok((select count(*) from public.profiles) = 1, 'outsider sees only own profile');
select tst.ok((select count(*) from public.budget_items) = 0, 'outsider sees no finances');
select tst.ok(tst.rows(format($$update public.roadmap_items set title='pwned' where id=%L$$, :'r1')) = 0, 'outsider cannot edit');
select tst.ok(tst.rows(format($$delete from public.events where household_id=%L$$, :'hh')) = 0, 'outsider cannot delete');
select tst.fails(format($$insert into public.decision_votes(decision_id, vote, household_id) values (%L,'approve',%L)$$, :'d1', :'hh'), 'outsider cannot vote');
select tst.ok(jsonb_array_length(public.export_my_data()->'goals') = 0, 'outsider export contains nothing of ours');
reset role;

-- ---------------------------------------------------------------- export & deletion
set role authenticated;
select set_config('request.jwt.claim.sub', :'l', false);
select tst.ok(jsonb_array_length(public.export_my_data()->'journal_entries') = 1, 'export respects journal privacy');
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', :'a', false);
select tst.ok(jsonb_array_length(public.export_my_data()->'journal_entries') = 2, 'author export has own private entries');
select public.delete_my_account();
reset role;
select tst.ok(not exists(select 1 from auth.users where id = :'a'), 'account deleted');
select tst.ok(not exists(select 1 from public.journal_entries where author_id = :'a'), 'private data deleted with account');
select tst.ok(not exists(select 1 from public.goals where owner_id = :'a'), 'personal goals deleted');
select tst.ok(exists(select 1 from public.roadmap_items where id = :'r1'), 'shared roadmap kept for partner');
select tst.ok(exists(select 1 from public.households where id = :'hh'), 'household kept while partner remains');

-- ---------------------------------------------------------------- summary
\set QUIET off
select count(*) filter (where ok) as passed, count(*) filter (where not ok) as failed from tst.results;
select name from tst.results where not ok;
