-- Who has written to each business on WhatsApp. We message nobody else, and nobody who said STOP.
-- Only the server reads or writes this.
create table if not exists public.whatsapp_contacts (
  business_id uuid not null references public.businesses(id) on delete cascade,
  phone text not null check (phone ~ '^[0-9]{8,15}$'),
  first_message_at timestamptz not null default now(),
  last_message_at timestamptz not null default now(),
  opted_out_at timestamptz,
  primary key (business_id, phone)
);
alter table public.whatsapp_contacts enable row level security;
revoke all on public.whatsapp_contacts from anon, authenticated;
grant all on public.whatsapp_contacts to service_role;

-- Customers who booked on WhatsApp have already written.
insert into public.whatsapp_contacts (business_id, phone, first_message_at, last_message_at)
select business_id, regexp_replace(customer_phone, '[^0-9]', '', 'g'), min(created_at), max(created_at)
from public.appointments
where source = 'whatsapp' and regexp_replace(customer_phone, '[^0-9]', '', 'g') ~ '^[0-9]{8,15}$'
group by 1, 2
on conflict do nothing;

-- A reminder one hour before, on WhatsApp and by SMS. On unless the business turns it off.
alter table public.business_notification_settings
  add column if not exists hour_reminder boolean not null default true;

create or replace function public.call_due_appointment_reminders()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Keep these conditions in step with app/api/cron/appointment-reminders/route.ts, which decides what is sent.
  if exists (
    select 1
    from public.appointments a
    join public.businesses b on b.id = a.business_id
    left join public.business_notification_settings n on n.business_id = a.business_id
    where a.status in ('pending', 'confirmed')
      and a.start_at > now()
      and a.start_at <= now() + interval '72 hours'
      and (
        (
          coalesce(n.email_reminders, true)
          and (
            a.customer_email is not null
            -- WhatsApp gets only one reminder: the one an hour before, when that is on.
            or (b.whatsapp_enabled and a.customer_phone is not null and not coalesce(n.hour_reminder, true))
          )
          and a.start_at - make_interval(hours => coalesce(n.reminder_hours, 24)) <= now()
          and a.created_at <= a.start_at - make_interval(hours => coalesce(n.reminder_hours, 24))
          and not exists (
            select 1
            from public.notification_logs l
            where l.appointment_id = a.id
              and l.notification_type like '%\_hour\_reminder'
          )
        )
        or (
          coalesce(n.hour_reminder, true)
          and a.customer_phone is not null
          and a.start_at <= now() + interval '1 hour'
          and a.created_at <= a.start_at - interval '1 hour'
          and not exists (
            select 1
            from public.notification_logs l
            where l.appointment_id = a.id
              and l.notification_type = 'hour_before_reminder'
          )
        )
      )
  ) then
    perform net.http_get(
      url := 'https://appointment-booking-platform-pied.vercel.app/api/cron/appointment-reminders',
      headers := jsonb_build_object(
        'Authorization',
        'Bearer ' || (select s.decrypted_secret from vault.decrypted_secrets s where s.name = 'appointment_reminder_secret')
      ),
      timeout_milliseconds := 60000
    );
  end if;
end;
$$;

revoke execute on function public.call_due_appointment_reminders() from public, anon, authenticated, service_role;
