-- Records objects that exist in the live project but were never in a migration,
-- so a new database matches production. Changes nothing where they already exist.

alter table public.businesses
  add column if not exists address text,
  add column if not exists description text,
  add column if not exists business_id text not null default (gen_random_uuid())::text,
  add column if not exists business_name text not null default 'Unnamed business',
  add column if not exists calendar_id text not null default 'not-configured';

create unique index if not exists businesses_business_id_key
  on public.businesses(business_id);

alter table public.business_hours enable row level security;

drop policy if exists "Owners can view business hours" on public.business_hours;
create policy "Owners can view business hours" on public.business_hours
for select to authenticated
using (exists (select 1 from public.businesses b where b.id = business_hours.business_id and b.owner_id = (select auth.uid())));

drop policy if exists "Owners can create business hours" on public.business_hours;
create policy "Owners can create business hours" on public.business_hours
for insert to authenticated
with check (exists (select 1 from public.businesses b where b.id = business_hours.business_id and b.owner_id = (select auth.uid())));

drop policy if exists "Owners can update business hours" on public.business_hours;
create policy "Owners can update business hours" on public.business_hours
for update to authenticated
using (exists (select 1 from public.businesses b where b.id = business_hours.business_id and b.owner_id = (select auth.uid())))
with check (exists (select 1 from public.businesses b where b.id = business_hours.business_id and b.owner_id = (select auth.uid())));

drop policy if exists "Owners can delete business hours" on public.business_hours;
create policy "Owners can delete business hours" on public.business_hours
for delete to authenticated
using (exists (select 1 from public.businesses b where b.id = business_hours.business_id and b.owner_id = (select auth.uid())));
