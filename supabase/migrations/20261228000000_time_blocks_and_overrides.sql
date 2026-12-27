-- Time the business keeps free during its opening hours, such as a meeting. Whole days off stay in business_closures.
create table if not exists public.business_time_blocks (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  start_at timestamptz not null,
  end_at timestamptz not null,
  reason text,
  created_at timestamptz not null default now(),
  constraint business_time_blocks_valid_range check (end_at > start_at and end_at <= start_at + interval '24 hours'),
  constraint business_time_blocks_reason_length check (char_length(reason) <= 120)
);

create index if not exists business_time_blocks_business_start_idx
  on public.business_time_blocks(business_id, start_at);

alter table public.business_time_blocks enable row level security;

revoke all on public.business_time_blocks from anon, authenticated;
grant select, insert, delete on public.business_time_blocks to authenticated;
grant all on public.business_time_blocks to service_role;

create policy "Owners can manage time blocks" on public.business_time_blocks
for all to authenticated
using (exists (select 1 from public.businesses b where b.id = business_time_blocks.business_id and b.owner_id = (select auth.uid())))
with check (exists (select 1 from public.businesses b where b.id = business_time_blocks.business_id and b.owner_id = (select auth.uid())));

-- Set when the owner knowingly books outside the usual rules, such as a walk-in after closing time.
alter table public.appointments
  add column if not exists overrides_rules boolean not null default false;

-- Same rules as before, plus: no bookings in blocked time, and the owner may override the timing rules.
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

  return new;
end;
$$;
