-- Données de développement LOCAL uniquement (rejouées par `npm run db:reset`).
-- Jamais appliquées en prod : les vrais membres sont ajoutés par l'admin.
--
-- Les membres n'ont pas encore de compte : il suffit de s'inscrire en local avec
-- un de ces emails (le hook de liste blanche l'accepte, le compte est lié tout seul).
-- Dates relatives au jour du reset (heure de Paris).

insert into public.members (id, email, display_name, is_admin) values
  ('00000000-0000-4000-8000-000000000001', 'alice@askus.local',  'Alice',  true),
  ('00000000-0000-4000-8000-000000000002', 'bastien@askus.local', 'Bastien', false),
  ('00000000-0000-4000-8000-000000000003', 'chloe@askus.local',  'Chloé',  false),
  ('00000000-0000-4000-8000-000000000004', 'driss@askus.local',  'Driss',  false),
  ('00000000-0000-4000-8000-000000000005', 'emma@askus.local',   'Emma',   false),
  ('00000000-0000-4000-8000-000000000006', 'farid@askus.local',  'Farid',  false),
  -- Profil en attente (sans email) : revendiqué via le lien d'invitation (« Je suis Gaspard »).
  ('00000000-0000-4000-8000-000000000007', null,                 'Gaspard', false);

insert into public.questions (id, text, kind, author_id, scheduled_date) values
  ('10000000-0000-4000-8000-000000000001', 'Qui est le plus susceptible d''inviter des inconnus à la coloc ?', 'single',
   '00000000-0000-4000-8000-000000000002', private.today_paris() - 3),
  ('10000000-0000-4000-8000-000000000002', 'Quel binôme ferait la pire colocation à deux ?', 'pair_free',
   '00000000-0000-4000-8000-000000000003', private.today_paris() - 2),
  ('10000000-0000-4000-8000-000000000003', 'Quel duo gagnerait un marathon de séries ?', 'pair_fixed',
   '00000000-0000-4000-8000-000000000001', private.today_paris() - 1),
  ('10000000-0000-4000-8000-000000000004', 'Qui est le plus susceptible de passer la nuit à jouer aux jeux vidéo ?', 'single',
   '00000000-0000-4000-8000-000000000005', private.today_paris()),
  ('10000000-0000-4000-8000-000000000005', 'Qui est le plus susceptible de devenir influenceur ?', 'single',
   '00000000-0000-4000-8000-000000000004', private.today_paris() + 2);

insert into public.question_pairs (id, question_id, member_a, member_b) values
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000003',
   '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002'),
  ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000003',
   '00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000004'),
  ('20000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000003',
   '00000000-0000-4000-8000-000000000005', '00000000-0000-4000-8000-000000000006');

insert into public.votes (question_id, voter_id, target_a, target_b, pair_id) values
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
  ('10000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000006', '00000000-0000-4000-8000-000000000004', null, null);

-- Comptes de connexion locaux (remplacent Google en dev) : mot de passe « askus-dev ».
-- Le trigger on_auth_user_created lie chaque compte à son membre. Farid reste sans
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
from public.members m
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
