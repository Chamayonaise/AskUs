import { z } from 'zod'

// Pas de compilation à la volée (new Function) : interdite par la Content-Security-Policy
// (script-src 'self'), elle déclencherait un rapport de violation à chaque chargement.
z.config({ jitless: true })

export const TEXT_MIN = 5
export const TEXT_MAX = 280
export const PAIRS_MIN = 2
export const PAIRS_MAX = 20

const pairSchema = z.object({ memberA: z.string(), memberB: z.string() })

/** Mêmes règles que create_question côté base (le serveur reste la référence). */
export const newQuestionSchema = z
  .object({
    text: z
      .string()
      .trim()
      .min(TEXT_MIN, `Au moins ${TEXT_MIN} caractères.`)
      .max(TEXT_MAX, `${TEXT_MAX} caractères maximum.`),
    kind: z.enum(['single', 'pair_free', 'pair_fixed']),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choisis une date.'),
    pairs: z.array(pairSchema),
  })
  .superRefine((value, ctx) => {
    if (value.kind !== 'pair_fixed') return
    if (value.pairs.length < PAIRS_MIN || value.pairs.length > PAIRS_MAX) {
      ctx.addIssue({
        code: 'custom',
        path: ['pairs'],
        message: `Entre ${PAIRS_MIN} et ${PAIRS_MAX} binômes.`,
      })
    }
    const seen = new Set<string>()
    value.pairs.forEach((pair, index) => {
      if (!pair.memberA || !pair.memberB) {
        ctx.addIssue({ code: 'custom', path: ['pairs', index], message: 'Choisis deux personnes.' })
        return
      }
      if (pair.memberA === pair.memberB) {
        ctx.addIssue({
          code: 'custom',
          path: ['pairs', index],
          message: 'Deux personnes différentes.',
        })
        return
      }
      const key = [pair.memberA, pair.memberB].sort().join('|')
      if (seen.has(key)) {
        ctx.addIssue({
          code: 'custom',
          path: ['pairs', index],
          message: 'Ce binôme est déjà dans la liste.',
        })
      }
      seen.add(key)
    })
  })

export type NewQuestionForm = z.input<typeof newQuestionSchema>
