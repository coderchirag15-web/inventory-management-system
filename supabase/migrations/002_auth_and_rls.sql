create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, role, store_id)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1), 'Staff User'),
    coalesce(new.raw_user_meta_data->>'role', 'STORE_STAFF'),
    new.raw_user_meta_data->>'store_id'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

alter table stores enable row level security;
alter table profiles enable row level security;
alter table variants enable row level security;
alter table inventory enable row level security;
alter table transfers enable row level security;
alter table transfer_items enable row level security;
alter table stock_movements enable row level security;
alter table notifications enable row level security;

create policy "Authenticated read stores" on stores
  for select to authenticated using (true);

create policy "Users read own profile" on profiles
  for select to authenticated using (auth.uid() = id);

create policy "Authenticated read variants" on variants
  for select to authenticated using (true);

create policy "Authenticated read inventory" on inventory
  for select to authenticated using (true);

create policy "Authenticated read transfers" on transfers
  for select to authenticated using (true);

create policy "Authenticated read transfer_items" on transfer_items
  for select to authenticated using (true);

create policy "Authenticated read stock_movements" on stock_movements
  for select to authenticated using (true);

create policy "Owner/Manager read notifications" on notifications
  for select to authenticated
  using (
    exists (
      select 1 from profiles p
      where p.id = auth.uid() and p.role in ('OWNER_ADMIN', 'STORE_MANAGER')
    )
  );