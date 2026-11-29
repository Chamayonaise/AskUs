// zod/mini : cette validation est dans le bundle principal, autant qu'elle soit légère.
import { z } from 'zod/mini'

const envSchema = z.object({
  VITE_SUPABASE_URL: z.url(),
  VITE_SUPABASE_PUBLISHABLE_KEY: z.string().check(z.minLength(1)),
  /** Clé publique VAPID (notifications push). Vide ou absente : notifications désactivées. */
  VITE_VAPID_PUBLIC_KEY: z.optional(z.string()),
})

export type Env = z.infer<typeof envSchema>

export function parseEnv(source: Record<string, unknown>): Env {
  const result = envSchema.safeParse(source)
  if (!result.success) {
    const missing = result.error.issues.map((issue) => issue.path.join('.')).join(', ')
    throw new Error(
      `Variables d'environnement invalides ou manquantes : ${missing}. Voir .env.example.`,
    )
  }
  return result.data
}
