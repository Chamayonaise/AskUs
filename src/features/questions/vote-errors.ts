import type { CastVoteError } from './api'

export const CAST_VOTE_ERROR_MESSAGES: Record<CastVoteError, string> = {
  already_voted: 'Tu as déjà voté pour cette question.',
  question_not_found: "Cette question n'est plus disponible.",
  invalid_vote: "Ce vote n'est pas valide. Recharge la page et réessaie.",
  generic: "Ton vote n'a pas pu être enregistré. Vérifie ta connexion et réessaie.",
}
