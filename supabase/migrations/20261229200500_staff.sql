-- Doctors, stylists, agents: the people customers book with. A business without any works as before.
create table if not exists public.staff (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  role text check (char_length(role) <= 80),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (id, business_id)
);
create index if not exists staff_business_id_idx on public.staff(business_id);

-- Someone's own working hours, inside the opening hours. Nobody needs these: without them, they work all opening hours.
create table if not exists public.staff_hours (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  staff_id uuid not null,
  day_of_week smallint not null check (day_of_week between 0 and 6),
  start_time time not null,
  end_time time not null,
  check (end_time > start_time),
  foreign key (staff_id, business_id) references public.staff(id, business_id) on delete cascade
);
create index if not exists staff_hours_staff_id_idx on public.staff_hours(staff_id, business_id);
create index if not exists staff_hours_business_id_idx on public.staff_hours(business_id);

alter table public.staff enable row level security;
alter table public.staff_hours enable row level security;
revoke all on public.staff, public.staff_hours from anon, authenticated;
grant select, insert, update, delete on public.staff, public.staff_hours to authenticated;
grant all on public.staff, public.staff_hours to service_role;

create policy "Owners can manage staff" on public.staff
for all to authenticated
using (exists (select 1 from public.businesses b where b.id = staff.business_id and b.owner_id = (select auth.uid())))
with check (exists (select 1 from public.businesses b where b.id = staff.business_id and b.owner_id = (select auth.uid())));

create policy "Owners can manage staff hours" on public.staff_hours
for all to authenticated
using (exists (select 1 from public.businesses b where b.id = staff_hours.business_id and b.owner_id = (select auth.uid())))
with check (exists (select 1 from public.businesses b where b.id = staff_hours.business_id and b.owner_id = (select auth.uid())));

-- Both columns together, so a booking can never point at another business's staff.
-- Someone with bookings can be hidden but not deleted, so past bookings keep their name.
alter table public.appointments
  add column if not exists staff_id uuid,
  add constraint appointments_staff_fkey foreign key (staff_id, business_id) references public.staff(id, business_id);
create index if not exists appointments_staff_id_idx on public.appointments(staff_id, business_id);

-- Empty blocks everyone.
alter table public.business_time_blocks
  add column if not exists staff_id uuid,
  add constraint business_time_blocks_staff_fkey foreign key (staff_id, business_id) references public.staff(id, business_id) on delete cascade;
create index if not exists business_time_blocks_staff_id_idx on public.business_time_blocks(staff_id, business_id);

-- One booking at a time per person, where it was one per business. Without staff the two are the same.
alter table public.appointments
  drop constraint if exists appointments_no_overlapping_active;
alter table public.appointments
  add constraint appointments_no_overlapping_active
  exclude using gist (
    (coalesce(staff_id, business_id)) with =,
    tstzrange(start_at, end_at, '[)') with &&
  ) where (status <> 'cancelled' and end_at > start_at);

-- Same rules as before, plus the ones about staff.
create or replace function public.validate_appointment_booking()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
declare
  business_record record;
  settings_record record;
  service_record record;
  staff_active boolean;
  local_start timestamp;
  local_end timestamp;
  local_day_of_week integer;
  requested_duration integer;
  within_business_hours boolean;
