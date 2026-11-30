import postgres from 'postgres'

/**
 * Prépare la base LOCALE pour les tests E2E : une question du jour connue, sans vote,
 * aucun vote d'Alice sur les jours passés, invitations fermées, chacun dans son groupe par défaut.
 * Modifie les données : refuse de tourner ailleurs que sur la stack locale.
 */
export default async function globalSetup() {
  const url = process.env.E2E_DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'
  const host = new URL(url).hostname
  if (host !== '127.0.0.1' && host !== 'localhost') {
    throw new Error(`E2E : base ${host} refusée, seule la stack Supabase locale est autorisée.`)
  }

  const sql = postgres(url, { max: 1, onnotice: () => {} })
  try {
    await sql.begin(async (tx) => {
      // Tout se passe dans le groupe « 3e1i » (celui du seed où l'on se connecte par défaut).
      const [group] = await tx<{ id: string }[]>`select id from private.groups where name = '3e1i'`
      if (!group) throw new Error('E2E : groupe « 3e1i » introuvable (npm run db:reset ?)')
      // Chaque compte revient à son groupe par défaut ; groupes créés par un test interrompu.
      await tx`delete from private.active_group`
      await tx`delete from public.members
               where group_id in (select id from private.groups where name like '[E2E]%')`
      await tx`delete from private.groups where name like '[E2E]%'`
      // Libère aujourd'hui : question du jour (programmée ou tirée de la banque) supprimée.
      await tx`delete from public.questions
               where group_id = ${group.id} and scheduled_date = private.today_paris()`
      // Questions futures laissées par un test de création interrompu.
      await tx`delete from public.questions
               where text like '[E2E]%' and scheduled_date > private.today_paris()`
      // Test d'administration interrompu : question de secours de test, invitations ouvertes.
      await tx`delete from private.fallback_bank where text like '[E2E]%'`
      await tx`delete from private.group_invitations`
      await tx`delete from public.member_photos
               where member_id in (select id from public.members where display_name = 'Gaspard')`
      // Alice n'a voté sur aucun jour passé (test du vote rattrapé depuis l'historique).
      await tx`delete from public.votes
               where group_id = ${group.id}
                 and voter_id in (select id from public.members where email = 'alice@askus.local')
                 and question_id in (select id from public.questions
                                     where scheduled_date < private.today_paris())`
      await tx`insert into public.questions (group_id, text, kind, author_id, scheduled_date)
               select m.group_id, '[E2E] Qui est le plus susceptible de gagner ce test ?', 'single', m.id,
                      private.today_paris()
               from public.members m where m.email = 'emma@askus.local'`
    })
  } finally {
    await sql.end()
  }
}
