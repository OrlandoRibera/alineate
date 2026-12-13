-- v3: cada amigo maneja su perfil ("Este soy yo") y avisos push de confirmaciones
-- Los secretos (claves VAPID y secreto del webhook) se guardan en Vault, fuera de este archivo.

-- ============ Perfil propio del jugador ============
alter table public.players add column user_id uuid references auth.users(id) on delete set null;
create index players_user_idx on public.players (user_id);

-- Vincularse a un jugador desde un link compartido
create function public.claim_player(p_lineup uuid, p_player uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  v_owner uuid;
begin
  if uid is null then raise exception 'Inicia sesión primero'; end if;
  select l.owner_id into v_owner from public.lineups l
  where l.id = p_lineup and (l.shared or l.owner_id = uid) and (l.data -> 'snap') ? p_player::text;
  if v_owner is null then raise exception 'Alineación o jugador no válido'; end if;
  if exists (select 1 from public.players where owner_id = v_owner and user_id = uid and id <> p_player) then
    raise exception 'Ya estás vinculado a otro jugador de este grupo';
  end if;
  update public.players set user_id = uid
  where id = p_player and owner_id = v_owner and (user_id is null or user_id = uid);
  if not found then raise exception 'Ese jugador ya está vinculado a otra cuenta'; end if;
  return jsonb_build_object('player', p_player);
end $$;

create function public.release_player(p_player uuid) returns void
language sql security definer set search_path = '' as $$
  update public.players set user_id = null where id = p_player and user_id = auth.uid();
$$;

create function public.my_profiles() returns table (
  id uuid, name text, nickname text, number int, "position" text, photo text, owner_name text
)
language sql stable security definer set search_path = '' as $$
  select p.id, p.name, p.nickname, p.number, p.position, p.photo,
         coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name', split_part(u.email, '@', 1))
  from public.players p
  join auth.users u on u.id = p.owner_id
  where p.user_id = auth.uid()
  order by p.created_at;
$$;

-- El jugador edita su apodo, número y foto (el nombre y la posición los decide el organizador)
create function public.update_my_profile(p_player uuid, p_nickname text, p_number int, p_photo text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_photo is not null and p_photo not like 'https://ftbwclndjeigdzxbihbz.supabase.co/storage/v1/object/public/fotos/%' then
    raise exception 'Foto no válida';
  end if;
  update public.players
  set nickname = nullif(trim(p_nickname), ''), number = p_number, photo = p_photo
  where id = p_player and user_id = auth.uid();
  if not found then raise exception 'Ese perfil no es tuyo'; end if;
end $$;

-- Link compartido: datos al día de cada jugador, quién está vinculado y quién soy yo
create or replace function public.get_shared_lineup(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with l as (
    select * from public.lineups where id = p_id and (shared or owner_id = auth.uid())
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
    'is_owner', l.owner_id = auth.uid(),
    'availability', coalesce(
      (select jsonb_object_agg(a.player_id, a.status) from public.availability a where a.lineup_id = l.id), '{}'::jsonb),
    'claimed', coalesce((select jsonb_object_agg(pid, true) from live where user_id is not null), '{}'::jsonb),
    'me', (select pid from live where user_id = auth.uid() limit 1)
  )
  from l;
$$;

-- ============ Avisos push ============
create table public.push_subscriptions (
  endpoint text primary key check (char_length(endpoint) <= 1000),
  user_id uuid not null references auth.users(id) on delete cascade,
  p256dh text not null check (char_length(p256dh) <= 200),
  auth text not null check (char_length(auth) <= 100),
  created_at timestamptz not null default now()
);
create index push_user_idx on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
create policy "push own read" on public.push_subscriptions for select to authenticated using (user_id = (select auth.uid()));
create policy "push own delete" on public.push_subscriptions for delete to authenticated using (user_id = (select auth.uid()));

create function public.save_push(p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Inicia sesión primero'; end if;
  if p_endpoint not like 'https://%' then raise exception 'Suscripción no válida'; end if;
  insert into public.push_subscriptions (endpoint, user_id, p256dh, auth)
  values (p_endpoint, auth.uid(), p_p256dh, p_auth)
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth;
end $$;

-- Configuración para la Edge Function (solo service_role)
create function public.get_push_config() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'pub', (select decrypted_secret from vault.decrypted_secrets where name = 'vapid_public'),
    'priv', (select decrypted_secret from vault.decrypted_secrets where name = 'vapid_private'),
    'hook', (select decrypted_secret from vault.decrypted_secrets where name = 'notify_hook_secret')
  );
$$;

-- Al cambiar una respuesta, avisa al organizador (vía pg_net -> Edge Function "notify")
create extension if not exists pg_net with schema extensions;

create function public.notify_availability() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.status is not distinct from old.status then
    return new;
  end if;
  perform net.http_post(
    url := 'https://ftbwclndjeigdzxbihbz.supabase.co/functions/v1/notify',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-hook-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'notify_hook_secret')
    ),
    body := jsonb_build_object(
      'lineup_id', new.lineup_id,
      'player_id', new.player_id,
      'status', new.status,
      'actor', auth.uid()
    )
  );
  return new;
end $$;

create trigger availability_notify after insert or update on public.availability
for each row execute function public.notify_availability();

-- Permisos de las funciones nuevas
revoke execute on function public.claim_player(uuid, uuid) from public, anon;
revoke execute on function public.release_player(uuid) from public, anon;
revoke execute on function public.my_profiles() from public, anon;
revoke execute on function public.update_my_profile(uuid, text, int, text) from public, anon;
revoke execute on function public.save_push(text, text, text) from public, anon;
revoke execute on function public.get_push_config() from public, anon, authenticated;
revoke execute on function public.notify_availability() from public, anon, authenticated;
grant execute on function public.claim_player(uuid, uuid) to authenticated;
grant execute on function public.release_player(uuid) to authenticated;
grant execute on function public.my_profiles() to authenticated;
grant execute on function public.update_my_profile(uuid, text, int, text) to authenticated;
grant execute on function public.save_push(text, text, text) to authenticated;
grant execute on function public.get_push_config() to service_role;
