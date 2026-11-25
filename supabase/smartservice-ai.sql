-- Миграция SmartService AI. Выполнять после supabase/staff-access.sql и резервной копии базы.
-- Добавляет статусы уборки, задачи уборки, события, прочитанные уведомления и функции с проверкой прав.
begin;

do $$
begin
  if to_regclass('public.staff_approvals') is null then
    raise exception 'Сначала выполните supabase/staff-access.sql.';
  end if;
  if to_regclass('public.cleaning_tasks') is not null or to_regclass('public.event_reads') is not null then
    raise exception 'Миграция уже применялась: таблицы cleaning_tasks или event_reads существуют.';
  end if;
end
$$;

-- Статусы столиков: occupied -> vacated -> cleaning -> ready.
-- Старые значения: free и reserved становятся ready (в новом процессе брони нет).
drop trigger if exists log_table_status_change on public.restaurant_tables;
drop function if exists public.log_table_status_change();

alter table public.restaurant_tables
  add column employee_id uuid references auth.users(id) on delete set null;

do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.restaurant_tables'::regclass
      and contype = 'c' and pg_get_constraintdef(oid) ilike '%status%'
  loop
    execute format('alter table public.restaurant_tables drop constraint %I', c.conname);
  end loop;
end
$$;

update public.restaurant_tables set status = 'ready'
  where status is null or status not in ('occupied', 'vacated', 'cleaning', 'ready');
alter table public.restaurant_tables alter column status set default 'ready';
alter table public.restaurant_tables alter column status set not null;
alter table public.restaurant_tables add constraint restaurant_tables_status_check
  check (status in ('occupied', 'vacated', 'cleaning', 'ready'));

-- Прямые изменения столиков из браузера закрыты: только функции ниже.
drop policy "Сотрудники добавляют столики" on public.restaurant_tables;
drop policy "Сотрудники меняют столики" on public.restaurant_tables;
revoke insert, update on public.restaurant_tables from authenticated;
revoke usage on sequence public.restaurant_tables_id_seq from authenticated;

-- События.
alter table public.activity_logs
  add column event_type text not null default 'info',
  add column employee_name text,
  add column user_id uuid references auth.users(id) on delete set null;

-- Профили: роль по умолчанию, имя редактируется самим пользователем.
update public.profiles set role = 'employee' where role is null or btrim(role) = '';
alter table public.profiles alter column role set default 'employee';
alter table public.profiles add constraint profiles_full_name_length
  check (full_name is null or char_length(full_name) <= 80);
grant insert (full_name), update (full_name) on public.profiles to authenticated;

create function public.app_is_staff(p_uid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.staff_approvals where user_id = p_uid)
$$;
revoke all on function public.app_is_staff(uuid) from public, anon;
grant execute on function public.app_is_staff(uuid) to authenticated;

create policy "Сотрудники видят профили сотрудников" on public.profiles
  for select to authenticated
  using (public.app_is_staff((select auth.uid())) and public.app_is_staff(id));

-- Задачи уборки.
create table public.cleaning_tasks (
  id bigint generated always as identity primary key,
  table_id int not null references public.restaurant_tables(id) on delete cascade,
  employee_id uuid references auth.users(id) on delete set null,
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  cancelled_at timestamptz,
  check (completed_at is null or completed_at >= started_at)
);
create index cleaning_tasks_open_idx on public.cleaning_tasks (table_id)
  where completed_at is null and cancelled_at is null;
create index cleaning_tasks_completed_idx on public.cleaning_tasks (completed_at desc);
alter table public.cleaning_tasks enable row level security;
revoke all on public.cleaning_tasks from public, anon, authenticated;
grant select on public.cleaning_tasks to authenticated;
create policy "Сотрудники видят задачи уборки" on public.cleaning_tasks
  for select to authenticated
  using (exists (select 1 from public.staff_approvals where user_id = (select auth.uid())));

-- Прочитанные уведомления (отдельно для каждого пользователя).
create table public.event_reads (
  user_id uuid not null references auth.users(id) on delete cascade,
  event_id int not null references public.activity_logs(id) on delete cascade,
  primary key (user_id, event_id)
);
alter table public.event_reads enable row level security;
revoke all on public.event_reads from public, anon, authenticated;
grant select on public.event_reads to authenticated;
create policy "Чтение собственных отметок" on public.event_reads
  for select to authenticated using (user_id = (select auth.uid()));

