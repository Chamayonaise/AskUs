-- Photos des membres : visibles des seuls membres, modifiables par l'admin ou soi-même.
begin;
\ir ../fixtures/setup.psql

select plan(15);

-- Plus petit JPEG « valide » pour nos contrôles : signature FF D8 FF + remplissage.
create function tests.jpeg_b64(p_size integer default 200) returns text
language sql immutable as $$
  select encode('\xffd8ffe0'::bytea || decode(repeat('00', p_size - 4), 'hex'), 'base64')
$$;
grant execute on function tests.jpeg_b64(integer) to authenticated;

select tests.login_as('alice');
select lives_ok(
  format('select public.set_member_photo(%L, tests.jpeg_b64())', tests.m('david')),
  'l''admin met la photo d''un membre (même jamais connecté)'
);
select lives_ok(
  format('select public.set_member_photo(%L, tests.jpeg_b64(300))', tests.m('david')),
  'remplacer une photo'
);
select throws_ok(
  format('select public.set_member_photo(%L, %L)', tests.m('bob'), encode('\x89504e470d0a1a0a'::bytea || decode(repeat('00', 200), 'hex'), 'base64')),
  '22023', 'invalid_photo',
  'un PNG est refusé (JPEG uniquement)'
);
select throws_ok(
  format('select public.set_member_photo(%L, %L)', tests.m('bob'), 'pas du base64 !!'),
  '22023', 'invalid_photo',
  'données illisibles refusées'
);
select throws_ok(
  format('select public.set_member_photo(%L, tests.jpeg_b64(400000))', tests.m('bob')),
  '22023', 'invalid_photo',
  'photo trop lourde refusée'
);
select throws_ok(
  format('select public.set_member_photo(%L, tests.jpeg_b64())', gen_random_uuid()),
  'P0002', 'member_not_found',
  'membre inexistant'
);

select tests.login_as('bob');
select results_eq(
  'select member_id, data_url like ''data:image/jpeg;base64,/9j/%'' from public.list_member_photos()',
  format('values (%L::uuid, true)', tests.m('david')),
  'les membres voient les photos, prêtes à afficher'
);
select lives_ok(
  format('select public.set_member_photo(%L, tests.jpeg_b64())', tests.m('bob')),
  'un membre change sa propre photo'
);
select throws_ok(
  format('select public.set_member_photo(%L, tests.jpeg_b64())', tests.m('chloe')),
  '42501', 'not_admin',
  'un membre ne change pas la photo d''un autre'
);
select throws_ok(
  format('select public.delete_member_photo(%L)', tests.m('david')),
  '42501', 'not_admin',
  'ni ne la supprime'
);
select throws_ok(
  format('insert into public.member_photos (member_id, photo) values (%L, %L)', tests.m('chloe'), '\xffd8ff00'),
  '42501', null,
  'pas d''écriture directe dans la table'
);

select tests.login_as('mallory');
select is_empty('select * from public.list_member_photos()', 'un compte non membre ne voit aucune photo');
select is_empty('select * from public.member_photos', 'ni directement dans la table');

select tests.login_anon();
select throws_ok('select * from public.list_member_photos()', '42501', null, 'anon refusé');

select tests.login_as('alice');
select public.delete_member_photo(tests.m('david'));
select results_eq(
  'select member_id from public.list_member_photos()',
  format('values (%L::uuid)', tests.m('bob')),
  'l''admin supprime une photo'
);

select * from finish();
rollback;
