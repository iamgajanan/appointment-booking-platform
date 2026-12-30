-- The owner's name, and the owner as the first person customers book with. Owners who do not see
-- customers themselves hide their entry on the Team page.
alter table public.businesses
  add column if not exists owner_name text check (char_length(btrim(owner_name)) between 1 and 80);
grant update (owner_name) on public.businesses to authenticated;

alter table public.staff
  add column if not exists is_owner boolean not null default false;
create unique index if not exists staff_one_owner_idx on public.staff(business_id) where is_owner;

-- Keeps the owner's entry in the team in step with the name in the business profile.
create or replace function public.sync_owner_staff()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
declare
  owner_staff_id uuid;
begin
  if new.owner_name is null or (tg_op = 'UPDATE' and new.owner_name is not distinct from old.owner_name) then
    return new;
  end if;

  update public.staff s set name = new.owner_name where s.business_id = new.id and s.is_owner;
  if found then
    return new;
  end if;

  -- Owners may have added themselves already.
  update public.staff s set is_owner = true
  where s.id = (select m.id from public.staff m where m.business_id = new.id and lower(btrim(m.name)) = lower(btrim(new.owner_name)) order by m.created_at limit 1);
  if found then
    return new;
  end if;

  insert into public.staff (business_id, name, is_owner) values (new.id, new.owner_name, true) returning id into owner_staff_id;

  -- Until now nobody else worked here, so bookings without a name were with the owner.
  if not exists (select 1 from public.staff s where s.business_id = new.id and s.id <> owner_staff_id) then
    update public.appointments a set staff_id = owner_staff_id
    where a.business_id = new.id and a.staff_id is null and a.status in ('pending', 'confirmed') and a.end_at > now();
  end if;
  return new;
end;
$$;
revoke all on function public.sync_owner_staff() from public, anon, authenticated;

drop trigger if exists sync_owner_staff_trigger on public.businesses;
create trigger sync_owner_staff_trigger
after insert or update of owner_name on public.businesses
for each row execute function public.sync_owner_staff();

-- Owners were asked for their name when their account was made.
update public.businesses b
set owner_name = left(btrim(p.full_name), 80)
from public.profiles p
where p.id = b.owner_id and b.owner_name is null and btrim(p.full_name) <> '';
