-- Le projet cloud contient public.rls_auto_enable(), créée par Supabase pour l'option
-- « Enable RLS on new tables automatically » (event trigger `ensure_rls`). Créée avant la
-- migration baseline, elle a gardé le droit EXECUTE par défaut pour PUBLIC, donc anon,
-- et apparaît dans l'API (/rest/v1/rpc/rls_auto_enable). Une fonction d'event trigger
-- n'est pas appelable directement, mais rien ne doit être exécutable par anon.
-- La fonction n'existe pas dans la stack locale : migration sans effet en local.
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end;
$$;
