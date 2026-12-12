-- Importar datos antiguos solo con sesión iniciada
revoke execute on function public.claim_legacy() from anon;
revoke execute on function public.legacy_count() from anon;
revoke execute on function public.touch_updated_at() from anon, authenticated;
