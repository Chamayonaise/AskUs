-- Données de développement LOCAL uniquement (rejouées par `npm run db:reset`).
-- Jamais appliquées en prod : les vrais membres sont ajoutés par l'admin.
--
-- Les membres n'ont pas encore de compte : il suffit de s'inscrire en local avec
-- un de ces emails (le hook de liste blanche l'accepte, le compte est lié tout seul).
-- Dates relatives au jour du reset (heure de Paris).
--
-- Deux groupes : « 3e1i » (créé par la migration multi_groups) et « Les cousins » (local
-- uniquement). Alice, l'admin, est dans les deux (un profil par groupe, même compte).

insert into private.groups (id, name, created_at) values
  ('30000000-0000-4000-8000-000000000002', 'Les cousins', now() + interval '1 second');

insert into public.members (id, group_id, email, display_name, is_admin)
select v.id::uuid, g.id, v.email, v.display_name, v.is_admin
from private.groups g
cross join (values
  ('00000000-0000-4000-8000-000000000001', 'alice@askus.local',  'Alice',  true),
  ('00000000-0000-4000-8000-000000000002', 'bastien@askus.local', 'Bastien', false),
  ('00000000-0000-4000-8000-000000000003', 'chloe@askus.local',  'Chloé',  false),
  ('00000000-0000-4000-8000-000000000004', 'driss@askus.local',  'Driss',  false),
  ('00000000-0000-4000-8000-000000000005', 'emma@askus.local',   'Emma',   false),
  ('00000000-0000-4000-8000-000000000006', 'farid@askus.local',  'Farid',  false),
  -- Profil en attente (sans email) : revendiqué via le lien d'invitation (« Je suis Gaspard »).
  ('00000000-0000-4000-8000-000000000007', null,                 'Gaspard', false)
) as v (id, email, display_name, is_admin)
where g.name = '3e1i';

insert into public.members (id, group_id, email, display_name, is_admin) values
  ('00000000-0000-4000-8000-000000000101', '30000000-0000-4000-8000-000000000002', 'alice@askus.local', 'Alice', true),
  ('00000000-0000-4000-8000-000000000102', '30000000-0000-4000-8000-000000000002', 'hugo@askus.local',  'Hugo',  false),
  ('00000000-0000-4000-8000-000000000103', '30000000-0000-4000-8000-000000000002', 'ines@askus.local',  'Inès',  false);

insert into public.questions (id, group_id, text, kind, author_id, scheduled_date)
select v.id::uuid, g.id, v.text, v.kind::public.question_kind, v.author_id::uuid, v.scheduled_date
from private.groups g
cross join (values
  ('10000000-0000-4000-8000-000000000001', 'Qui est le plus susceptible d''inviter des inconnus à la coloc ?', 'single',
   '00000000-0000-4000-8000-000000000002', private.today_paris() - 3),
  ('10000000-0000-4000-8000-000000000002', 'Quel binôme ferait la pire colocation à deux ?', 'pair_free',
   '00000000-0000-4000-8000-000000000003', private.today_paris() - 2),
  ('10000000-0000-4000-8000-000000000003', 'Quel duo gagnerait un marathon de séries ?', 'pair_fixed',
   '00000000-0000-4000-8000-000000000001', private.today_paris() - 1),
  ('10000000-0000-4000-8000-000000000004', 'Qui est le plus susceptible de passer la nuit à jouer aux jeux vidéo ?', 'single',
   '00000000-0000-4000-8000-000000000005', private.today_paris()),
  ('10000000-0000-4000-8000-000000000005', 'Qui est le plus susceptible de devenir influenceur ?', 'single',
   '00000000-0000-4000-8000-000000000004', private.today_paris() + 2)
) as v (id, text, kind, author_id, scheduled_date)
where g.name = '3e1i';

insert into public.questions (id, group_id, text, kind, author_id, scheduled_date) values
  ('10000000-0000-4000-8000-000000000101', '30000000-0000-4000-8000-000000000002',
   'Qui est le plus susceptible d''arriver en retard au repas de famille ?', 'single',
   '00000000-0000-4000-8000-000000000102', private.today_paris() - 1),
  ('10000000-0000-4000-8000-000000000102', '30000000-0000-4000-8000-000000000002',
   'Qui est le plus susceptible de gagner au Monopoly ?', 'single',
   '00000000-0000-4000-8000-000000000103', private.today_paris());

insert into public.question_pairs (id, group_id, question_id, member_a, member_b)
select v.id::uuid, g.id, v.question_id::uuid, v.member_a::uuid, v.member_b::uuid
from private.groups g
cross join (values
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000003',
   '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002'),
  ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000003',
   '00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000004'),
  ('20000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000003',
   '00000000-0000-4000-8000-000000000005', '00000000-0000-4000-8000-000000000006')
) as v (id, question_id, member_a, member_b)
where g.name = '3e1i';

