import { useState, type FormEvent } from 'react'
import PasswordInput from '../../components/PasswordInput'
import { Modal, inputClass, primaryClass } from '../../components/Modal'
import { useAuth } from './useAuth'
import { callAccountOtp } from './accountOtp'

const cancelClass = 'rounded-lg border px-4 py-2 text-sm disabled:opacity-50'
const maskEmail = (email: string) => { const [name, domain = ''] = email.split('@'); return `${name.slice(0, 2)}***@${domain}` }
const errText = (e: unknown) => e instanceof Error ? e.message : 'Không xử lý được yêu cầu. Vui lòng thử lại.'

export function ChangeEmailDialog({ onClose }: { onClose: () => void }) {
  const { user, updateProfileEmail } = useAuth()
  const [step, setStep] = useState<'email' | 'code' | 'done'>('email')
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')

  async function send(event?: FormEvent) {
    event?.preventDefault()
    if (busy) return
    setBusy(true); setError(''); setInfo('')
    try {
      await callAccountOtp({ action: 'email_request', email })
      setStep('code'); setCode(''); setInfo(`Đã gửi mã tới ${email.trim().toLowerCase()}. Kiểm tra cả hộp thư rác.`)
    } catch (e) { setError(errText(e)) } finally { setBusy(false) }
  }
  async function confirm(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    setBusy(true); setError('')
    try {
      const data = await callAccountOtp({ action: 'email_confirm', email, code })
      updateProfileEmail(String(data.email)); setStep('done')
    } catch (e) { setError(errText(e)) } finally { setBusy(false) }
  }

  return <Modal title={user?.email ? 'Đổi email' : 'Thêm email'} busy={busy} onClose={onClose}>
    {step === 'email' && <form onSubmit={send} className="space-y-4">
      <p className="text-sm text-gray-600">Email hiện tại: <strong>{user?.email ?? 'Chưa có'}</strong>. Mã xác thực sẽ gửi tới email mới để chắc chắn là của bạn.</p>
      <label className="block text-sm">Email mới<input className={inputClass} type="email" required maxLength={254} value={email} onChange={e => setEmail(e.target.value)} disabled={busy} autoComplete="email" /></label>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      <div className="flex justify-end gap-3"><button type="button" className={cancelClass} disabled={busy} onClick={onClose}>Hủy</button><button type="submit" className={primaryClass} disabled={busy}>{busy ? 'Đang gửi…' : 'Gửi mã'}</button></div>
    </form>}
    {step === 'code' && <form onSubmit={confirm} className="space-y-4">
      {info && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">{info}</p>}
      <label className="block text-sm">Mã xác thực (6 số)<input className={inputClass} required inputMode="numeric" pattern="\d{6}" maxLength={6} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} disabled={busy} autoComplete="one-time-code" /></label>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      <div className="flex flex-wrap justify-between gap-3">
        <div className="flex gap-3"><button type="button" className={cancelClass} disabled={busy} onClick={() => { setStep('email'); setError(''); setInfo('') }}>Đổi địa chỉ</button><button type="button" className={cancelClass} disabled={busy} onClick={() => void send()}>Gửi lại mã</button></div>
        <button type="submit" className={primaryClass} disabled={busy}>{busy ? 'Đang xác nhận…' : 'Xác nhận'}</button>
      </div>
    </form>}
    {step === 'done' && <div className="space-y-4"><p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">Đã cập nhật email thành công.</p><div className="flex justify-end"><button type="button" className={primaryClass} onClick={onClose}>Đóng</button></div></div>}
  </Modal>
}

export function ForgotPasswordDialog({ onClose }: { onClose: () => void }) {
  const { user } = useAuth()
  const [step, setStep] = useState<'send' | 'code' | 'done'>('send')
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function send() {
    if (busy) return
    setBusy(true); setError('')
    try { await callAccountOtp({ action: 'password_request' }); setStep('code'); setCode('') }
    catch (e) { setError(errText(e)) } finally { setBusy(false) }
  }
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    if (password !== confirmation) { setError('Mật khẩu xác nhận chưa trùng nhau.'); return }
    setBusy(true); setError('')
    try { await callAccountOtp({ action: 'password_confirm', code, password }); setStep('done') }
    catch (e) { setError(errText(e)) } finally { setBusy(false) }
  }

  return <Modal title="Quên mật khẩu hiện tại" busy={busy} onClose={onClose}>
    {step === 'send' && <div className="space-y-4">
      {user?.email
        ? <p className="text-sm text-gray-600">Hệ thống sẽ gửi mã xác thực tới email <strong>{maskEmail(user.email)}</strong>. Nhập mã đó để đặt mật khẩu mới mà không cần mật khẩu cũ.</p>
        : <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Tài khoản chưa có email nên chưa nhận được mã. Hãy thêm email ở mục Email, hoặc nhờ chủ trọ đặt lại mật khẩu.</p>}
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      <div className="flex justify-end gap-3"><button type="button" className={cancelClass} disabled={busy} onClick={onClose}>Hủy</button>{user?.email && <button type="button" className={primaryClass} disabled={busy} onClick={() => void send()}>{busy ? 'Đang gửi…' : 'Gửi mã'}</button>}</div>
    </div>}
    {step === 'code' && <form onSubmit={submit} className="space-y-4">
      <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">Đã gửi mã tới {user?.email ? maskEmail(user.email) : 'email của bạn'}. Kiểm tra cả hộp thư rác.</p>
      <label className="block text-sm">Mã xác thực (6 số)<input className={inputClass} required inputMode="numeric" pattern="\d{6}" maxLength={6} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} disabled={busy} autoComplete="one-time-code" /></label>
      <label className="block text-sm">Mật khẩu mới<PasswordInput className={inputClass} required minLength={8} maxLength={72} value={password} onChange={e => setPassword(e.target.value)} disabled={busy} autoComplete="new-password" /></label>
      <label className="block text-sm">Xác nhận mật khẩu mới<PasswordInput className={inputClass} required minLength={8} maxLength={72} value={confirmation} onChange={e => setConfirmation(e.target.value)} disabled={busy} autoComplete="new-password" /></label>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      <div className="flex flex-wrap justify-between gap-3"><button type="button" className={cancelClass} disabled={busy} onClick={() => void send()}>Gửi lại mã</button><button type="submit" className={primaryClass} disabled={busy}>{busy ? 'Đang lưu…' : 'Đổi mật khẩu'}</button></div>
    </form>}
    {step === 'done' && <div className="space-y-4"><p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">Đã đổi mật khẩu thành công. Lần đăng nhập sau dùng mật khẩu mới.</p><div className="flex justify-end"><button type="button" className={primaryClass} onClick={onClose}>Đóng</button></div></div>}
  </Modal>
}