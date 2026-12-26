-- Sends reminders on time: every five minutes the database checks whether one is due,
-- and only then calls the app's reminder endpoint.

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron with schema pg_catalog;
  end if;
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net with schema extensions;
  end if;
end;
$$;

-- A random secret that only this database knows. All it allows is starting a reminder run.
do $$
begin
  if not exists (select 1 from vault.decrypted_secrets where name = 'appointment_reminder_secret') then
    perform vault.create_secret(
      replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
      'appointment_reminder_secret',
      'Lets the scheduled job call the appointment reminder endpoint'
    );
  end if;
end;
$$;

-- Lets the app check the secret without ever reading it.
create or replace function public.is_valid_reminder_secret(candidate text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from vault.decrypted_secrets s
    where s.name = 'appointment_reminder_secret'
      and s.decrypted_secret = candidate
  );
$$;

revoke execute on function public.is_valid_reminder_secret(text) from public, anon, authenticated;
grant execute on function public.is_valid_reminder_secret(text) to service_role;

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
    left join public.business_notification_settings n on n.business_id = a.business_id
    where a.status in ('pending', 'confirmed')
      and a.customer_email is not null
      and a.start_at > now()
      and a.start_at <= now() + interval '72 hours'
      and coalesce(n.email_reminders, true)
      and a.start_at - make_interval(hours => coalesce(n.reminder_hours, 24)) <= now()
      and a.created_at <= a.start_at - make_interval(hours => coalesce(n.reminder_hours, 24))
      and not exists (
        select 1
        from public.notification_logs l
        where l.appointment_id = a.id
          and l.notification_type like '%\_hour\_reminder'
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

select cron.schedule('appointment-reminders', '*/5 * * * *', 'select public.call_due_appointment_reminders()');
