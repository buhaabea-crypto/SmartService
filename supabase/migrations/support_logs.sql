-- Логи email-агента поддержки. Текст писем не хранится.
create table if not exists public.support_logs (
  id uuid primary key default gen_random_uuid(), -- вебхук пишет сюда id письма: защита от повторной доставки
  email text not null,
  intent text not null,
  reset_sent boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists support_logs_email_created_at_idx
  on public.support_logs (email, created_at desc);

-- Доступ только у серверного ключа: политик для anon и authenticated нет намеренно.
alter table public.support_logs enable row level security;
revoke all on public.support_logs from anon, authenticated;
grant select, insert, update, delete on public.support_logs to service_role;
