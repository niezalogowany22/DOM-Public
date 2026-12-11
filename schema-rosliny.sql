-- =====================================================================
-- Dom — rośliny i podlewanie
-- Supabase → SQL Editor → New query → wklej całość → Run. Można uruchomić ponownie.
-- =====================================================================

create table if not exists plants (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references households(id) on delete cascade,
  name          text not null,                 -- nazwa wyświetlana (np. „Monstera”)
  latin         text,
  room          text,                          -- Salon, Sypialnia…
  species       text,                          -- klucz z bazy Dom
  care          jsonb not null default '{}'::jsonb,  -- światło, woda, wilgotność, temp., trująca, zakresy dni lato/zima, porada
  interval_days int check (interval_days between 1 and 120),   -- ręcznie ustawiony okres (null = sugerowany)
  factor        numeric(4,2) not null default 1 check (factor between 0.3 and 3),  -- dopasowanie sugestii do Waszych podlewań
  last_watered  date,
  next_due      date,                          -- liczone w aplikacji; używa go poranne powiadomienie
  calendar      boolean not null default true, -- termin w Kalendarzu Google
  cal_event_id  text,
  photo_path    text,                          -- zdjęcie (bucket receipts)
  note          text,
  created_at    timestamptz not null default now()
);
-- liczba sztuk na jednej karcie (np. 3 sansewierie podlewane razem)
alter table plants add column if not exists qty int not null default 1;
do $$ begin
  alter table plants add constraint plants_qty_check check (qty between 1 and 50);
exception when duplicate_object then null; end $$;

create table if not exists plant_waterings (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references households(id) on delete cascade,
  plant_id      uuid not null references plants(id) on delete cascade,
  day           date not null default current_date,
  user_id       uuid references auth.users(id) on delete set null default auth.uid(),
  created_at    timestamptz not null default now()
);
create index if not exists plant_waterings_plant on plant_waterings (plant_id, day desc);

create table if not exists plant_settings (
  household_id  uuid primary key references households(id) on delete cascade,
  calendar_id   text,                          -- kalendarz Google na terminy podlewania
  updated_at    timestamptz not null default now()
);

alter table plants          enable row level security;
alter table plant_waterings enable row level security;
alter table plant_settings  enable row level security;
drop policy if exists p_plants_all on plants;
create policy p_plants_all on plants for all using (is_member(household_id)) with check (is_member(household_id));
drop policy if exists p_plant_waterings_all on plant_waterings;
create policy p_plant_waterings_all on plant_waterings for all using (is_member(household_id)) with check (is_member(household_id));
drop policy if exists p_plant_settings_all on plant_settings;
create policy p_plant_settings_all on plant_settings for all using (is_member(household_id)) with check (is_member(household_id));

do $$ begin
  begin alter publication supabase_realtime add table plants;          exception when others then null; end;
  begin alter publication supabase_realtime add table plant_waterings; exception when others then null; end;
  begin alter publication supabase_realtime add table plant_settings;  exception when others then null; end;
end $$;
