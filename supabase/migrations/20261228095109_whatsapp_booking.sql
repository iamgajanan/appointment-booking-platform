-- What the customer needs, in their own words, and where the booking came from (empty for older bookings).
alter table public.appointments
  add column if not exists reason text,
  add column if not exists source text;
alter table public.appointments
  add constraint appointments_reason_length check (char_length(reason) <= 200),
  add constraint appointments_source_check check (source in ('website', 'dashboard', 'whatsapp'));

-- Each business has its own WhatsApp connection, named in Evolution. Only the platform can change these:
-- owners may update just the profile columns granted in the platform_admins migration.
alter table public.businesses
  add column if not exists whatsapp_enabled boolean not null default false,
  add column if not exists whatsapp_instance text;
alter table public.businesses
  add constraint businesses_whatsapp_instance_key unique (whatsapp_instance),
  add constraint businesses_whatsapp_needs_instance check (not whatsapp_enabled or whatsapp_instance is not null);

-- Keys for our own automations. Only a hash is kept, so a key can be replaced but never read back.
create table if not exists public.platform_secrets (
  name text primary key,
  secret_hash text not null,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
alter table public.platform_secrets enable row level security;
revoke all on public.platform_secrets from anon, authenticated;
grant all on public.platform_secrets to service_role;
