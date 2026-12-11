-- Esquema aplicado al proyecto Supabase "alineate" (ftbwclndjeigdzxbihbz, región sa-east-1)
-- players: permanentes · lineups: vencen 7 días después de creadas (pg_cron borra a diario)

create extension if not exists pg_cron;

create table public.players (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 40),
  nickname text check (nickname is null or char_length(nickname) <= 20),
  number int not null check (number between 0 and 99),
  position text not null default 'MED' check (position in ('POR','DEF','MED','DEL')),
  photo text check (photo is null or char_length(photo) <= 500),
  created_at timestamptz not null default now()
);

create table public.lineups (
  id uuid primary key default gen_random_uuid(),
  title text not null default '' check (char_length(title) <= 80),
  data jsonb not null check (pg_column_size(data) < 200000),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days'
);
create index lineups_expires_at_idx on public.lineups (expires_at);

-- La expiración no se puede manipular desde el cliente: siempre 7 días desde la creación
create function public.lineups_fix_expiry() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
  else
    new.created_at := old.created_at;
  end if;
  new.expires_at := new.created_at + interval '7 days';
  return new;
end $$;
create trigger lineups_fix_expiry before insert or update on public.lineups
for each row execute function public.lineups_fix_expiry();

alter table public.players enable row level security;
alter table public.lineups enable row level security;

-- App de amigos sin login: cualquiera con el link puede usarla
create policy "players read"   on public.players for select to anon, authenticated using (true);
create policy "players insert" on public.players for insert to anon, authenticated with check (true);
create policy "players update" on public.players for update to anon, authenticated using (true) with check (true);
create policy "players delete" on public.players for delete to anon, authenticated using (true);

create policy "lineups read"   on public.lineups for select to anon, authenticated using (expires_at > now());
create policy "lineups insert" on public.lineups for insert to anon, authenticated with check (true);
create policy "lineups update" on public.lineups for update to anon, authenticated using (expires_at > now()) with check (true);
create policy "lineups delete" on public.lineups for delete to anon, authenticated using (true);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos', 'fotos', true, 1048576, array['image/jpeg','image/png','image/webp']);

create policy "fotos read"   on storage.objects for select to anon, authenticated using (bucket_id = 'fotos');
create policy "fotos insert" on storage.objects for insert to anon, authenticated with check (bucket_id = 'fotos');
create policy "fotos update" on storage.objects for update to anon, authenticated using (bucket_id = 'fotos') with check (bucket_id = 'fotos');
create policy "fotos delete" on storage.objects for delete to anon, authenticated using (bucket_id = 'fotos');

select cron.schedule('borrar-alineaciones-vencidas', '0 4 * * *',
  $$delete from public.lineups where expires_at < now()$$);