-- Внутренние функции.
create function public.app_require_staff()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare uid uuid := auth.uid();
begin
  if uid is null or not exists (select 1 from public.staff_approvals where user_id = uid) then
    raise exception 'Access denied. Your staff access is not approved.' using errcode = '42501';
  end if;
  return uid;
end
$$;

-- 0 — сотрудник, 1 — менеджер смены, 2 — владелец.
create function public.app_level(p_uid uuid)
returns int
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select case btrim(regexp_replace(lower(coalesce(role, '')), '[\s_-]+', ' ', 'g'))
      when 'owner' then 2
      when 'admin' then 2
      when 'manager' then 1
      when 'shift manager' then 1
      else 0
    end
    from public.profiles where id = p_uid
  ), 0)
$$;

create function public.app_display_name(p_uid uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select coalesce(nullif(btrim(full_name), ''), nullif(split_part(email, '@', 1), ''))
     from public.profiles where id = p_uid),
    'Unknown'
  )
$$;

create function public.app_status_label(p_status text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_status
    when 'occupied' then 'Occupied'
    when 'vacated' then 'Vacated'
    when 'cleaning' then 'Cleaning'
    when 'ready' then 'Ready'
    else coalesce(p_status, 'Unknown')
  end
$$;

create function public.app_log(p_table_id int, p_type text, p_text text, p_uid uuid, p_employee text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.activity_logs (table_id, action, user_email, event_type, employee_name, user_id)
  values (p_table_id, p_text, coalesce(auth.jwt() ->> 'email', ''), p_type, p_employee, p_uid)
$$;

revoke all on function public.app_require_staff(), public.app_level(uuid), public.app_display_name(uuid),
  public.app_status_label(text), public.app_log(int, text, text, uuid, text)
  from public, anon, authenticated;

-- Публичные функции (RPC).
create function public.app_mark_vacated(p_table_id int)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := public.app_require_staff();
  t public.restaurant_tables;
begin
  if public.app_level(uid) < 1 then
    raise exception 'Only managers can do this.' using errcode = '42501';
  end if;
  select * into t from public.restaurant_tables where id = p_table_id for update;
  if not found then raise exception 'Table not found.'; end if;
  if t.status <> 'occupied' then raise exception 'This table is not occupied.'; end if;
  update public.restaurant_tables
    set status = 'vacated', employee_id = null, updated_at = now(), updated_by = uid
    where id = p_table_id;
  perform public.app_log(p_table_id, 'vacant', t.table_number || ' is vacant. Cleaning required.', uid, null);
end
$$;

create function public.app_start_cleaning(p_table_id int, p_employee_id uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := public.app_require_staff();
  emp uuid;
  emp_name text;
  t public.restaurant_tables;
begin
  emp := coalesce(p_employee_id, uid);
  if emp <> uid and public.app_level(uid) < 1 then
    raise exception 'Only managers can assign cleaning to another employee.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.staff_approvals where user_id = emp) then
    raise exception 'The selected employee is not approved staff.';
  end if;
  select * into t from public.restaurant_tables where id = p_table_id for update;
  if not found then raise exception 'Table not found.'; end if;
  if t.status <> 'vacated' then raise exception 'This table is not waiting for cleaning.'; end if;
  update public.restaurant_tables
    set status = 'cleaning', employee_id = emp, updated_at = now(), updated_by = uid
    where id = p_table_id;
  insert into public.cleaning_tasks (table_id, employee_id) values (p_table_id, emp);
  emp_name := public.app_display_name(emp);
  perform public.app_log(p_table_id, 'start', emp_name || ' started cleaning ' || t.table_number || '.', uid, emp_name);
end
$$;

create function public.app_complete_cleaning(p_table_id int)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := public.app_require_staff();
  t public.restaurant_tables;
begin
  select * into t from public.restaurant_tables where id = p_table_id for update;
  if not found then raise exception 'Table not found.'; end if;
  if t.status <> 'cleaning' then raise exception 'This table is not being cleaned.'; end if;
  if t.employee_id is distinct from uid and public.app_level(uid) < 1 then
    raise exception 'Only the assigned employee or a manager can complete this task.' using errcode = '42501';
  end if;
  update public.restaurant_tables
    set status = 'ready', updated_at = now(), updated_by = uid
    where id = p_table_id;
  update public.cleaning_tasks set completed_at = now()
    where table_id = p_table_id and completed_at is null and cancelled_at is null;
  perform public.app_log(p_table_id, 'done', t.table_number || ' is now ready.', uid,
    case when t.employee_id is null then null else public.app_display_name(t.employee_id) end);
end
$$;

create function public.app_correct_status(p_table_id int, p_status text, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := public.app_require_staff();
  t public.restaurant_tables;
  note text := left(btrim(coalesce(p_note, '')), 200);
begin
  if public.app_level(uid) < 1 then
    raise exception 'Only managers can do this.' using errcode = '42501';
  end if;
  if p_status is null or p_status not in ('occupied', 'vacated', 'cleaning', 'ready') then
    raise exception 'Unknown status.';
  end if;
  select * into t from public.restaurant_tables where id = p_table_id for update;
  if not found then raise exception 'Table not found.'; end if;
  if t.status = p_status then raise exception 'The table is already in that status.'; end if;
  if t.status = 'cleaning' then
    update public.cleaning_tasks set cancelled_at = now()
      where table_id = p_table_id and completed_at is null and cancelled_at is null;
  end if;
  update public.restaurant_tables
    set status = p_status,
        employee_id = case when p_status = 'cleaning' then uid else null end,
        updated_at = now(), updated_by = uid
    where id = p_table_id;
  if p_status = 'cleaning' then
    insert into public.cleaning_tasks (table_id, employee_id) values (p_table_id, uid);
  end if;
  perform public.app_log(p_table_id, 'fix',
    public.app_display_name(uid) || ' corrected ' || t.table_number || ': ' ||
    public.app_status_label(t.status) || ' → ' || public.app_status_label(p_status) ||
    case when note <> '' then ' (' || note || ')' else '' end,
    uid, null);
end
$$;

create function public.app_report_problem(p_table_id int, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := public.app_require_staff();
  t public.restaurant_tables;
  note text := left(btrim(coalesce(p_note, '')), 200);
begin
  select * into t from public.restaurant_tables where id = p_table_id;
  if not found then raise exception 'Table not found.'; end if;
  perform public.app_log(p_table_id, 'warn',
    public.app_display_name(uid) || ' reported a problem at ' || t.table_number || '.' ||
    case when note <> '' then ' ' || note else '' end,
    uid, null);
end
$$;

create function public.app_add_table(p_table_number text, p_seats int)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := public.app_require_staff();
  name text := btrim(coalesce(p_table_number, ''));
  new_id int;
begin
  if public.app_level(uid) < 2 then
    raise exception 'Only the owner can add tables.' using errcode = '42501';
  end if;
  if name = '' or char_length(name) > 60 then raise exception 'Enter a table name up to 60 characters.'; end if;
  if p_seats is null or p_seats < 1 or p_seats > 100 then raise exception 'Seats must be between 1 and 100.'; end if;
  insert into public.restaurant_tables (table_number, seats, status, updated_at, updated_by)
    values (name, p_seats, 'ready', now(), uid)
    returning id into new_id;
  perform public.app_log(new_id, 'info', name || ' was added.', uid, null);
end
$$;

create function public.app_mark_read(p_event_id int)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare uid uuid := public.app_require_staff();
begin
  insert into public.event_reads (user_id, event_id)
    select uid, id from public.activity_logs where id = p_event_id
    on conflict do nothing;
end
$$;

create function public.app_mark_all_read()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare uid uuid := public.app_require_staff();
begin
  insert into public.event_reads (user_id, event_id)
    select uid, id from public.activity_logs
    on conflict do nothing;
end
$$;

revoke all on function public.app_mark_vacated(int), public.app_start_cleaning(int, uuid),
  public.app_complete_cleaning(int), public.app_correct_status(int, text, text),
  public.app_report_problem(int, text), public.app_add_table(text, int),
  public.app_mark_read(int), public.app_mark_all_read()
  from public, anon, authenticated;
grant execute on function public.app_mark_vacated(int), public.app_start_cleaning(int, uuid),
  public.app_complete_cleaning(int), public.app_correct_status(int, text, text),
  public.app_report_problem(int, text), public.app_add_table(text, int),
  public.app_mark_read(int), public.app_mark_all_read()
  to authenticated;

-- Realtime для задач уборки (столики и журнал уже включены).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'cleaning_tasks'
     ) then
    alter publication supabase_realtime add table public.cleaning_tasks;
  end if;
end
$$;

commit;
