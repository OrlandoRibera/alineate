-- Miembros del equipo: invitación por link/código, roles capitán/jugador y permisos de lectura para miembros.

alter table public.squads add column invite_code text unique
  default substr(replace(gen_random_uuid()::text, '-', ''), 1, 10);

create table public.squad_members (
  squad_id uuid not null references public.squads(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'player' check (role in ('captain', 'player')),
  player_id uuid references public.players(id) on delete set null,
  joined_at timestamptz not null default now(),
  primary key (squad_id, user_id)
);
create index squad_members_user_idx on public.squad_members (user_id);
alter table public.squad_members enable row level security;

-- ---------- ayudas (security definer para no entrar en recursión de RLS) ----------
create function public.my_member_squad_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select squad_id from public.squad_members where user_id = auth.uid();
$$;

-- 'owner' | 'captain' | 'player' | null
create function public.squad_role(p_squad uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when exists (select 1 from public.squads where id = p_squad and owner_id = auth.uid()) then 'owner'
    else (select role from public.squad_members where squad_id = p_squad and user_id = auth.uid())
  end;
$$;

-- ---------- lectura para miembros ----------
create policy "members read members" on public.squad_members for select to authenticated
  using (user_id = (select auth.uid()) or public.squad_role(squad_id) is not null);

create policy "squads member read" on public.squads for select to authenticated
  using (id in (select public.my_member_squad_ids()));

create policy "lineups member read" on public.lineups for select to authenticated
  using (squad_id in (select public.my_member_squad_ids()));

create policy "availability member read" on public.availability for select to authenticated
  using (exists (
    select 1 from public.lineups l
    where l.id = lineup_id and l.squad_id in (select public.my_member_squad_ids())
  ));

create policy "players member read" on public.players for select to authenticated
  using (exists (
    select 1 from public.squads s
    where s.id in (select public.my_member_squad_ids()) and players.id = any (s.player_ids)
  ));

create policy "tactics member read" on public.tactics for select to authenticated
  using (squad_id in (select public.my_member_squad_ids()));

-- ---------- capitanes: crean y editan partidos del equipo (a nombre del dueño) ----------
create policy "lineups captain insert" on public.lineups for insert to authenticated
  with check (
    squad_id is not null and public.squad_role(squad_id) = 'captain'
    and owner_id = (select s.owner_id from public.squads s where s.id = squad_id)
  );
create policy "lineups captain update" on public.lineups for update to authenticated
  using (squad_id is not null and public.squad_role(squad_id) = 'captain')
  with check (
    squad_id is not null and public.squad_role(squad_id) = 'captain'
    and owner_id = (select s.owner_id from public.squads s where s.id = squad_id)
  );

-- Capitán o dueño guardan las alineaciones con nombre del equipo
create function public.save_squad_lineups(p_squad uuid, p_lineups jsonb) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  t timestamptz;
begin
  if public.squad_role(p_squad) not in ('owner', 'captain') then
    raise exception 'Solo el dueño o un capitán pueden editar las alineaciones';
  end if;
  if jsonb_typeof(p_lineups) <> 'array' then raise exception 'Formato inválido'; end if;
  update public.squads set lineups = p_lineups where id = p_squad returning updated_at into t;
  return t;
end $$;

-- ---------- invitación ----------
-- Vista previa del equipo para quien abre el link (sin sesión también)
create function public.squad_preview(p_code text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', s.id,
    'name', s.name,
    'kit', s.kit,
    'logo', s.logo,
    'owner_name', coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name', 'el organizador'),
    'members', (select count(*) from public.squad_members m where m.squad_id = s.id),
    'role', public.squad_role(s.id),
    'players', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'name', p.name, 'nickname', p.nickname, 'number', p.number, 'photo', p.photo,
        'taken', p.user_id is not null and p.user_id is distinct from auth.uid(),
        'me', p.user_id = auth.uid()
      ) order by p.number)
      from public.players p where p.id = any (s.player_ids)
    ), '[]'::jsonb)
  )
  from public.squads s join auth.users u on u.id = s.owner_id
  where s.invite_code = p_code;
$$;

