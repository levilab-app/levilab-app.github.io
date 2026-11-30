-- =====================================================================
--  LéviLab : base de données Supabase
--  À coller en entier dans Supabase > SQL Editor > New query, puis « Run ».
--  Le script peut être relancé sans danger (il ne supprime aucune donnée).
-- =====================================================================

-- ---------- 1. Membres (qui a le droit d'utiliser LéviLab) ----------
create table if not exists public.membres (
  email     text primary key,
  role      text not null default 'membre' check (role in ('membre', 'admin')),
  ajoute_le timestamptz not null default now()
);
alter table public.membres enable row level security;

-- Vrai si la personne connectée fait partie des membres
create or replace function public.est_membre() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.membres m where lower(m.email) = lower(auth.jwt() ->> 'email'));
$$;

-- Vrai si la personne connectée est administratrice
create or replace function public.est_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.membres m where lower(m.email) = lower(auth.jwt() ->> 'email') and m.role = 'admin');
$$;

-- Rôle de la personne connectée : 'admin', 'membre' ou null
create or replace function public.mon_role() returns text
language sql stable security definer set search_path = '' as $$
  select m.role from public.membres m where lower(m.email) = lower(auth.jwt() ->> 'email');
$$;

grant execute on function public.est_membre(), public.est_admin(), public.mon_role() to authenticated;

drop policy if exists "membres: lecture admin ou soi" on public.membres;
create policy "membres: lecture admin ou soi" on public.membres for select to authenticated
  using (public.est_admin() or lower(email) = lower(auth.jwt() ->> 'email'));
drop policy if exists "membres: ajout admin" on public.membres;
create policy "membres: ajout admin" on public.membres for insert to authenticated
  with check (public.est_admin());
drop policy if exists "membres: modif admin" on public.membres;
create policy "membres: modif admin" on public.membres for update to authenticated
  using (public.est_admin()) with check (public.est_admin());
drop policy if exists "membres: retrait admin" on public.membres;
create policy "membres: retrait admin" on public.membres for delete to authenticated
  using (public.est_admin() and lower(email) <> lower(auth.jwt() ->> 'email'));

-- ---------- 2. Profils (nom affiché) ----------
create table if not exists public.profils (
  id      uuid primary key references auth.users on delete cascade,
  nom     text not null default 'Membre' check (char_length(nom) between 1 and 40),
  cree_le timestamptz not null default now()
);
alter table public.profils enable row level security;

drop policy if exists "profils: lecture membres" on public.profils;
create policy "profils: lecture membres" on public.profils for select to authenticated
  using (public.est_membre() or id = auth.uid());
drop policy if exists "profils: ajout soi" on public.profils;
create policy "profils: ajout soi" on public.profils for insert to authenticated
  with check (id = auth.uid());
drop policy if exists "profils: modif soi" on public.profils;
create policy "profils: modif soi" on public.profils for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- À chaque nouveau compte : création du profil.
-- Le tout premier compte créé devient automatiquement administrateur.
create or replace function public.nouveau_compte() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profils (id, nom)
  values (new.id, left(coalesce(nullif(trim(new.raw_user_meta_data ->> 'nom'), ''), split_part(new.email, '@', 1), 'Membre'), 40))
  on conflict (id) do nothing;
  if not exists (select 1 from public.membres) then
    insert into public.membres (email, role) values (lower(new.email), 'admin') on conflict do nothing;
  end if;
  return new;
end;
$$;
drop trigger if exists levilab_nouveau_compte on auth.users;
create trigger levilab_nouveau_compte after insert on auth.users
  for each row execute function public.nouveau_compte();

-- ---------- 3. Chants (la bibliothèque partagée) ----------
create table if not exists public.chants (
  id         text primary key check (id ~ '^[A-Za-z0-9_-]{4,40}$'),
  owner      uuid not null default auth.uid() references auth.users on delete cascade,
  resume     jsonb not null,           -- ce qu'affiche la carte de la bibliothèque
  detail     jsonb not null,           -- grille complète : temps, accords, paroles, sections…
  audio_path text,                     -- chemin de l'audio d'origine dans le stockage
  ia         jsonb,                    -- résultat de l'analyse IA (écrit par Modal uniquement)
  cree_le    timestamptz not null default now(),
  maj_le     timestamptz not null default now()
);
create index if not exists chants_owner_idx on public.chants (owner);
alter table public.chants enable row level security;

