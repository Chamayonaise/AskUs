import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Camera } from 'lucide-react'
import { useRef } from 'react'
import { Button } from '@/components/ui/button'
import { supabase } from '@/lib/supabase'
import { memberPhotosKey, toSquareJpegBase64, useMemberPhoto } from './photos'

type PhotoError = 'unreadable' | 'invalid_photo' | 'not_admin' | 'generic'

class PhotoFailure extends Error {
  readonly reason: PhotoError

  constructor(reason: PhotoError) {
    super(reason)
    this.reason = reason
  }
}

const MESSAGES: Record<PhotoError, string> = {
  unreadable: 'Image illisible. Choisis une photo JPEG ou PNG.',
  invalid_photo: 'Cette image ne convient pas. Essaie une autre photo.',
  not_admin: 'Tu ne peux changer que ta propre photo.',
  generic: 'Impossible d’enregistrer la photo. Réessaie.',
}

function failure(error: { message: string }) {
  return new PhotoFailure(
    error.message === 'invalid_photo' || error.message === 'not_admin' ? error.message : 'generic',
  )
}

async function uploadPhoto({ memberId, file }: { memberId: string; file: File }) {
  let photo: string
  try {
    photo = await toSquareJpegBase64(file)
  } catch {
    throw new PhotoFailure('unreadable')
  }
  const { error } = await supabase.rpc('set_member_photo', {
    p_member_id: memberId,
    p_photo: photo,
  })
  if (error) throw failure(error)
}

async function removePhoto(memberId: string) {
  const { error } = await supabase.rpc('delete_member_photo', { p_member_id: memberId })
  if (error) throw failure(error)
}

/** Changer ou retirer la photo d'un membre (admin, ou soi-même). */
export function PhotoPicker({ memberId, name }: { memberId: string; name: string }) {
  const queryClient = useQueryClient()
  const input = useRef<HTMLInputElement>(null)
  const hasPhoto = useMemberPhoto(memberId) !== undefined
  const refresh = () => void queryClient.invalidateQueries({ queryKey: memberPhotosKey })
  const upload = useMutation({ mutationFn: uploadPhoto, onSettled: refresh })
  const remove = useMutation({ mutationFn: removePhoto, onSettled: refresh })
  const error = upload.error ?? remove.error
  const reason = error instanceof PhotoFailure ? error.reason : error ? 'generic' : null

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex gap-2">
        {hasPhoto && (
          <Button
            variant="ghost"
            size="sm"
            disabled={remove.isPending}
            onClick={() => remove.mutate(memberId)}
          >
            Retirer la photo
          </Button>
        )}
        <Button
          variant="outline"
          size="sm"
          disabled={upload.isPending}
          onClick={() => input.current?.click()}
        >
          <Camera />
          {upload.isPending ? 'Envoi…' : hasPhoto ? 'Changer la photo' : 'Ajouter une photo'}
        </Button>
      </div>
      <input
        ref={input}
        type="file"
        accept="image/*"
        aria-label={`Photo de ${name}`}
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = '' // pouvoir rechoisir le même fichier
          if (file) upload.mutate({ memberId, file })
        }}
      />
      {reason && (
        <p role="alert" className="text-sm text-destructive">
          {MESSAGES[reason]}
        </p>
      )}
    </div>
  )
}