-- Unirse (opcionalmente diciendo cuál jugador del plantel soy)
create function public.join_squad(p_code text, p_player uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  s public.squads%rowtype;
begin
  if uid is null then raise exception 'Inicia sesión primero'; end if;
  select * into s from public.squads where invite_code = p_code;
  if s.id is null then raise exception 'La invitación no es válida o ya cambió'; end if;

  if p_player is not null then
    if not (p_player = any (s.player_ids)) then raise exception 'Ese jugador no es de este equipo'; end if;
    if exists (select 1 from public.players where id = p_player and user_id is not null and user_id <> uid) then
      raise exception 'Ese jugador ya está vinculado a otra cuenta';
    end if;
    -- un solo jugador por cuenta en el plantel de este organizador
    update public.players set user_id = null where owner_id = s.owner_id and user_id = uid and id <> p_player;
    update public.players set user_id = uid where id = p_player;
  end if;

  if s.owner_id <> uid then
    insert into public.squad_members (squad_id, user_id, player_id) values (s.id, uid, p_player)
    on conflict (squad_id, user_id) do update set player_id = coalesce(excluded.player_id, public.squad_members.player_id);
  end if;
  return s.id;
end $$;

create function public.leave_squad(p_squad uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.players set user_id = null
  where user_id = auth.uid() and id in (select player_id from public.squad_members where squad_id = p_squad and user_id = auth.uid());
  delete from public.squad_members where squad_id = p_squad and user_id = auth.uid();
end $$;

-- Dueño: lista de miembros, roles, quitar y nuevo link
create function public.squad_members_list(p_squad uuid) returns table (
  user_id uuid, name text, avatar text, role text, player_id uuid, joined_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select u.id,
         coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name', split_part(u.email, '@', 1)),
         u.raw_user_meta_data ->> 'avatar_url',
         'owner', (select p.id from public.players p where p.owner_id = s.owner_id and p.user_id = s.owner_id limit 1),
         s.created_at
  from public.squads s join auth.users u on u.id = s.owner_id
  where s.id = p_squad and public.squad_role(p_squad) is not null
  union all
  select u.id,
         coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name', split_part(u.email, '@', 1)),
         u.raw_user_meta_data ->> 'avatar_url',
         m.role, m.player_id, m.joined_at
  from public.squad_members m join auth.users u on u.id = m.user_id
  where m.squad_id = p_squad and public.squad_role(p_squad) is not null;
$$;

create function public.set_member_role(p_squad uuid, p_user uuid, p_role text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if public.squad_role(p_squad) <> 'owner' then raise exception 'Solo el dueño puede cambiar roles'; end if;
  if p_role not in ('captain', 'player') then raise exception 'Rol inválido'; end if;
  update public.squad_members set role = p_role where squad_id = p_squad and user_id = p_user;
end $$;

create function public.remove_member(p_squad uuid, p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if public.squad_role(p_squad) <> 'owner' then raise exception 'Solo el dueño puede quitar miembros'; end if;
  update public.players set user_id = null
  where user_id = p_user and id in (select player_id from public.squad_members where squad_id = p_squad and user_id = p_user);
  delete from public.squad_members where squad_id = p_squad and user_id = p_user;
end $$;

create function public.reset_invite(p_squad uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  c text := substr(replace(gen_random_uuid()::text, '-', ''), 1, 10);
begin
  if public.squad_role(p_squad) <> 'owner' then raise exception 'Solo el dueño puede cambiar el link'; end if;
  update public.squads set invite_code = c where id = p_squad;
  return c;
end $$;

-- Mis membresías (rol y nombre del dueño de cada equipo donde soy miembro)
create function public.my_memberships() returns table (squad_id uuid, role text, player_id uuid, owner_name text)
language sql stable security definer set search_path = '' as $$
  select m.squad_id, m.role, m.player_id,
         coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name', 'el organizador')
  from public.squad_members m
  join public.squads s on s.id = m.squad_id
  join auth.users u on u.id = s.owner_id
  where m.user_id = auth.uid();
$$;

-- ---------- link de partido y asistencia: también para miembros ----------
create or replace function public.get_shared_lineup(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with l as (
    select * from public.lineups
    where id = p_id and (shared or owner_id = auth.uid() or squad_id in (select public.my_member_squad_ids()))
  ),
  live as (
    select p.id::text as pid, p.name, p.nickname, p.number, p.photo, p.user_id
    from public.players p, l
    where p.owner_id = l.owner_id and (l.data -> 'snap') ? p.id::text
  )
  select jsonb_build_object(
    'id', l.id,
    'title', l.title,
    'data', jsonb_set(
      l.data, '{snap}',
      coalesce(l.data -> 'snap', '{}'::jsonb) || coalesce(
        (select jsonb_object_agg(pid, jsonb_build_object('name', name, 'nickname', nickname, 'number', number, 'photo', photo)) from live),
        '{}'::jsonb)),
    'owner_name', l.owner_name,
    'created_at', l.created_at,
    'updated_at', l.updated_at,
    'shared', l.shared,
    'squad_id', l.squad_id,
    'is_owner', l.owner_id = auth.uid(),
    'role', case when l.squad_id is null then null else public.squad_role(l.squad_id) end,
    'availability', coalesce(
      (select jsonb_object_agg(a.player_id, a.status) from public.availability a where a.lineup_id = l.id), '{}'::jsonb),
    'claimed', coalesce((select jsonb_object_agg(pid, true) from live where user_id is not null), '{}'::jsonb),
    'me', (select pid from live where user_id = auth.uid() limit 1)
  )
  from l;
$$;

create or replace function public.set_availability(p_lineup uuid, p_player text, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_status is not null and p_status not in ('si', 'duda', 'no') then
    raise exception 'Estado inválido';
  end if;
  if not exists (
    select 1 from public.lineups l
    where l.id = p_lineup
      and (l.shared or l.owner_id = auth.uid() or l.squad_id in (select public.my_member_squad_ids()))
      and (l.data -> 'snap') ? p_player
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

create or replace function public.claim_player(p_lineup uuid, p_player uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  v_owner uuid;
begin
  if uid is null then raise exception 'Inicia sesión primero'; end if;
  select l.owner_id into v_owner from public.lineups l
  where l.id = p_lineup
    and (l.shared or l.owner_id = uid or l.squad_id in (select public.my_member_squad_ids()))
    and (l.data -> 'snap') ? p_player::text;
  if v_owner is null then raise exception 'Alineación o jugador no válido'; end if;
  if exists (select 1 from public.players where owner_id = v_owner and user_id = uid and id <> p_player) then
    raise exception 'Ya estás vinculado a otro jugador de este grupo';
  end if;
  update public.players set user_id = uid
  where id = p_player and owner_id = v_owner and (user_id is null or user_id = uid);
  if not found then raise exception 'Ese jugador ya está vinculado a otra cuenta'; end if;
  -- si es miembro del equipo del partido, recordar cuál jugador es
  update public.squad_members m set player_id = p_player
  from public.lineups l where l.id = p_lineup and m.squad_id = l.squad_id and m.user_id = uid;
  return jsonb_build_object('player', p_player);
end $$;

-- ---------- aviso de partido nuevo a los miembros ----------
create function public.notify_new_match() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.squad_id is null then return new; end if;
  perform net.http_post(
    url := 'https://ftbwclndjeigdzxbihbz.supabase.co/functions/v1/notify',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-hook-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'notify_hook_secret')
    ),
    body := jsonb_build_object('type', 'match', 'lineup_id', new.id, 'actor', auth.uid())
  );
  return new;
end $$;
create trigger lineups_new_match after insert on public.lineups
  for each row execute function public.notify_new_match();

-- ---------- permisos ----------
revoke execute on function public.my_member_squad_ids() from public, anon;
revoke execute on function public.squad_role(uuid) from public, anon;
revoke execute on function public.save_squad_lineups(uuid, jsonb) from public, anon;
revoke execute on function public.join_squad(text, uuid) from public, anon;
revoke execute on function public.leave_squad(uuid) from public, anon;
revoke execute on function public.squad_members_list(uuid) from public, anon;
revoke execute on function public.set_member_role(uuid, uuid, text) from public, anon;
revoke execute on function public.remove_member(uuid, uuid) from public, anon;
revoke execute on function public.reset_invite(uuid) from public, anon;
revoke execute on function public.my_memberships() from public, anon;
revoke execute on function public.notify_new_match() from public, anon, authenticated;
revoke execute on function public.squad_preview(text) from public;
grant execute on function public.my_member_squad_ids() to authenticated;
grant execute on function public.squad_role(uuid) to authenticated;
grant execute on function public.save_squad_lineups(uuid, jsonb) to authenticated;
grant execute on function public.join_squad(text, uuid) to authenticated;
grant execute on function public.leave_squad(uuid) to authenticated;
grant execute on function public.squad_members_list(uuid) to authenticated;
grant execute on function public.set_member_role(uuid, uuid, text) to authenticated;
grant execute on function public.remove_member(uuid, uuid) to authenticated;
grant execute on function public.reset_invite(uuid) to authenticated;
grant execute on function public.my_memberships() to authenticated;
grant execute on function public.squad_preview(text) to anon, authenticated;
