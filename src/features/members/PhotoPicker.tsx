import { Camera } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { usePhotoEditor } from './usePhotoEditor'

/** Boutons compacts (liste des membres de l'admin). */
export function PhotoPicker({ memberId, name }: { memberId: string; name: string }) {
  const editor = usePhotoEditor(memberId, name)

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex gap-2">
        {editor.hasPhoto && (
          <Button variant="ghost" size="sm" disabled={editor.removing} onClick={editor.remove}>
            Retirer la photo
          </Button>
        )}
        <Button variant="outline" size="sm" disabled={editor.uploading} onClick={editor.open}>
          <Camera />
          {editor.uploading ? 'Envoi…' : editor.hasPhoto ? 'Changer la photo' : 'Ajouter une photo'}
        </Button>
      </div>
      {editor.input}
      {editor.error}
    </div>
  )
}
