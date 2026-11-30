-- =====================================================================
--  LéviLab : corrections partagées
--  À coller dans Supabase > SQL Editor > New query, puis « Run ».
--  Tous les membres peuvent corriger et vérifier tous les chants.
--  Supprimer un chant, changer son audio ou lancer l'IA reste réservé
--  à la personne qui l'a ajouté et à l'admin.
--  Peut être relancé sans danger. Ne supprime aucune donnée.
-- =====================================================================
begin;

-- numéro de version (pour ne pas écraser le travail d'un autre) et dernier auteur
alter table public.chants add column if not exists version integer not null default 1;
alter table public.chants add column if not exists maj_par uuid references auth.users on delete set null;

-- ces deux colonnes sont remplies ici, par la base : le site n'a pas le droit d'y écrire
create or replace function public.chant_suivi() returns trigger
language plpgsql security definer set search_path = '' as $$
declare moi uuid := auth.uid();
begin
  if tg_op = 'INSERT' then
    new.version := 1;
    new.maj_par := moi;
    if new.detail ->> 'ok' = 'true' and moi is not null then
      new.detail := jsonb_set(new.detail, '{okBy}', to_jsonb(moi::text));
    end if;
    return new;
  end if;
  if new.resume is distinct from old.resume or new.detail is distinct from old.detail or new.audio_path is distinct from old.audio_path then
    if moi is not null then
      if new.audio_path is distinct from old.audio_path and old.owner <> moi and not public.est_admin() then
        raise exception 'Seule la personne qui a ajouté ce chant peut changer son audio.' using errcode = '42501';
      end if;
      new.maj_par := moi;
      -- qui a vérifié : fixé au moment de la vérification, impossible à mettre au nom d'un autre
      if new.detail ->> 'ok' = 'true' then
        new.detail := jsonb_set(new.detail, '{okBy}',
          case when old.detail ->> 'ok' = 'true' and old.detail ? 'okBy' then old.detail -> 'okBy' else to_jsonb(moi::text) end);
      end if;
    end if;
    new.version := old.version + 1;
    new.maj_le := now();
  else
    new.version := old.version; -- l'IA qui écrit son résultat ne compte pas comme une correction
  end if;
  return new;
end;
$$;
drop trigger if exists levilab_chant_suivi on public.chants;
create trigger levilab_chant_suivi before insert or update on public.chants
  for each row execute function public.chant_suivi();

-- corriger : tous les membres (la suppression garde sa règle d'origine)
drop policy if exists "chants: modif propriétaire" on public.chants;
drop policy if exists "chants: modif membres" on public.chants;
create policy "chants: modif membres" on public.chants for update to authenticated
  using (public.est_membre()) with check (public.est_membre());

-- le site demande cette fonction pour savoir si la règle est active
create or replace function public.corrections_partagees() returns boolean
language sql stable set search_path = '' as $$ select true; $$;
revoke execute on function public.corrections_partagees() from public, anon;
grant execute on function public.corrections_partagees() to authenticated;

commit;

-- Pour revenir en arrière (les membres ne corrigent plus que leurs chants) :
--   drop policy if exists "chants: modif membres" on public.chants;
--   create policy "chants: modif propriétaire" on public.chants for update to authenticated
--     using (public.est_membre() and (owner = auth.uid() or public.est_admin()))
--     with check (public.est_membre() and (owner = auth.uid() or public.est_admin()));
--   drop function if exists public.corrections_partagees();
--   Le site revient alors tout seul à « Lecture seule ».

-- Vérification : doit afficher « chants: modif membres » et « t ».
select p.policyname, exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'chants' and column_name = 'version') as version_ok
from pg_policies p where p.schemaname = 'public' and p.tablename = 'chants' and p.cmd = 'UPDATE';
