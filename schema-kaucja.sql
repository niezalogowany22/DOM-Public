-- =====================================================================
-- Dom — paragony kaucyjne (bony z automatu za butelki i puszki)
-- Supabase → SQL Editor → New query → wklej całość → Run. Można uruchomić ponownie.
-- =====================================================================

create table if not exists deposit_receipts (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  shop         text not null,
  amount       numeric(8,2) not null check (amount > 0),
  number       text,                          -- kod z paragonu (do zeskanowania przy kasie)
  format       text,                          -- EAN13, CODE128, QR…
  issued_on    date not null default current_date,
  expires_on   date,                          -- jeśli sklep podaje termin ważności
  note         text,
  used_on      date,                          -- null = do wykorzystania
  used_by      uuid references auth.users(id) on delete set null,
  created_by   uuid references auth.users(id) on delete set null default auth.uid(),
  created_at   timestamptz not null default now()
);
create index if not exists deposit_receipts_open on deposit_receipts (household_id) where used_on is null;

alter table deposit_receipts enable row level security;
drop policy if exists p_deposit_receipts_all on deposit_receipts;
create policy p_deposit_receipts_all on deposit_receipts for all
  using (is_member(household_id)) with check (is_member(household_id));

do $$ begin
  begin alter publication supabase_realtime add table deposit_receipts; exception when others then null; end;
end $$;
