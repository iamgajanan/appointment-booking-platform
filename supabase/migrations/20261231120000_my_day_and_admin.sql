-- "My day": staff sign in to see their own queue, take breaks and say that they are running late.

-- The login of a doctor or stylist, if they have one. Only the server links logins, so owners
-- can change everything else about their staff but not these two columns.
alter table public.staff
  add column if not exists user_id uuid references auth.users(id) on delete set null,
  add column if not exists login_email text check (char_length(login_email) between 3 and 254);
create unique index if not exists staff_user_id_idx on public.staff(user_id, business_id) where user_id is not null;
revoke insert, update on public.staff from authenticated;
grant insert (business_id, name, role, is_active, is_owner) on public.staff to authenticated;
grant update (name, role, is_active, is_owner) on public.staff to authenticated;

alter table public.appointments
  add column if not exists started_at timestamptz,
  add column if not exists finished_at timestamptz,
  -- Closed because the customer did not come. The status is "completed", so it can be undone.
  add column if not exists no_show boolean not null default false,
  -- The time the customer chose, once the business has moved it. They may then change it without notice.
  add column if not exists moved_from timestamptz,
  -- The business moved it by more than a little, and the customer has not agreed yet.
  add column if not exists awaiting_reply boolean not null default false,
  -- When a customer was told to come because their doctor is running late. The booking keeps its time.
  add column if not exists expected_at timestamptz;

-- Same rules as before. Only the check for shifted days is new.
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

  -- apply_day_shift has checked these times itself: a delayed visit may be longer than its service, for example.
  if current_setting('appointly.shifting', true) = 'on' then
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

/*
 * Blocks a break and moves the visits it delays, all or nothing. Each move is
 * { id, old_start, staff_id, start_at, end_at, ask }. The server works out the moves and shows them
 * to the person first; if anything changed since, this raises an error and nothing is saved.
 */
create or replace function public.apply_day_shift(p_staff_id uuid, p_break_start timestamptz, p_break_end timestamptz, p_reason text, p_moves jsonb)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  member record;
  item jsonb;
  block_id uuid;
begin
  select s.id, s.business_id into member from public.staff s where s.id = p_staff_id for update;
  if not found then
    raise exception 'Staff member not found';
  end if;

  perform set_config('appointly.shifting', 'on', true);
  -- The latest first, so that each visit moves into time that is already free.
  for item in select value from jsonb_array_elements(p_moves) order by (value->>'start_at')::timestamptz desc loop
    update public.appointments a
    set staff_id = (item->>'staff_id')::uuid,
        start_at = (item->>'start_at')::timestamptz,
        end_at = (item->>'end_at')::timestamptz,
        awaiting_reply = (item->>'ask')::boolean,
        moved_from = coalesce(a.moved_from, a.start_at),
        expected_at = null
    where a.id = (item->>'id')::uuid
      and a.business_id = member.business_id
      and a.staff_id = p_staff_id
      and a.start_at = (item->>'old_start')::timestamptz
      and a.status in ('pending', 'confirmed')
      and a.started_at is null;
    if not found then
      raise exception 'The day has changed';
    end if;
  end loop;
  perform set_config('appointly.shifting', 'off', true);

  insert into public.business_time_blocks (business_id, staff_id, start_at, end_at, reason)
  values (member.business_id, p_staff_id, p_break_start, p_break_end, p_reason)
  returning id into block_id;
  return block_id;
end;
$$;
revoke all on function public.apply_day_shift(uuid, timestamptz, timestamptz, text, jsonb) from public, anon, authenticated;
grant execute on function public.apply_day_shift(uuid, timestamptz, timestamptz, text, jsonb) to service_role;

-- What only the platform's admin knows about a client. Not in "businesses", because owners can read that.
create table if not exists public.client_accounts (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  paid_until date,
  note text check (char_length(note) <= 1000),
  updated_at timestamptz not null default now()
);
alter table public.client_accounts enable row level security;
revoke all on public.client_accounts from anon, authenticated;
grant all on public.client_accounts to service_role;

create index if not exists appointments_created_at_idx on public.appointments(created_at);

-- The numbers on the admin dashboard. Counted here because the API returns at most 1,000 rows at a time.
create or replace function public.admin_overview()
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  with months as (
    select date_trunc('month', now() at time zone 'Asia/Kolkata') - make_interval(months => n) as month from generate_series(0, 5) n
  )
  select jsonb_build_object(
    'months', (select jsonb_agg(jsonb_build_object(
        'month', to_char(m.month, 'YYYY-MM'),
        'clients', (select count(*) from public.businesses b where date_trunc('month', b.created_at at time zone 'Asia/Kolkata') = m.month),
        'enquiries', (select count(*) from public.enquiries e where date_trunc('month', e.created_at at time zone 'Asia/Kolkata') = m.month),
        'bookings', (select count(*) from public.appointments a where date_trunc('month', a.created_at at time zone 'Asia/Kolkata') = m.month)
      ) order by m.month) from months m),
    'bookings_30', (select count(*) from public.appointments where created_at > now() - interval '30 days'),
    'bookings_previous_30', (select count(*) from public.appointments where created_at > now() - interval '60 days' and created_at <= now() - interval '30 days'),
    'sources', (select coalesce(jsonb_object_agg(s.source, s.total), '{}') from (
        select coalesce(source, 'website') as source, count(*) as total from public.appointments where created_at > now() - interval '30 days' group by 1) s),
    'texts_today', (select count(*) from public.sms_log where sent_at > now() - interval '1 day'),
    'businesses', (select coalesce(jsonb_object_agg(b.business_id, b.numbers), '{}') from (
        select a.business_id, jsonb_build_object(
          'bookings_30', count(*) filter (where a.created_at > now() - interval '30 days'),
          'total', count(*),
          'last_booking', max(a.created_at)) as numbers
        from public.appointments a group by a.business_id) b)
  );
$$;
revoke all on function public.admin_overview() from public, anon, authenticated;
grant execute on function public.admin_overview() to service_role;
