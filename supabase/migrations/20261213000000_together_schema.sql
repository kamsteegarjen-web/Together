-- Together — Our Next Chapter
-- Complete schema, row-level security, realtime and account functions.
-- Model: one household with at most two members, equal permissions.
-- Shared data: visible to and editable by both members.
-- Personal data (journal, health, check-ins): visible to the author only,
-- unless the author explicitly marks an item as shared.

set check_function_bodies = off;

-- ---------------------------------------------------------------------------
-- Core tables
-- ---------------------------------------------------------------------------

create table public.households (
  id          uuid primary key default gen_random_uuid(),
  name        text not null default 'Together' check (char_length(name) between 1 and 80),
  vision      text not null default '' check (char_length(vision) <= 4000),
  target_move_date date,
  fi_multiplier numeric(4,1) not null default 25 check (fi_multiplier between 5 and 60),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  updated_by  uuid
);

create table public.profiles (
  id            uuid primary key references auth.users(id) on delete cascade,
  household_id  uuid not null references public.households(id) on delete cascade,
  display_name  text not null check (char_length(display_name) between 1 and 60),
  language      text not null default 'en' check (language in ('en','ru','nl')),
  currency      text not null default 'EUR' check (currency ~ '^[A-Z]{3}$'),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index on public.profiles(household_id);

create table public.invitations (
  email         text primary key check (email = lower(email) and email like '%_@_%'),
  household_id  uuid not null references public.households(id) on delete cascade,
  display_name  text not null check (char_length(display_name) between 1 and 60),
  language      text not null default 'en' check (language in ('en','ru','nl')),
  invited_by    uuid references auth.users(id) on delete set null,
  created_at    timestamptz not null default now(),
  accepted_at   timestamptz
);

-- Household of the signed-in user. SECURITY DEFINER avoids RLS recursion.
create or replace function public.my_household()
returns uuid language sql stable security definer set search_path = ''
as $$ select household_id from public.profiles where id = auth.uid() $$;

create or replace function public.is_member(target uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.profiles where id = target and household_id = public.my_household()) $$;

-- ---------------------------------------------------------------------------
-- Shared bookkeeping trigger: timestamps, editor, optimistic version,
-- and immutability of ownership columns.
-- ---------------------------------------------------------------------------
create or replace function public.touch_row()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.id := old.id;
  new.household_id := old.household_id;
  new.created_at := old.created_at;
  -- created_by may only be cleared by the ON DELETE SET NULL cascade (nested trigger)
  if to_jsonb(old) ? 'created_by' and (new.created_by is not null or pg_trigger_depth() <= 1) then
    new.created_by := old.created_by;
  end if;
  if to_jsonb(old) ? 'author_id'  then new.author_id  := old.author_id;  end if;
  new.updated_at := now();
  new.updated_by := coalesce(auth.uid(), old.updated_by);
  new.version := old.version + 1;
  return new;
end $$;

-- Columns every collaborative row carries.
-- (Written out per table below for clarity and explicit constraints.)

-- ---------------------------------------------------------------------------
-- Ambitions / objectives (90 days, 1 year, 5 years; personal or joint)
-- ---------------------------------------------------------------------------
create table public.goals (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null default public.my_household() references public.households(id) on delete cascade,
  created_by    uuid default auth.uid() references auth.users(id) on delete set null,
  owner_id      uuid references auth.users(id) on delete cascade,   -- null = joint
  is_private    boolean not null default false,                     -- only for personal goals
  pillar        text not null check (pillar in ('home','love','money','body','mind')),
  horizon       text not null check (horizon in ('90d','1y','5y')),
  title         text not null check (char_length(title) between 1 and 200),
  description   text not null default '' check (char_length(description) <= 4000),
  status        text not null default 'active' check (status in ('active','achieved','paused','released')),
  target_date   date,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  updated_by    uuid default auth.uid(),
  version       integer not null default 1,
  constraint joint_goals_not_private check (owner_id is not null or is_private = false)
);
create index on public.goals(household_id);

-- ---------------------------------------------------------------------------
-- Roadmap to living together
-- ---------------------------------------------------------------------------
create table public.roadmap_items (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null default public.my_household() references public.households(id) on delete cascade,
  created_by    uuid default auth.uid() references auth.users(id) on delete set null,
  category      text not null check (category in ('housing','relocation','residence','family','work','other')),
  title         text not null check (char_length(title) between 1 and 200),
  notes         text not null default '' check (char_length(notes) <= 4000),
  assignee_id   uuid references auth.users(id) on delete set null,  -- null = both
  due_date      date,
  done          boolean not null default false,
  position      integer not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  updated_by    uuid default auth.uid(),
  version       integer not null default 1
);
create index on public.roadmap_items(household_id);

-- ---------------------------------------------------------------------------
-- Shared calendar, commitments and milestones
-- ---------------------------------------------------------------------------
create table public.events (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null default public.my_household() references public.households(id) on delete cascade,
  created_by    uuid default auth.uid() references auth.users(id) on delete set null,
  kind          text not null default 'event' check (kind in ('event','commitment','milestone','visit')),
  title         text not null check (char_length(title) between 1 and 200),
  notes         text not null default '' check (char_length(notes) <= 4000),
  starts_on     date not null,
  start_time    time,
  ends_on       date,
  assignee_id   uuid references auth.users(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  updated_by    uuid default auth.uid(),
  version       integer not null default 1,
  constraint event_dates check (ends_on is null or ends_on >= starts_on)
);
create index on public.events(household_id, starts_on);

-- ---------------------------------------------------------------------------
-- Finances: monthly budget lines and balances (savings, investments, debts)
-- ---------------------------------------------------------------------------
create table public.budget_items (
  id              uuid primary key default gen_random_uuid(),
  household_id    uuid not null default public.my_household() references public.households(id) on delete cascade,
  created_by      uuid default auth.uid() references auth.users(id) on delete set null,
  kind            text not null check (kind in ('income','expense','saving','investment')),
  label           text not null check (char_length(label) between 1 and 120),
  monthly_amount  numeric(12,2) not null default 0 check (monthly_amount >= 0 and monthly_amount < 10000000),
  owner_id        uuid references auth.users(id) on delete set null,  -- null = shared
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  updated_by      uuid default auth.uid(),
  version         integer not null default 1
);
create index on public.budget_items(household_id);

create table public.assets (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null default public.my_household() references public.households(id) on delete cascade,
  created_by    uuid default auth.uid() references auth.users(id) on delete set null,
  kind          text not null check (kind in ('cash','emergency','investment','pension','property','debt')),
  label         text not null check (char_length(label) between 1 and 120),
  balance       numeric(14,2) not null default 0 check (balance >= 0 and balance < 1000000000),
  owner_id      uuid references auth.users(id) on delete set null,
  as_of         date not null default current_date,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  updated_by    uuid default auth.uid(),
  version       integer not null default 1
);
create index on public.assets(household_id);

-- ---------------------------------------------------------------------------
-- Relationship: appreciations (always shared) and check-ins (author decides)
-- ---------------------------------------------------------------------------
create table public.appreciations (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null default public.my_household() references public.households(id) on delete cascade,
  author_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  body          text not null check (char_length(body) between 1 and 2000),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  updated_by    uuid default auth.uid(),
  version       integer not null default 1
);
create index on public.appreciations(household_id);

create or replace function public.valid_ratings(r jsonb)
returns boolean language sql immutable set search_path = ''
as $$
  select jsonb_typeof(r) = 'object'
     and not exists (
       select 1 from jsonb_each(r) e
       where e.key not in ('home','love','money','body','mind')
          or jsonb_typeof(e.value) <> 'number'
          or (e.value)::numeric not in (1,2,3,4,5,6,7,8,9,10))
$$;

create table public.checkins (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null default public.my_household() references public.households(id) on delete cascade,
  author_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  checkin_date  date not null default current_date,
  ratings       jsonb not null default '{}' check (public.valid_ratings(ratings)),
  appreciation  text not null default '' check (char_length(appreciation) <= 2000),
  need          text not null default '' check (char_length(need) <= 2000),
  is_shared     boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  updated_by    uuid default auth.uid(),
  version       integer not null default 1
);
create index on public.checkins(household_id, checkin_date);

-- ---------------------------------------------------------------------------
-- Health log (private by default)
-- ---------------------------------------------------------------------------
create table public.health_logs (
  id                uuid primary key default gen_random_uuid(),
  household_id      uuid not null default public.my_household() references public.households(id) on delete cascade,
  author_id         uuid not null default auth.uid() references auth.users(id) on delete cascade,
  log_date          date not null default current_date,
  sleep_hours       numeric(3,1) check (sleep_hours between 0 and 24),
  exercise_minutes  integer check (exercise_minutes between 0 and 1440),
  movement          text not null default '' check (char_length(movement) <= 300),
  nutrition         text not null default '' check (char_length(nutrition) <= 1000),
  energy            smallint check (energy between 1 and 5),
  notes             text not null default '' check (char_length(notes) <= 2000),
  is_shared         boolean not null default false,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  updated_by        uuid default auth.uid(),
  version           integer not null default 1,
  unique (author_id, log_date)
);
create index on public.health_logs(household_id);

-- ---------------------------------------------------------------------------
-- Private journal (author only unless explicitly shared)
-- ---------------------------------------------------------------------------
create table public.journal_entries (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null default public.my_household() references public.households(id) on delete cascade,
  author_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title         text not null default '' check (char_length(title) <= 200),
  body          text not null check (char_length(body) between 1 and 50000),
  mood          smallint check (mood between 1 and 5),
  is_shared     boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  updated_by    uuid default auth.uid(),
  version       integer not null default 1
);
create index on public.journal_entries(household_id);
create index on public.journal_entries(author_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Joint decisions: approved only when BOTH members approve the exact text.
-- ---------------------------------------------------------------------------
create table public.decisions (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null default public.my_household() references public.households(id) on delete cascade,
  created_by    uuid default auth.uid() references auth.users(id) on delete set null,
  title         text not null check (char_length(title) between 1 and 200),
  details       text not null default '' check (char_length(details) <= 8000),
  pillar        text not null default 'home' check (pillar in ('home','love','money','body','mind')),
  withdrawn     boolean not null default false,
  status        text not null default 'open' check (status in ('open','approved','withdrawn')),
  decided_at    timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  updated_by    uuid default auth.uid(),
  version       integer not null default 1
);
create index on public.decisions(household_id);

create table public.decision_votes (
  decision_id   uuid not null references public.decisions(id) on delete cascade,
  user_id       uuid not null default auth.uid() references auth.users(id) on delete cascade,
  household_id  uuid not null default public.my_household() references public.households(id) on delete cascade,
  vote          text not null check (vote in ('approve','discuss')),
  comment       text not null default '' check (char_length(comment) <= 2000),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  primary key (decision_id, user_id)
);
create index on public.decision_votes(household_id);

create or replace function public.recompute_decision(d uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  dec public.decisions;
  members int;
  approvals int;
  new_status text;
begin
  select * into dec from public.decisions where id = d;
  if not found then return; end if;
  select count(*) into members from public.profiles where household_id = dec.household_id;
  select count(*) into approvals
    from public.decision_votes v join public.profiles p on p.id = v.user_id and p.household_id = dec.household_id
   where v.decision_id = d and v.vote = 'approve';
  new_status := case when dec.withdrawn then 'withdrawn'
                     when members = 2 and approvals = 2 then 'approved'
                     else 'open' end;
  if new_status is distinct from dec.status then
    update public.decisions
       set status = new_status,
           decided_at = case when new_status = 'approved' then now() else null end
     where id = d;
  end if;
end $$;

create or replace function public.decision_votes_changed()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  perform public.recompute_decision(coalesce(new.decision_id, old.decision_id));
  return null;
end $$;

create or replace function public.decision_vote_guard()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    new.decision_id := old.decision_id;
    new.user_id := old.user_id;
    new.household_id := old.household_id;
    new.created_at := old.created_at;
  end if;
  new.updated_at := now();
  -- the vote must belong to the decision's household
  if not exists (select 1 from public.decisions
                  where id = new.decision_id and household_id = new.household_id and status <> 'withdrawn') then
    raise exception 'Decision not open in this household';
  end if;
  return new;
end $$;

create or replace function public.decision_content_changed()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.title is distinct from old.title or new.details is distinct from old.details then
    -- previous approvals referred to different wording: reset them
    delete from public.decision_votes where decision_id = new.id;
  end if;
  if new.withdrawn is distinct from old.withdrawn then
    perform public.recompute_decision(new.id);
  end if;
  return null;
end $$;

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['goals','roadmap_items','events','budget_items','assets',
                           'appreciations','checkins','health_logs','journal_entries','decisions']
  loop
    execute format('create trigger touch before update on public.%I for each row execute function public.touch_row()', t);
  end loop;
end $$;

create trigger guard before insert or update on public.decision_votes
  for each row execute function public.decision_vote_guard();
create trigger recompute after insert or update or delete on public.decision_votes
  for each row execute function public.decision_votes_changed();
create trigger content_changed after update on public.decisions
  for each row execute function public.decision_content_changed();

create or replace function public.touch_profile()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.id := old.id;
  new.household_id := old.household_id;
  new.created_at := old.created_at;
  new.updated_at := now();
  return new;
end $$;
create trigger touch before update on public.profiles
  for each row execute function public.touch_profile();

create or replace function public.touch_household()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.id := old.id;
  new.created_at := old.created_at;
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;
create trigger touch before update on public.households
  for each row execute function public.touch_household();

-- ---------------------------------------------------------------------------
-- Invitation-only registration, enforced inside the database.
-- Any sign-up whose email has not been invited is rejected.
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare inv public.invitations;
begin
  if new.email is null then
    raise exception 'Registration is by invitation only';
  end if;
  select * into inv from public.invitations
   where email = lower(new.email) and accepted_at is null
   for update;
  if not found then
    raise exception 'Registration is by invitation only';
  end if;
  if (select count(*) from public.profiles where household_id = inv.household_id) >= 2 then
    raise exception 'This household already has two members';
  end if;
  insert into public.profiles (id, household_id, display_name, language)
  values (new.id, inv.household_id, inv.display_name, inv.language);
  update public.invitations set accepted_at = now() where email = inv.email;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Administrator bootstrap (run once with the service role / SQL editor).
create or replace function public.bootstrap_household(
  email_a text, name_a text, lang_a text,
  email_b text, name_b text, lang_b text,
  household_name text default 'Together')
returns uuid language plpgsql security definer set search_path = ''
as $$
declare h uuid;
begin
  insert into public.households(name) values (household_name) returning id into h;
  insert into public.invitations(email, household_id, display_name, language)
  values (lower(email_a), h, name_a, lang_a), (lower(email_b), h, name_b, lang_b);
  return h;
end $$;

-- Either member can invite the second member while a seat is free.
create or replace function public.invite_partner(partner_email text, partner_name text, partner_language text default 'en')
returns void language plpgsql security definer set search_path = ''
as $$
declare h uuid := public.my_household();
begin
  if h is null then raise exception 'Not a member'; end if;
  if (select count(*) from public.profiles where household_id = h)
   + (select count(*) from public.invitations where household_id = h and accepted_at is null) >= 2 then
    raise exception 'This household already has two members or a pending invitation';
  end if;
  insert into public.invitations(email, household_id, display_name, language, invited_by)
  values (lower(trim(partner_email)), h, trim(partner_name), partner_language, auth.uid());
end $$;

-- ---------------------------------------------------------------------------
-- Data export (everything the caller can see; RLS applies: SECURITY INVOKER)
-- ---------------------------------------------------------------------------
create or replace function public.export_my_data()
returns jsonb language sql stable security invoker set search_path = ''
as $$
  select jsonb_build_object(
    'exported_at',     now(),
    'profile',         (select to_jsonb(p) from public.profiles p where p.id = auth.uid()),
    'household',       (select to_jsonb(h) from public.households h where h.id = public.my_household()),
    'goals',           coalesce((select jsonb_agg(to_jsonb(x)) from public.goals x), '[]'),
    'roadmap_items',   coalesce((select jsonb_agg(to_jsonb(x)) from public.roadmap_items x), '[]'),
    'events',          coalesce((select jsonb_agg(to_jsonb(x)) from public.events x), '[]'),
    'budget_items',    coalesce((select jsonb_agg(to_jsonb(x)) from public.budget_items x), '[]'),
    'assets',          coalesce((select jsonb_agg(to_jsonb(x)) from public.assets x), '[]'),
    'appreciations',   coalesce((select jsonb_agg(to_jsonb(x)) from public.appreciations x), '[]'),
    'checkins',        coalesce((select jsonb_agg(to_jsonb(x)) from public.checkins x), '[]'),
    'health_logs',     coalesce((select jsonb_agg(to_jsonb(x)) from public.health_logs x), '[]'),
    'journal_entries', coalesce((select jsonb_agg(to_jsonb(x)) from public.journal_entries x), '[]'),
    'decisions',       coalesce((select jsonb_agg(to_jsonb(x)) from public.decisions x), '[]'),
    'decision_votes',  coalesce((select jsonb_agg(to_jsonb(x)) from public.decision_votes x), '[]')
  )
$$;

-- ---------------------------------------------------------------------------
-- Account deletion: removes the login, the profile and all personal data.
-- Shared items stay for the partner (creator reference is cleared).
-- ---------------------------------------------------------------------------
create or replace function public.delete_my_account()
returns void language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  h  uuid := public.my_household();
  my_email text;
  open_decisions uuid[];
begin
  if me is null then raise exception 'Not signed in'; end if;
  select email into my_email from auth.users where id = me;
  select array_agg(decision_id) into open_decisions from public.decision_votes where user_id = me;
  delete from public.goals where owner_id = me;            -- personal ambitions
  delete from public.invitations where email = lower(my_email);
  delete from auth.users where id = me;                    -- cascades to profile & private data
  if open_decisions is not null then
    perform public.recompute_decision(x) from unnest(open_decisions) as x;
  end if;
  if h is not null and not exists (select 1 from public.profiles where household_id = h) then
    delete from public.households where id = h;            -- last member: remove everything
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------
alter table public.households      enable row level security;
alter table public.profiles        enable row level security;
alter table public.invitations     enable row level security;
alter table public.goals           enable row level security;
alter table public.roadmap_items   enable row level security;
alter table public.events          enable row level security;
alter table public.budget_items    enable row level security;
alter table public.assets          enable row level security;
alter table public.appreciations   enable row level security;
alter table public.checkins        enable row level security;
alter table public.health_logs     enable row level security;
alter table public.journal_entries enable row level security;
alter table public.decisions       enable row level security;
alter table public.decision_votes  enable row level security;

-- Households & profiles
create policy household_read on public.households for select to authenticated
  using (id = public.my_household());
create policy household_rename on public.households for update to authenticated
  using (id = public.my_household()) with check (id = public.my_household());

create policy profiles_read on public.profiles for select to authenticated
  using (household_id = public.my_household());
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

create policy invitations_read on public.invitations for select to authenticated
  using (household_id = public.my_household());

-- Fully shared, equally editable tables
do $$
declare t text;
begin
  foreach t in array array['roadmap_items','events','budget_items','assets','decisions']
  loop
    execute format($f$
      create policy shared_select on public.%1$I for select to authenticated
        using (household_id = public.my_household());
      create policy shared_insert on public.%1$I for insert to authenticated
        with check (household_id = public.my_household() and created_by = auth.uid());
      create policy shared_update on public.%1$I for update to authenticated
        using (household_id = public.my_household())
        with check (household_id = public.my_household());
      create policy shared_delete on public.%1$I for delete to authenticated
        using (household_id = public.my_household());
    $f$, t);
  end loop;
end $$;

-- Assignees / owners must be household members
create policy member_refs on public.roadmap_items as restrictive for all to authenticated
  using (true) with check (assignee_id is null or public.is_member(assignee_id));
create policy member_refs on public.events as restrictive for all to authenticated
  using (true) with check (assignee_id is null or public.is_member(assignee_id));
create policy member_refs on public.budget_items as restrictive for all to authenticated
  using (true) with check (owner_id is null or public.is_member(owner_id));
create policy member_refs on public.assets as restrictive for all to authenticated
  using (true) with check (owner_id is null or public.is_member(owner_id));

-- Decisions: only the proposer can delete an open proposal; approved decisions are permanent
drop policy shared_delete on public.decisions;
create policy decisions_delete on public.decisions for delete to authenticated
  using (household_id = public.my_household() and created_by = auth.uid() and status <> 'approved');

-- Goals: joint goals editable by both; personal goals visible to the partner
-- unless private, but editable only by their owner.
create policy goals_select on public.goals for select to authenticated
  using (household_id = public.my_household()
         and (owner_id is null or owner_id = auth.uid() or is_private = false));
create policy goals_insert on public.goals for insert to authenticated
  with check (household_id = public.my_household() and created_by = auth.uid()
              and (owner_id is null or owner_id = auth.uid()));
create policy goals_update on public.goals for update to authenticated
  using (household_id = public.my_household() and (owner_id is null or owner_id = auth.uid()))
  with check (household_id = public.my_household() and (owner_id is null or owner_id = auth.uid()));
create policy goals_delete on public.goals for delete to authenticated
  using (household_id = public.my_household() and (owner_id is null or owner_id = auth.uid()));

-- Appreciations: shared with the partner; only the author edits or deletes
create policy appr_select on public.appreciations for select to authenticated
  using (household_id = public.my_household());
create policy appr_insert on public.appreciations for insert to authenticated
  with check (household_id = public.my_household() and author_id = auth.uid());
create policy appr_update on public.appreciations for update to authenticated
  using (author_id = auth.uid()) with check (author_id = auth.uid());
create policy appr_delete on public.appreciations for delete to authenticated
  using (author_id = auth.uid());

-- Personal tables: author only, partner reads only what the author shared
do $$
declare t text;
begin
  foreach t in array array['checkins','health_logs','journal_entries']
  loop
    execute format($f$
      create policy personal_select on public.%1$I for select to authenticated
        using (author_id = auth.uid()
               or (is_shared and household_id = public.my_household()));
      create policy personal_insert on public.%1$I for insert to authenticated
        with check (author_id = auth.uid() and household_id = public.my_household());
      create policy personal_update on public.%1$I for update to authenticated
        using (author_id = auth.uid()) with check (author_id = auth.uid());
      create policy personal_delete on public.%1$I for delete to authenticated
        using (author_id = auth.uid());
    $f$, t);
  end loop;
end $$;

-- Votes: everyone in the household sees votes; each person controls only their own
create policy votes_select on public.decision_votes for select to authenticated
  using (household_id = public.my_household());
create policy votes_insert on public.decision_votes for insert to authenticated
  with check (user_id = auth.uid() and household_id = public.my_household());
create policy votes_update on public.decision_votes for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy votes_delete on public.decision_votes for delete to authenticated
  using (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Privileges: nothing for anonymous visitors; status columns are server-owned
-- ---------------------------------------------------------------------------
revoke all on all tables in schema public from anon;
revoke all on all functions in schema public from anon, public;

grant select, insert, update, delete on all tables in schema public to authenticated;
revoke insert, update, delete on public.invitations from authenticated;
revoke insert, delete on public.households, public.profiles from authenticated;
revoke update on public.decisions from authenticated;
grant  update (title, details, pillar, withdrawn) on public.decisions to authenticated;
revoke update on public.profiles from authenticated;
grant  update (display_name, language, currency) on public.profiles to authenticated;
revoke update on public.households from authenticated;
grant  update (name, vision, target_move_date, fi_multiplier) on public.households to authenticated;

grant execute on function public.my_household(), public.is_member(uuid), public.valid_ratings(jsonb),
  public.invite_partner(text, text, text), public.export_my_data(), public.delete_my_account()
  to authenticated;
-- bootstrap_household and recompute_decision stay administrator-only
revoke execute on function public.bootstrap_household(text,text,text,text,text,text,text) from authenticated;
revoke execute on function public.recompute_decision(uuid) from authenticated;

alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke execute on functions from anon, public;

-- ---------------------------------------------------------------------------
-- Realtime (postgres_changes respects the RLS policies above)
-- ---------------------------------------------------------------------------
alter publication supabase_realtime add table
  public.profiles, public.households, public.goals, public.roadmap_items, public.events,
  public.budget_items, public.assets, public.appreciations, public.checkins,
  public.health_logs, public.journal_entries, public.decisions, public.decision_votes;
