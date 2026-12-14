-- Equipos (plantel + alineaciones con nombre + tácticas) separados de los partidos.
-- La tabla lineups pasa a ser "partidos": cada uno guarda su copia de la alineación.

create table public.squads (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  kit jsonb not null default '{}'::jsonb,
  logo text check (logo is null or char_length(logo) <= 600),
  player_ids uuid[] not null default '{}',
  -- [{ id, name, updated_at, data: Lineup }]
  lineups jsonb not null default '[]'::jsonb check (jsonb_typeof(lineups) = 'array' and pg_column_size(lineups) < 400000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index squads_owner_idx on public.squads (owner_id);
alter table public.squads enable row level security;
create trigger squads_touch before update on public.squads for each row execute function public.touch_updated_at();

create policy "squads own read" on public.squads for select to authenticated using (owner_id = (select auth.uid()));
create policy "squads own insert" on public.squads for insert to authenticated with check (owner_id = (select auth.uid()));
create policy "squads own update" on public.squads for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "squads own delete" on public.squads for delete to authenticated using (owner_id = (select auth.uid()));

alter table public.tactics add column squad_id uuid references public.squads(id) on delete set null;
create index tactics_squad_idx on public.tactics (squad_id);
alter table public.lineups add column squad_id uuid references public.squads(id) on delete set null;
create index lineups_squad_idx on public.lineups (squad_id);

-- ---------- migración de datos existentes ----------
do $$
declare
  g record;
  sid uuid;
begin
  -- un equipo por dueño y nombre de equipo; cada alineación guardada pasa a ser una alineación con nombre
  for g in
    select l.owner_id, lower(trim(coalesce(nullif(l.data -> 'teams' -> 0 ->> 'name', ''), 'Mi equipo'))) as k
    from public.lineups l where l.owner_id is not null
    group by 1, 2
  loop
    insert into public.squads (owner_id, name, kit, logo, player_ids, lineups)
    select g.owner_id,
      (array_agg(coalesce(nullif(l.data -> 'teams' -> 0 ->> 'name', ''), 'Mi equipo') order by l.updated_at desc))[1],
      (array_agg(coalesce(l.data -> 'teams' -> 0 -> 'kit', '{}'::jsonb) order by l.updated_at desc))[1],
      (array_agg(l.data -> 'look' ->> 'logo' order by l.updated_at desc) filter (where l.data -> 'look' ->> 'logo' is not null))[1],
      coalesce((select array_agg(p.id order by p.number) from public.players p where p.owner_id = g.owner_id), '{}'),
      jsonb_agg(jsonb_build_object(
        'id', l.id::text,
        'name', coalesce(nullif(trim(l.title), ''), 'Alineación'),
        'updated_at', l.updated_at,
        'data', (l.data - 'date' - 'place' - 'look' - 'title' - 'id' - 'source')
      ) order by l.created_at)
    from public.lineups l
    where l.owner_id = g.owner_id
      and lower(trim(coalesce(nullif(l.data -> 'teams' -> 0 ->> 'name', ''), 'Mi equipo'))) = g.k
    returning id into sid;

    update public.lineups l
    set squad_id = sid,
        data = l.data || jsonb_build_object('source', jsonb_build_object(
          'lineupId', l.id::text, 'name', coalesce(nullif(trim(l.title), ''), 'Alineación'), 'at', l.updated_at))
    where l.owner_id = g.owner_id
      and lower(trim(coalesce(nullif(l.data -> 'teams' -> 0 ->> 'name', ''), 'Mi equipo'))) = g.k;
  end loop;

  -- quien tiene jugadores pero ningún equipo recibe "Mi equipo" con todo su plantel
  insert into public.squads (owner_id, name, player_ids)
  select p.owner_id, 'Mi equipo', array_agg(p.id order by p.number)
  from public.players p
  where p.owner_id is not null and not exists (select 1 from public.squads s where s.owner_id = p.owner_id)
  group by p.owner_id;

  -- las tácticas propias quedan en el primer equipo del dueño
  update public.tactics t
  set squad_id = (select s.id from public.squads s where s.owner_id = t.owner_id order by s.created_at limit 1)
  where t.squad_id is null and t.owner_id is not null;
end $$;

-- un partido o táctica solo puede apuntar a un equipo del mismo dueño
create function public.check_squad_owner() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.squad_id is not null and not exists (
    select 1 from public.squads s where s.id = new.squad_id and s.owner_id = new.owner_id
  ) then
    raise exception 'Equipo no válido';
  end if;
  return new;
end $$;
create trigger lineups_squad_owner before insert or update of squad_id on public.lineups
  for each row execute function public.check_squad_owner();
create trigger tactics_squad_owner before insert or update of squad_id on public.tactics
  for each row execute function public.check_squad_owner();