insert into public.votes (group_id, question_id, voter_id, target_a, target_b, pair_id)
select g.id, v.question_id::uuid, v.voter_id::uuid, v.target_a::uuid, v.target_b::uuid, v.pair_id::uuid
from private.groups g
cross join (values
  -- J-3 (single)
  ('10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000006', null, null),
  ('10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000006', null, null),
  ('10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000002', null, null),
  ('10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000005', '00000000-0000-4000-8000-000000000006', null, null),
  -- J-2 (pair_free, forme canonique)
  ('10000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000004', null),
  ('10000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000005', '00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000004', null),
  ('10000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000006', '00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000005', null),
  -- J-1 (pair_fixed)
  ('10000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000002', null, null, '20000000-0000-4000-8000-000000000003'),
  ('10000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000004', null, null, '20000000-0000-4000-8000-000000000003'),
  ('10000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000006', null, null, '20000000-0000-4000-8000-000000000001'),
  -- Aujourd'hui : quelques votes déjà là, Alice n'a pas encore voté
  ('10000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000004', null, null),
  ('10000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000006', '00000000-0000-4000-8000-000000000004', null, null)
) as v (question_id, voter_id, target_a, target_b, pair_id)
where g.name = '3e1i';

insert into public.votes (group_id, question_id, voter_id, target_a) values
  ('30000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000101',
   '00000000-0000-4000-8000-000000000102', '00000000-0000-4000-8000-000000000103'),
  ('30000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000101',
   '00000000-0000-4000-8000-000000000103', '00000000-0000-4000-8000-000000000103'),
  ('30000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000102',
   '00000000-0000-4000-8000-000000000102', '00000000-0000-4000-8000-000000000101');

-- Comptes de connexion locaux (remplacent Google en dev) : mot de passe « askus-dev ».
-- Le trigger on_auth_user_created lie chaque compte à son (ou ses) profil(s). Farid reste sans
-- compte, pour avoir un membre « jamais connecté » (candidat quand même).
-- Les colonnes *_token doivent valoir '' et non NULL, sinon GoTrue refuse la connexion.
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change, email_change_token_new
)
select
  '00000000-0000-0000-0000-000000000000',
  gen_random_uuid(),
  'authenticated',
  'authenticated',
  m.email,
  extensions.crypt('askus-dev', extensions.gen_salt('bf')),
  now(),
  '{"provider": "email", "providers": ["email"]}',
  '{}',
  now(),
  now(),
  '', '', '', ''
-- Un seul compte par email, même pour un membre de plusieurs groupes (Alice).
from (select distinct mm.email from public.members mm) m
where m.email <> 'farid@askus.local';

insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select u.id::text, u.id, jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
       'email', now(), now(), now()
from auth.users u
where u.email like '%@askus.local';

-- Edge Functions locales, vues depuis le conteneur Postgres (pg_net) : passe par Kong
-- (alias « kong » : les noms de conteneur contiennent des « _ », refusés par certains résolveurs).
update private.settings s
   set functions_url = 'http://kong:8000/functions/v1'
 where s.id;
