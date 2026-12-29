-- Businesses that asked for Appointly on the website. They have no login or booking page until an admin
-- activates them. Only the server reads or writes this.
create table if not exists public.enquiries (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  business_name text not null check (char_length(business_name) between 1 and 120),
  email text not null check (char_length(email) between 3 and 254),
  phone text not null check (char_length(phone) between 1 and 32),
  city text not null check (char_length(city) between 1 and 60),
  business_type text not null check (char_length(business_type) between 1 and 60),
  plan text check (plan in ('basic', 'messages', 'ai')),
  status text not null default 'waiting' check (status in ('waiting', 'contacted', 'activated', 'declined')),
  business_id uuid references public.businesses(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists enquiries_status_created_at_idx on public.enquiries(status, created_at desc);
create index if not exists enquiries_business_id_idx on public.enquiries(business_id);
alter table public.enquiries enable row level security;
revoke all on public.enquiries from anon, authenticated;
grant all on public.enquiries to service_role;
