import postgres from 'postgres'

/**
 * Prépare la base LOCALE pour les tests E2E : une question du jour connue, sans vote,
 * aucun vote d'Alice sur les jours passés, invitations fermées.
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
      // Libère aujourd'hui : question de secours remise en banque, question programmée supprimée.
      await tx`update public.questions set scheduled_date = null
               where is_fallback and scheduled_date = private.today_paris()`
      await tx`delete from public.questions
               where not is_fallback and scheduled_date = private.today_paris()`
      // Questions futures laissées par un test de création interrompu.
      await tx`delete from public.questions
               where text like '[E2E]%' and scheduled_date > private.today_paris()`
      // Test d'administration interrompu : question de secours de test, invitations ouvertes.
      await tx`delete from public.questions
               where is_fallback and scheduled_date is null and text like '[E2E]%'`
      await tx`update private.settings set invite_code = null, invite_max_members = null`
      await tx`delete from public.member_photos
               where member_id = (select id from public.members where display_name = 'Gaspard')`
      // Alice n'a voté sur aucun jour passé (test du vote rattrapé depuis l'historique).
      await tx`delete from public.votes
               where voter_id = (select id from public.members where email = 'alice@askus.local')
                 and question_id in (select id from public.questions
                                     where scheduled_date < private.today_paris())`
      await tx`insert into public.questions (text, kind, author_id, scheduled_date)
               select '[E2E] Qui est le plus susceptible de gagner ce test ?', 'single', m.id, private.today_paris()
               from public.members m where m.email = 'emma@askus.local'`
    })
  } finally {
    await sql.end()
  }
}
