// Envoie la notification quotidienne (Web Push).
//
// Appelée par private.hourly_tick() via pg_net entre 9 h et 11 h (heure de Paris).
// Pas de secret partagé : la base décide. private.claim_daily_push() ne renvoie les
// destinataires qu'une fois par jour et jamais avant 9 h, donc un appel en trop ne fait rien.
//
// Secrets (Dashboard > Edge Functions > Secrets, ou supabase/functions/.env en local) :
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (facultatif, URL https du site).
// SUPABASE_DB_URL est fourni automatiquement par Supabase. En local, son hôte
// (supabase_db_<projet>) contient des « _ » que le résolveur DNS de Deno refuse :
// supabase/functions/.env fournit LOCAL_DB_URL (hôte « db »).

import postgres from 'npm:postgres@3.4.9'
import webpush from 'npm:web-push@3.6.7'

type Recipient = {
  sub_endpoint: string
  sub_p256dh: string
  sub_auth: string
  title: string
  body: string
  url: string
  tag: string
}

const DEFAULT_SUBJECT = 'https://askus-coloc.vercel.app'
/** Une notification non distribuée dans les 6 h n'a plus d'intérêt (la journée avance). */
const TTL_SECONDS = 6 * 60 * 60

const sql = postgres(Deno.env.get('LOCAL_DB_URL') ?? Deno.env.get('SUPABASE_DB_URL') ?? '', {
  prepare: false,
  max: 1,
})

function statusCode(reason: unknown): number | undefined {
  return typeof reason === 'object' && reason !== null && 'statusCode' in reason
    ? Number((reason as { statusCode: unknown }).statusCode)
    : undefined
}

Deno.serve(async (request) => {
  if (request.method !== 'POST') {
    return new Response('Method Not Allowed', { status: 405 })
  }

  const publicKey = Deno.env.get('VAPID_PUBLIC_KEY')
  const privateKey = Deno.env.get('VAPID_PRIVATE_KEY')
  if (!publicKey || !privateKey) {
    // Surtout ne pas réclamer l'envoi du jour si on ne peut pas l'envoyer.
    console.error('send-daily-push: VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY manquants')
    return Response.json({ error: 'vapid_missing' }, { status: 500 })
  }
  webpush.setVapidDetails(Deno.env.get('VAPID_SUBJECT') ?? DEFAULT_SUBJECT, publicKey, privateKey)

  const recipients = await sql<Recipient[]>`select * from private.claim_daily_push()`

  const results = await Promise.allSettled(
    recipients.map((recipient) =>
      webpush.sendNotification(
        {
          endpoint: recipient.sub_endpoint,
          keys: { p256dh: recipient.sub_p256dh, auth: recipient.sub_auth },
        },
        JSON.stringify({
          title: recipient.title,
          body: recipient.body,
          url: recipient.url,
          tag: recipient.tag,
        }),
        { TTL: TTL_SECONDS },
      ),
    ),
  )

  const gone: string[] = []
  let failed = 0
  results.forEach((result, index) => {
    if (result.status === 'fulfilled') return
    const code = statusCode(result.reason)
    if (code === 404 || code === 410) {
      gone.push(recipients[index]!.sub_endpoint)
    } else {
      failed += 1
      console.error('send-daily-push: envoi refusé', code ?? String(result.reason))
    }
  })

  if (gone.length > 0) {
    await sql`select private.remove_push_subscriptions(${gone})`
  }

  return Response.json({
    claimed: recipients.length,
    sent: recipients.length - gone.length - failed,
    removed: gone.length,
    failed,
  })
})
