import PasswordInput from '../../components/PasswordInput'
import { useState, type FormEvent } from 'react'
import AccountAvatar from './AccountAvatar'
import { supabase } from '../../services/supabase'
import { useAuth } from './useAuth'
import { normalizePhone } from '../../utils/phone'
import '../dashboard/dashboard.css'
import './account.css'
import { ChangeEmailDialog, ForgotPasswordDialog } from './AccountDialogs'

const NHAN_VAI_TRO = {
  quan_tri: 'Quản trị hệ thống',
  chu_tro: 'Chủ trọ',
  quan_ly: 'Quản lý',
  nguoi_thue: 'Người thuê',
} as const

export default function AccountPage() {
  const { user, updateProfileName } = useAuth()
  const [savingProfile, setSavingProfile] = useState(false)
  const [profileResult, setProfileResult] = useState<{ error: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [dialog, setDialog] = useState<'email' | 'password' | null>(null)

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (savingProfile) return
    const name = String(new FormData(event.currentTarget).get('name') ?? '')
    setSavingProfile(true)
    setProfileResult(null)
    try {
      await updateProfileName(name)
      setProfileResult({ error: false, text: 'Đã cập nhật họ và tên.' })
    } catch (err) {
      setProfileResult({ error: true, text: err instanceof Error ? err.message : 'Không lưu được hồ sơ.' })
    } finally {
      setSavingProfile(false)
    }
  }

  async function change(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return
    const form = event.currentTarget; const data = new FormData(form)
    setError(''); setMessage('')
    const password = String(data.get('password'))
    if (password !== data.get('confirmation')) { setError('Mật khẩu xác nhận chưa trùng nhau.'); return }
    setBusy(true)
    try {
      const login = await supabase.auth.signInWithPassword({ phone: normalizePhone(user!.soDienThoai), password: String(data.get('current')) })
      if (login.error) throw new Error('Mật khẩu hiện tại không đúng.')
      const result = await supabase.auth.updateUser({ password })
      if (result.error) throw new Error('Không đổi được mật khẩu. Hãy chọn mật khẩu mới đủ mạnh và khác mật khẩu cũ.')
      form.reset(); setMessage('Đã đổi mật khẩu thành công.')
    } catch (e) { setError(e instanceof Error ? e.message : 'Không đổi được mật khẩu.') } finally { setBusy(false) }
  }

  return <main className="dashboard account-page tenant-mobile-page">
    <div className="dash-heading">
      <div>
        <p className="dash-eyebrow">SUNSILK / TÀI KHOẢN</p>
        <h1 className="tenant-mobile-title">Tài khoản của tôi</h1>
        <p>Quản lý thông tin cá nhân và bảo mật đăng nhập.</p>
      </div>
    </div>

    <div className="acc-grid">
      <aside className="dash-panel acc-profile" aria-label="Tóm tắt tài khoản">
      <AccountAvatar />        
      <h2 className="acc-name">{user?.hoTen}</h2>
        <span className="dash-badge">{user ? NHAN_VAI_TRO[user.vaiTro] : ''}</span>
        <dl className="acc-meta">
          <div><dt>Đăng nhập bằng</dt><dd>{user?.soDienThoai}</dd></div>
          <div><dt>Email</dt><dd>{user?.email ?? 'Chưa có'}</dd></div>
          <div><dt>Vai trò</dt><dd>{user ? NHAN_VAI_TRO[user.vaiTro] : ''}</dd></div>
        </dl>
      </aside>

      <div className="acc-forms">
        {user?.vaiTro === 'chu_tro' && (
          <form onSubmit={saveProfile} className="dash-panel acc-form">
            <div className="dash-panel-heading"><div><h2>Thông tin cá nhân</h2><p>Họ và tên hiển thị trong hệ thống.</p></div></div>
            <label className="acc-field">Họ và tên
              <input key={user.hoTen} name="name" defaultValue={user.hoTen} required maxLength={100} autoComplete="name" disabled={savingProfile} className="acc-input" />
            </label>
            <label className="acc-field">Số điện thoại đăng nhập
              <input value={user.soDienThoai} readOnly aria-readonly="true" className="acc-input" />
              <span className="acc-hint">Số điện thoại dùng để đăng nhập nên không thể tự thay đổi.</span>
            </label>
            {profileResult && <p role={profileResult.error ? 'alert' : 'status'} className={`acc-alert ${profileResult.error ? 'err' : 'ok'}`}>{profileResult.text}</p>}
            <div className="acc-actions"><button type="submit" disabled={savingProfile} className="dash-button primary">{savingProfile ? 'Đang lưu…' : 'Lưu thông tin'}</button></div>
          </form>
        )}

        <section className="dash-panel acc-form">
          <div className="dash-panel-heading"><div><h2>Email</h2></div></div>
          <p className="acc-field">{user?.email ?? 'Chưa có email'}</p>
          <div className="acc-actions"><button type="button" className="dash-button primary" onClick={() => setDialog('email')}>{user?.email ? 'Đổi email' : 'Thêm email'}</button></div>
        </section>
        <form onSubmit={change} className="dash-panel acc-form">
          <div className="dash-panel-heading"><div><h2>Đổi mật khẩu</h2><p>Dùng mật khẩu riêng, không trùng với tài khoản khác.</p></div></div>
          <label className="acc-field">Mật khẩu hiện tại
            <PasswordInput required className="acc-input" name="current" autoComplete="current-password" disabled={busy} />
          </label>
          <label className="acc-field">Mật khẩu mới
            <PasswordInput required minLength={8} maxLength={72} className="acc-input" name="password" autoComplete="new-password" aria-describedby="password-guidance" disabled={busy} />
            <span id="password-guidance" className="acc-hint">Từ 8–72 ký tự. Nên kết hợp chữ và số, tránh dùng số điện thoại hoặc ngày sinh.</span>
          </label>
          <label className="acc-field">Xác nhận mật khẩu mới
            <PasswordInput required minLength={8} maxLength={72} className="acc-input" name="confirmation" autoComplete="new-password" disabled={busy} />
          </label>
          <div><button type="button" className="dash-button" disabled={busy} onClick={() => setDialog('password')}>Quên mật khẩu hiện tại? Dùng mã OTP qua email</button></div>
          {error && <p role="alert" className="acc-alert err">{error}</p>}
          {message && <p role="status" className="acc-alert ok">{message}</p>}
          <div className="acc-actions"><button type="submit" disabled={busy} className="dash-button primary">{busy ? 'Đang lưu…' : 'Đổi mật khẩu'}</button></div>
        </form>
      </div>
    </div>

    {dialog === 'email' && <ChangeEmailDialog onClose={() => setDialog(null)} />}
    {dialog === 'password' && <ForgotPasswordDialog onClose={() => setDialog(null)} />}
  </main>
}