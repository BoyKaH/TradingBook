-- Verdict « conforme à mes conditions », posé avant de connaître le résultat,
-- et « observé, pas pris » (avec la raison et le résultat théorique).
-- À coller une fois dans Supabase → SQL Editor → Run. Aucune donnée existante ne change.

alter table public.trades add column if not exists conforme boolean;
alter table public.trades add column if not exists observed boolean;
alter table public.trades add column if not exists observed_reason text;
alter table public.trades add column if not exists observed_outcome text check (observed_outcome in ('TP','SL','BE'));
-- Une observation n'a pas forcément de sens (Long / Short).
alter table public.trades alter column direction drop not null;

notify pgrst, 'reload schema';
