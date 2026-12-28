-- A second reminder, one hour before, on WhatsApp and by SMS. On unless the business turns it off.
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
          and (a.customer_email is not null or (b.whatsapp_enabled and a.customer_phone is not null))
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
