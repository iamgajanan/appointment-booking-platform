-- Appointly's own team. Rows are added by hand; no sign-in can read or change this table.
create table if not exists public.platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.platform_admins enable row level security;
revoke all on public.platform_admins from anon, authenticated;
grant all on public.platform_admins to service_role;

-- Only the platform adds, pauses or removes businesses. Owners may still edit their own profile fields.
-- Without this, an owner could call the database directly to resume a paused business or add new ones.
drop policy if exists "Users can create their own businesses" on public.businesses;
drop policy if exists "Users can delete their own businesses" on public.businesses;
revoke insert, update, delete, truncate on public.businesses from anon, authenticated;
grant update (name, category, timezone, phone, whatsapp_number, address, description) on public.businesses to authenticated;
