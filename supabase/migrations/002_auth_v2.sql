-- v2: login con Google, datos por usuario, alineaciones permanentes, disponibilidad, tácticas y fotos de camisetas

-- ============ Jugadores: cada usuario los suyos ============
alter table public.players
  add column owner_id uuid references auth.users(id) on delete cascade default auth.uid();
create index players_owner_idx on public.players (owner_id);

drop policy "players read" on public.players;
drop policy "players insert" on public.players;
drop policy "players update" on public.players;
drop policy "players delete" on public.players;

create policy "players own read" on public.players for select to authenticated using (owner_id = (select auth.uid()));
create policy "players own insert" on public.players for insert to authenticated with check (owner_id = (select auth.uid()));
create policy "players own update" on public.players for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "players own delete" on public.players for delete to authenticated using (owner_id = (select auth.uid()));

-- ============ Alineaciones: permanentes y por usuario ============
drop trigger lineups_fix_expiry on public.lineups;
drop function public.lineups_fix_expiry();
select cron.unschedule('borrar-alineaciones-vencidas');

alter table public.lineups alter column expires_at drop not null, alter column expires_at drop default;
update public.lineups set expires_at = null;

alter table public.lineups
  add column owner_id uuid references auth.users(id) on delete cascade default auth.uid(),
  add column owner_name text check (owner_name is null or char_length(owner_name) <= 80),
  add column shared boolean not null default false,
  add column updated_at timestamptz not null default now();
create index lineups_owner_idx on public.lineups (owner_id, updated_at desc);

drop policy "lineups read" on public.lineups;
drop policy "lineups insert" on public.lineups;
drop policy "lineups update" on public.lineups;
drop policy "lineups delete" on public.lineups;

create policy "lineups own read" on public.lineups for select to authenticated using (owner_id = (select auth.uid()));
create policy "lineups own insert" on public.lineups for insert to authenticated with check (owner_id = (select auth.uid()));
create policy "lineups own update" on public.lineups for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "lineups own delete" on public.lineups for delete to authenticated using (owner_id = (select auth.uid()));

create function public.touch_updated_at() returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;
create trigger lineups_touch before update on public.lineups for each row execute function public.touch_updated_at();

-- ============ Disponibilidad (voy / duda / no) ============
create table public.availability (
  lineup_id uuid not null references public.lineups(id) on delete cascade,
  player_id text not null check (char_length(player_id) <= 64),
  status text not null check (status in ('si', 'duda', 'no')),
  updated_at timestamptz not null default now(),
  primary key (lineup_id, player_id)
);
alter table public.availability enable row level security;

create policy "availability owner all" on public.availability for all to authenticated
  using (exists (select 1 from public.lineups l where l.id = lineup_id and l.owner_id = (select auth.uid())))
  with check (exists (select 1 from public.lineups l where l.id = lineup_id and l.owner_id = (select auth.uid())));

-- ============ Tácticas propias ============
create table public.tactics (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  format int not null check (format between 5 and 11),
  formation text not null check (char_length(formation) <= 12),
  notes text not null default '' check (char_length(notes) <= 1200),
  shapes jsonb not null default '[]' check (pg_column_size(shapes) < 50000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index tactics_owner_idx on public.tactics (owner_id, updated_at desc);
alter table public.tactics enable row level security;
create trigger tactics_touch before update on public.tactics for each row execute function public.touch_updated_at();

create policy "tactics own read" on public.tactics for select to authenticated using (owner_id = (select auth.uid()));
create policy "tactics own insert" on public.tactics for insert to authenticated with check (owner_id = (select auth.uid()));
create policy "tactics own update" on public.tactics for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "tactics own delete" on public.tactics for delete to authenticated using (owner_id = (select auth.uid()));

-- ============ Link compartido (lectura pública solo por id) ============
create function public.get_shared_lineup(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', l.id,
    'title', l.title,
    'data', l.data,
    'owner_name', l.owner_name,
    'created_at', l.created_at,
    'updated_at', l.updated_at,
    'shared', l.shared,
    'is_owner', l.owner_id = auth.uid(),
    'availability', coalesce(
      (select jsonb_object_agg(a.player_id, a.status) from public.availability a where a.lineup_id = l.id),
      '{}'::jsonb)
  )
  from public.lineups l
  where l.id = p_id and (l.shared or l.owner_id = auth.uid());
$$;

-- Cualquiera con el link puede marcar su disponibilidad (solo para jugadores de esa alineación)
create function public.set_availability(p_lineup uuid, p_player text, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_status is not null and p_status not in ('si', 'duda', 'no') then
    raise exception 'Estado inválido';
  end if;
  if not exists (
    select 1 from public.lineups l
    where l.id = p_lineup and (l.shared or l.owner_id = auth.uid()) and (l.data -> 'snap') ? p_player
  ) then
    raise exception 'Alineación o jugador no válido';
  end if;
  if p_status is null then
    delete from public.availability where lineup_id = p_lineup and player_id = p_player;
  else
    insert into public.availability (lineup_id, player_id, status) values (p_lineup, p_player, p_status)
    on conflict (lineup_id, player_id) do update set status = excluded.status, updated_at = now();
  end if;
end $$;

-- Datos creados antes del login (sin dueño): el primero que los importe se los queda
create function public.legacy_count() returns int
language sql stable security definer set search_path = '' as $$
  select (select count(*) from public.players where owner_id is null)::int
       + (select count(*) from public.lineups where owner_id is null)::int;
$$;

create function public.claim_legacy() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  np int;
  nl int;
begin
  if uid is null then raise exception 'Inicia sesión primero'; end if;
  update public.players set owner_id = uid where owner_id is null;
  get diagnostics np = row_count;
  update public.lineups set owner_id = uid where owner_id is null;
  get diagnostics nl = row_count;
  return jsonb_build_object('players', np, 'lineups', nl);
end $$;

revoke execute on function public.get_shared_lineup(uuid) from public;
revoke execute on function public.set_availability(uuid, text, text) from public;
revoke execute on function public.legacy_count() from public;
revoke execute on function public.claim_legacy() from public;
grant execute on function public.get_shared_lineup(uuid) to anon, authenticated;
grant execute on function public.set_availability(uuid, text, text) to anon, authenticated;
grant execute on function public.legacy_count() to authenticated;
grant execute on function public.claim_legacy() to authenticated;

-- ============ Storage: fotos y camisetas en la carpeta de cada usuario ============
drop policy "fotos read" on storage.objects;
drop policy "fotos insert" on storage.objects;
drop policy "fotos update" on storage.objects;
drop policy "fotos delete" on storage.objects;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('camisetas', 'camisetas', true, 1048576, array['image/jpeg', 'image/png', 'image/webp']);

create policy "media own read" on storage.objects for select to authenticated
  using (bucket_id in ('fotos', 'camisetas') and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "media own insert" on storage.objects for insert to authenticated
  with check (bucket_id in ('fotos', 'camisetas') and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "media own update" on storage.objects for update to authenticated
  using (bucket_id in ('fotos', 'camisetas') and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id in ('fotos', 'camisetas') and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "media own delete" on storage.objects for delete to authenticated
  using (bucket_id in ('fotos', 'camisetas') and (storage.foldername(name))[1] = (select auth.uid())::text);
