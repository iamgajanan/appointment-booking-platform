-- What each business pays for. Only an admin can change it: owners may update just the profile columns
-- granted in the platform_admins migration.
alter table public.businesses
  add column if not exists plan text not null default 'basic';
-- Businesses that already use WhatsApp also have the assistant, so nothing changes for them.
update public.businesses set plan = 'ai' where whatsapp_enabled;
alter table public.businesses
  add constraint businesses_plan_check check (plan in ('basic', 'messages', 'ai')),
  add constraint businesses_plan_matches_whatsapp check (whatsapp_enabled = (plan <> 'basic'));

-- How the owner wants messages sent, within the plan. SMS is off until asked for: every business shares one SIM.
alter table public.business_notification_settings
  add column if not exists send_email boolean not null default true,
  add column if not exists send_sms boolean not null default false,
  add column if not exists send_whatsapp boolean not null default true,
  add column if not exists ai_receptionist boolean not null default true;

-- Counts texts for the daily limit, without the number or the message. Only the server uses it.
create table if not exists public.sms_log (
  id bigint generated always as identity primary key,
  business_id uuid not null references public.businesses(id) on delete cascade,
  sent_at timestamptz not null default now()
);
create index if not exists sms_log_sent_at_idx on public.sms_log(sent_at);
create index if not exists sms_log_business_id_idx on public.sms_log(business_id);
alter table public.sms_log enable row level security;
revoke all on public.sms_log from anon, authenticated;
grant all on public.sms_log to service_role;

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
            (a.customer_email is not null and coalesce(n.send_email, true))
            -- WhatsApp gets only one reminder: the one an hour before, when that is on.
            or (b.whatsapp_enabled and coalesce(n.send_whatsapp, true) and a.customer_phone is not null and not coalesce(n.hour_reminder, true))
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
          and ((b.whatsapp_enabled and coalesce(n.send_whatsapp, true)) or coalesce(n.send_sms, false))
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
