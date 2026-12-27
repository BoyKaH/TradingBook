-- Comptes propfirm : leurs règles et le drawdown restant, pour calculer le risque par trade.
-- À coller une fois dans Supabase → SQL Editor → Run. Aucune donnée existante ne change.

create table if not exists public.prop_accounts (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name                text not null,
  size                numeric not null check (size > 0),
  max_drawdown        numeric not null check (max_drawdown > 0),
  drawdown_left       numeric not null check (drawdown_left >= 0),
  daily_loss          numeric check (daily_loss > 0),          -- facultatif
  risk_pct            numeric not null default 10 check (risk_pct > 0 and risk_pct <= 100), -- % du drawdown restant
  drawdown_updated_at timestamptz not null default now(),
  created_at          timestamptz not null default now()
);

create index if not exists prop_accounts_user_idx on public.prop_accounts (user_id);

alter table public.prop_accounts enable row level security;
drop policy if exists "own prop accounts" on public.prop_accounts;
create policy "own prop accounts" on public.prop_accounts
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

revoke all on public.prop_accounts from anon;
grant select, insert, update, delete on public.prop_accounts to authenticated;

notify pgrst, 'reload schema';
