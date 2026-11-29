import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'

/** Photos des membres (data URL), stockées en base et visibles des seuls membres (RLS). */
export type MemberPhotos = ReadonlyMap<string, string>

export const memberPhotosKey = ['member-photos'] as const

export async function fetchMemberPhotos(): Promise<MemberPhotos> {
  const { data, error } = await supabase.rpc('list_member_photos')
  if (error) throw error
  return new Map(data.map((row) => [row.member_id, row.data_url]))
}

export function useMemberPhotos() {
  return useQuery({
    queryKey: memberPhotosKey,
    queryFn: fetchMemberPhotos,
    staleTime: 10 * 60_000,
  })
}

/** Photo du membre si elle existe (prioritaire sur l'avatar Google). */
export function useMemberPhoto(memberId: string | null | undefined): string | undefined {
  const { data } = useMemberPhotos()
  return memberId ? data?.get(memberId) : undefined
}

/**
 * Convertit une image choisie par l'utilisateur en JPEG carré (recadré au centre) encodé
 * en base64, prêt pour set_member_photo. Les métadonnées (position GPS…) disparaissent
 * avec le passage par le canvas.
 */
export async function toSquareJpegBase64(file: Blob, size = 256): Promise<string> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const side = Math.min(bitmap.width, bitmap.height)
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d')
  if (!context) throw new Error('canvas indisponible')
  context.imageSmoothingQuality = 'high'
  context.drawImage(
    bitmap,
    (bitmap.width - side) / 2,
    (bitmap.height - side) / 2,
    side,
    side,
    0,
    0,
    size,
    size,
  )
  bitmap.close()
  const dataUrl = canvas.toDataURL('image/jpeg', 0.85)
  return dataUrl.slice(dataUrl.indexOf(',') + 1)
}
