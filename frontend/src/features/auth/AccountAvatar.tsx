import { useRef, useState } from 'react'
import { ProfileImage } from '../../components/ProfileSummary'
import { errorMessage } from '../../components/Modal'
import { supabase } from '../../services/supabase'
import { useAuth } from './useAuth'

export default function AccountAvatar() {
  const { user, updateProfilePhoto } = useAuth()
  const picker = useRef<HTMLInputElement>(null)
  const uploadLock = useRef(false)
  const [uploading, setUploading] = useState(false)
  const [photoError, setPhotoError] = useState('')
  const [photoMessage, setPhotoMessage] = useState('')

  async function changePhoto(file?: File) {
    if (!file || !user || uploadLock.current) return
    uploadLock.current = true; setUploading(true); setPhotoError(''); setPhotoMessage('')
    let uploaded: string | undefined
    let saved = false
    try {
      const extension = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[file.type]
      if (!extension) throw new Error('Chọn ảnh JPG, PNG hoặc WebP.')
      if (file.size > 5 * 1024 * 1024) throw new Error('Ảnh tối đa 5 MB. Vui lòng chọn ảnh nhỏ hơn.')
      const preview = URL.createObjectURL(file)
      try { const image = new Image(); image.src = preview; await image.decode() }
      catch { throw new Error('Không đọc được ảnh. Vui lòng chọn ảnh khác.') }
      finally { URL.revokeObjectURL(preview) }
      const random = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('')
      const path = `${user.id}/${random}.${extension}`
      const result = await supabase.storage.from('anh-dai-dien').upload(path, file, { contentType: file.type, upsert: false })
      if (result.error) throw result.error
      uploaded = path
      await updateProfilePhoto(path); saved = true
      setPhotoMessage('Đã cập nhật ảnh đại diện.')
      if (user.anhDaiDien?.startsWith(`${user.id}/`)) await supabase.storage.from('anh-dai-dien').remove([user.anhDaiDien])
    } catch (err) {
      if (uploaded && !saved) await supabase.storage.from('anh-dai-dien').remove([uploaded])
      setPhotoError(errorMessage(err))
    } finally { uploadLock.current = false; setUploading(false) }
  }

  if (!user) return null
  return <div className="acc-photo">
    <ProfileImage key={user.anhDaiDien} src={user.anhDaiDien} name={user.hoTen} large />
    <input ref={picker} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" aria-label="Chọn ảnh đại diện" disabled={uploading} onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; void changePhoto(file) }} />
    <button type="button" disabled={uploading} onClick={() => picker.current?.click()} className="dash-button">{uploading ? 'Đang lưu ảnh…' : 'Đổi ảnh đại diện'}</button>
    <p className="acc-photo-hint">JPG, PNG hoặc WebP · Tối đa 5 MB</p>
    {photoError && <p role="alert" className="acc-alert err">{photoError}</p>}
    {photoMessage && <p role="status" className="acc-alert ok">{photoMessage}</p>}
  </div>
}