-- Phase 2 : votes (ARCHITECTURE.md §4 « Cohérence vote ↔ type » et §5.4).
--
-- Erreurs renvoyées au front (message = clé stable, à traduire côté client) :
--   not_a_member, question_not_found, invalid_vote, already_voted

-- ---------------------------------------------------------------------------
-- Cohérence vote <-> type de question, quel que soit le chemin d'écriture.
-- ---------------------------------------------------------------------------
create function private.validate_vote()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_kind public.question_kind;
begin
  select q.kind into v_kind from public.questions q where q.id = new.question_id;

  if v_kind is null then
    raise exception 'question_not_found' using errcode = 'P0002';
  end if;

  if (v_kind = 'single' and (new.target_a is null or new.target_b is not null or new.pair_id is not null))
     or (v_kind = 'pair_free' and (new.target_a is null or new.target_b is null or new.pair_id is not null
                                   or new.target_a >= new.target_b))
     or (v_kind = 'pair_fixed' and (new.pair_id is null or new.target_a is not null or new.target_b is not null
                                    or not exists (
                                      select 1 from public.question_pairs p
                                      where p.id = new.pair_id and p.question_id = new.question_id
                                    )))
  then
    raise exception 'invalid_vote' using errcode = '22023';
  end if;

  return new;
end;
$$;

create trigger votes_validate
  before insert or update on public.votes
  for each row
  execute function private.validate_vote();

-- ---------------------------------------------------------------------------
-- cast_vote : seul moyen pour le front de voter.
-- ---------------------------------------------------------------------------
create function public.cast_vote(
  p_question_id uuid,
  p_target_a uuid default null,
  p_target_b uuid default null,
  p_pair_id uuid default null
)
returns public.votes
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_member   uuid := private.current_member_id();
  v_question public.questions;
  v_a        uuid := p_target_a;
  v_b        uuid := p_target_b;
  v_vote     public.votes;
begin
  if v_member is null then
    raise exception 'not_a_member' using errcode = '42501';
  end if;

  select * into v_question from public.questions q where q.id = p_question_id;

  -- Question inexistante ou pas encore publiée : même erreur, pour ne pas révéler
  -- l'existence d'une question future.
  if not found
     or v_question.scheduled_date is null
     or v_question.scheduled_date > private.today_paris() then
    raise exception 'question_not_found' using errcode = 'P0002';
  end if;

  -- Binôme libre : forme canonique (A + B et B + A sont le même binôme).
  if v_question.kind = 'pair_free' and v_a is not null and v_b is not null and v_a > v_b then
    v_a := p_target_b;
    v_b := p_target_a;
  end if;

  begin
    insert into public.votes (question_id, voter_id, target_a, target_b, pair_id)
    values (p_question_id, v_member, v_a, v_b, p_pair_id)
    returning * into v_vote;
  exception
    when unique_violation then
      raise exception 'already_voted' using errcode = '23505';
    when foreign_key_violation or check_violation then
      raise exception 'invalid_vote' using errcode = '22023';
  end;

  return v_vote;
end;
$$;

grant execute on function public.cast_vote(uuid, uuid, uuid, uuid) to authenticated;
