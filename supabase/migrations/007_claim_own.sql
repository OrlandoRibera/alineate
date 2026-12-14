-- El organizador se vincula a un jugador de su propia lista ("Este soy yo")
-- Mueve el vínculo si ya estaba vinculado a otro jugador de su lista.
create function public.claim_own_player(p_player uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Inicia sesión primero'; end if;
  if not exists (select 1 from public.players where id = p_player and owner_id = uid) then
    raise exception 'Ese jugador no es de tu lista';
  end if;
  if exists (select 1 from public.players where id = p_player and user_id is not null and user_id <> uid) then
    raise exception 'Ese jugador ya está vinculado a otra cuenta';
  end if;
  update public.players set user_id = null where owner_id = uid and user_id = uid and id <> p_player;
  update public.players set user_id = uid where id = p_player and owner_id = uid;
end $$;

revoke execute on function public.claim_own_player(uuid) from public, anon;
grant execute on function public.claim_own_player(uuid) to authenticated;
