import { useState, type FormEvent } from 'react'
import PasswordInput from '../../components/PasswordInput'
import { Modal, inputClass, primaryClass } from '../../components/Modal'
import { supabase } from '../../services/supabase'

export function ResetPasswordDialog({ tenant, onClose }: { tenant: { id: string; ho_ten: string; so_dien_thoai: string }; onClose: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [password, setPassword] = useState('')
  const [copied, setCopied] = useState(false)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const actorPassword = String(new FormData(event.currentTarget).get('actorPassword') ?? '')
    setBusy(true); setError('')
    const result = await supabase.functions.invoke('manage-tenants', { body: { action: 'reset_password', id: tenant.id, actorPassword } })
    setBusy(false)
    if (result.error) {
      let message = 'Không kết nối được dịch vụ. Vui lòng thử lại.'
      if (result.error.context instanceof Response) {
        const body = await result.error.context.json().catch(() => null)
        if (typeof body?.error === 'string') message = body.error
      }
      setError(message); return
    }
    if (result.data?.error) { setError(String(result.data.error)); return }
    setPassword(String(result.data.password))
  }
  async function copy() {
    try { await navigator.clipboard.writeText(password); setCopied(true) } catch { setCopied(false) }
  }
  return <Modal title="Đặt lại mật khẩu" busy={busy} onClose={onClose}>
    {password ? <div className="space-y-4">
      <p className="text-sm text-gray-600">Mật khẩu tạm của <strong>{tenant.ho_ten}</strong> ({tenant.so_dien_thoai}). Mật khẩu chỉ hiện <strong>một lần</strong>, hãy gửi cho người thuê ngay.</p>
      <p className="select-all rounded-xl bg-emerald-50 p-4 text-center font-mono text-2xl tracking-wider text-emerald-950">{password}</p>
      <p className="text-xs text-gray-500">Người thuê đăng nhập bằng mật khẩu này, rồi vào Tài khoản → Đổi mật khẩu để đặt mật khẩu riêng.</p>
      <div className="flex justify-end gap-3"><button type="button" className="rounded-lg border px-4 py-2 text-sm" onClick={() => void copy()}>{copied ? 'Đã sao chép' : 'Sao chép'}</button><button type="button" className={primaryClass} onClick={onClose}>Xong</button></div>
    </div> : <form onSubmit={submit} className="space-y-4">
      <p className="text-sm text-gray-600">Đặt lại mật khẩu cho <strong>{tenant.ho_ten}</strong> ({tenant.so_dien_thoai}). Mật khẩu cũ của họ sẽ không còn dùng được.</p>
      <label className="block text-sm">Nhập mật khẩu của bạn để xác nhận<PasswordInput required className={inputClass} name="actorPassword" autoComplete="current-password" disabled={busy} /></label>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      <div className="flex justify-end gap-3"><button type="button" disabled={busy} className="rounded-lg border px-4 py-2 text-sm" onClick={onClose}>Hủy</button><button type="submit" disabled={busy} className={primaryClass}>{busy ? 'Đang xử lý…' : 'Đặt lại mật khẩu'}</button></div>
    </form>}
  </Modal>
}