drop policy if exists "chants: lecture membres" on public.chants;
create policy "chants: lecture membres" on public.chants for select to authenticated
  using (public.est_membre());
drop policy if exists "chants: ajout membres" on public.chants;
create policy "chants: ajout membres" on public.chants for insert to authenticated
  with check (public.est_membre() and owner = auth.uid());
drop policy if exists "chants: modif propriétaire" on public.chants;
drop policy if exists "chants: modif membres" on public.chants;
create policy "chants: modif propriétaire" on public.chants for update to authenticated
  using (public.est_membre() and (owner = auth.uid() or public.est_admin()))
  with check (public.est_membre() and (owner = auth.uid() or public.est_admin()));
drop policy if exists "chants: suppression propriétaire" on public.chants;
create policy "chants: suppression propriétaire" on public.chants for delete to authenticated
  using (public.est_membre() and (owner = auth.uid() or public.est_admin()));

-- Le site ne peut pas écrire la colonne « ia » : seul le service d'analyse (Modal) le fait.
revoke insert, update on public.chants from anon, authenticated;
grant select, delete on public.chants to authenticated;
grant insert (id, owner, resume, detail, audio_path, maj_le) on public.chants to authenticated;
grant update (resume, detail, audio_path, maj_le) on public.chants to authenticated;

-- Mises à jour en direct de la bibliothèque
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'chants') then
    alter publication supabase_realtime add table public.chants;
  end if;
end $$;

-- ---------- 4. Journal des analyses IA (sert à limiter les dépenses) ----------
create table if not exists public.analyses (
  id       bigint generated always as identity primary key,
  user_id  uuid not null references auth.users on delete cascade,
  chant_id text not null,
  statut   text not null default 'en_attente',
  secondes real,
  cree_le  timestamptz not null default now()
);
create index if not exists analyses_user_idx on public.analyses (user_id, cree_le desc);
alter table public.analyses enable row level security;
drop policy if exists "analyses: lecture soi ou admin" on public.analyses;
create policy "analyses: lecture soi ou admin" on public.analyses for select to authenticated
  using (user_id = auth.uid() or public.est_admin());
revoke insert, update, delete on public.analyses from anon, authenticated;

-- ---------- 5. Stockage des audios ----------
-- Dossier par personne : <id du compte>/<id du chant>/original.mp3, voix.ogg, musique.ogg
insert into storage.buckets (id, name, public, file_size_limit)
values ('audio', 'audio', false, 52428800)
on conflict (id) do update set public = false, file_size_limit = 52428800;

drop policy if exists "levilab audio: lecture membres" on storage.objects;
create policy "levilab audio: lecture membres" on storage.objects for select to authenticated
  using (bucket_id = 'audio' and public.est_membre());
drop policy if exists "levilab audio: ajout dans son dossier" on storage.objects;
create policy "levilab audio: ajout dans son dossier" on storage.objects for insert to authenticated
  with check (bucket_id = 'audio' and public.est_membre() and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "levilab audio: modif dans son dossier" on storage.objects;
create policy "levilab audio: modif dans son dossier" on storage.objects for update to authenticated
  using (bucket_id = 'audio' and public.est_membre() and ((storage.foldername(name))[1] = auth.uid()::text or public.est_admin()));
drop policy if exists "levilab audio: suppression dans son dossier" on storage.objects;
create policy "levilab audio: suppression dans son dossier" on storage.objects for delete to authenticated
  using (bucket_id = 'audio' and public.est_membre() and ((storage.foldername(name))[1] = auth.uid()::text or public.est_admin()));

-- ---------- 6. Corrections partagées ----------
-- Lancer ensuite le fichier corrections-partagees.sql (relancer ce schéma remet la règle d'origine : relance alors aussi l'autre fichier).

drop function if exists public.corrections_partagees();

-- Fin. Vérification rapide : cette requête doit renvoyer 4 lignes.
select table_name from information_schema.tables
where table_schema = 'public' and table_name in ('membres', 'profils', 'chants', 'analyses');
