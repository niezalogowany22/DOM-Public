-- Etap 22 (opcjonalnie): kto odhaczył produkt na liście zakupów — pokazuje inicjał przy pozycji w koszyku.
-- Bezpieczne przy ponownym uruchomieniu. Aplikacja działa też bez tej kolumny (wtedy bez inicjału).
alter table shop_items add column if not exists done_by uuid references auth.users(id) on delete set null;
