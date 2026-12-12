-- Fichas movibles en la pizarra: posiciones propias, rivales y pelota
alter table public.tactics
  add column positions jsonb check (positions is null or pg_column_size(positions) < 8000),
  add column extras jsonb not null default '[]' check (pg_column_size(extras) < 8000);