begin
  -- The booking rules apply when a time is chosen, not to later bookkeeping: marking a past
  -- appointment completed, or clearing the service of one when that service is deleted.
  if tg_op = 'UPDATE'
    and old.status <> 'cancelled'
    and new.business_id = old.business_id
    and new.start_at = old.start_at
    and new.end_at = old.end_at
    and (new.service_id is null or new.service_id is not distinct from old.service_id)
    -- Naming someone for a booking that had nobody is bookkeeping too. Swapping people is not.
    and (old.staff_id is null or new.staff_id is not distinct from old.staff_id)
  then
    return new;
  end if;

  if new.end_at <= new.start_at then
    raise exception 'Appointment end time must be after start time';
  end if;

  select b.id, b.owner_id, b.timezone, b.is_active
    into business_record
  from public.businesses b
  where b.id = new.business_id;

  if not found then
    raise exception 'Business not found';
  end if;

  if business_record.is_active = false then
    raise exception 'Business is not accepting appointments';
  end if;

  if new.service_id is not null then
    select s.id, s.duration_minutes, s.is_active
      into service_record
    from public.services s
    where s.id = new.service_id
      and s.business_id = new.business_id;

    if not found or service_record.is_active = false then
      raise exception 'Selected service is not available for this business';
    end if;
  end if;

  -- Businesses without staff keep one shared calendar. With staff, every booking is with one of them.
  if new.staff_id is null then
    if exists (select 1 from public.staff s where s.business_id = new.business_id and s.is_active) then
      raise exception 'Choose who the appointment is with';
    end if;
  else
    -- The foreign key already makes sure that this person belongs to this business.
    select s.is_active into staff_active from public.staff s where s.id = new.staff_id;
    if staff_active is distinct from true then
      raise exception 'Selected staff member is not available';
    end if;
  end if;

  -- The constraint below stops two bookings with the same person. A booking with nobody named could be
  -- with anyone, so it may not overlap any other.
  if exists (
    select 1
    from public.appointments a
    where a.business_id = new.business_id
      and a.id <> new.id
      and a.status <> 'cancelled'
      and (a.staff_id is null) <> (new.staff_id is null)
      and a.start_at < new.end_at
      and a.end_at > new.start_at
  ) then
    raise exception 'This time overlaps another appointment';
  end if;

  -- Only the signed-in owner can override. Customers' bookings arrive without a signed-in user,
  -- so this column does nothing for them. Overlapping another appointment is never allowed.
  if new.overrides_rules and business_record.owner_id = auth.uid() then
    return new;
  end if;

  if new.start_at <= now() then
    raise exception 'Appointments must be scheduled in the future';
  end if;

  select s.appointment_duration_minutes, s.advance_booking_days
    into settings_record
  from public.business_booking_settings s
  where s.business_id = new.business_id;

  if not found then
    raise exception 'Booking settings are not configured';
  end if;

  if new.start_at > now() + make_interval(days => settings_record.advance_booking_days) then
    raise exception 'Appointment is outside the booking window';
  end if;

  if new.service_id is not null then
    requested_duration := service_record.duration_minutes;
  else
    requested_duration := settings_record.appointment_duration_minutes;
  end if;

  if extract(epoch from (new.end_at - new.start_at)) <> requested_duration * 60 then
    raise exception 'Appointment duration does not match the configured service duration';
  end if;

  local_start := new.start_at at time zone coalesce(business_record.timezone, 'UTC');
  local_end := new.end_at at time zone coalesce(business_record.timezone, 'UTC');

  if local_start::date <> local_end::date then
    raise exception 'Appointments cannot cross local calendar days';
  end if;

  if exists (
    select 1
    from public.business_closures c
    where c.business_id = new.business_id
      and local_start::date between c.starts_on and c.ends_on
  ) then
    raise exception 'Business is closed on this date';
  end if;

  if exists (
    select 1
    from public.business_time_blocks t
    where t.business_id = new.business_id
      and (t.staff_id is null or t.staff_id = new.staff_id)
      and t.start_at < new.end_at
      and t.end_at > new.start_at
  ) then
    raise exception 'This time is blocked';
  end if;

  local_day_of_week := extract(dow from local_start)::integer;

  select exists (
    select 1
    from public.business_hours h
    where h.business_id = new.business_id
      and h.day_of_week = local_day_of_week
      and local_start::time >= h.start_time
      and local_end::time <= h.end_time
  ) into within_business_hours;

  if not within_business_hours then
    raise exception 'Appointment is outside business hours';
  end if;

  -- People without hours of their own work whenever the business is open.
  if new.staff_id is not null
    and exists (select 1 from public.staff_hours h where h.staff_id = new.staff_id)
    and not exists (
      select 1
      from public.staff_hours h
      where h.staff_id = new.staff_id
        and h.day_of_week = local_day_of_week
        and local_start::time >= h.start_time
        and local_end::time <= h.end_time
    )
  then
    raise exception 'Appointment is outside working hours of the staff member';
  end if;

  return new;
end;
$$;

drop trigger if exists validate_appointment_booking_trigger on public.appointments;
create trigger validate_appointment_booking_trigger
before insert or update of business_id, service_id, staff_id, start_at, end_at, status
on public.appointments
for each row
when (new.status <> 'cancelled')
execute function public.validate_appointment_booking();
