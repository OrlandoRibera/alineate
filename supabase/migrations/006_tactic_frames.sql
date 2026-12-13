-- Jugadas animadas: pasos adicionales de la táctica (posiciones, rivales/pelota y flechas por paso)
alter table public.tactics
  add column frames jsonb not null default '[]' check (pg_column_size(frames) < 120000);
