import { useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '../../services/supabase'
import { normalizePhone } from '../../utils/phone'
import type { NguoiDung, VaiTro } from '../../types'
import { AuthContext } from './AuthContext'

interface HangNguoiDung {
  id: string
  so_dien_thoai: string
  ho_ten: string
  cccd: string | null
  email: string | null
  vai_tro: VaiTro
  anh_dai_dien: string | null
  dang_hoat_dong: boolean
  tao_luc: string
}

function toNguoiDung(r: HangNguoiDung): NguoiDung {
  return {
    id: r.id,
    soDienThoai: r.so_dien_thoai,
    hoTen: r.ho_ten,
    cccd: r.cccd ?? undefined,
    email: r.email ?? undefined,
    vaiTro: r.vai_tro,
    anhDaiDien: r.anh_dai_dien ?? undefined,
    dangHoatDong: r.dang_hoat_dong,
    taoLuc: r.tao_luc,
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  // undefined = chưa biết có phiên đăng nhập hay không
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  const [user, setUser] = useState<NguoiDung | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  const userId = session === undefined ? undefined : (session?.user.id ?? null)

  useEffect(() => {
    if (userId === undefined) return
    if (userId === null) {
      setUser(null)
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    supabase
      .from('nguoi_dung')
      .select('*')
      .eq('id', userId)
      .single()
      .then(async ({ data, error: err }) => {
        if (cancelled) return
        if (err || !data) {
          setError('Không tải được hồ sơ người dùng.')
          await supabase.auth.signOut()
          return
        }
        const nd = toNguoiDung(data as HangNguoiDung)
        if (!nd.dangHoatDong) {
          setError('Tài khoản đã bị khóa. Vui lòng liên hệ chủ trọ.')
          await supabase.auth.signOut()
          return
        }
        setUser(nd)
        setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [userId])

  const signIn = async (phone: string, password: string) => {
    setError(null)
    const { error: err } = await supabase.auth.signInWithPassword({
      phone: normalizePhone(phone),
      password,
    })
    if (err) throw new Error('Số điện thoại hoặc mật khẩu không đúng.')

    const { error: revokeError } = await supabase.auth.signOut({ scope: 'others' })
    if (revokeError) {
      await supabase.auth.signOut({ scope: 'local' })
      throw new Error('Không thể đóng các phiên đăng nhập trước. Vui lòng thử lại.')
    }
  }

  const updateProfileName = async (name: string) => {
    if (user?.vaiTro !== 'chu_tro') throw new Error('Bạn không có quyền sửa hồ sơ này.')
    const hoTen = name.trim()
    if (!hoTen || hoTen.length > 100) throw new Error('Họ và tên phải có từ 1 đến 100 ký tự.')
    const { data, error } = await supabase.from('nguoi_dung').update({ ho_ten: hoTen }).eq('id', user.id).select('ho_ten').single()
    if (error) throw new Error('Không lưu được họ và tên. Vui lòng thử lại.')
    setUser(current => current?.id === user.id ? { ...current, hoTen: data.ho_ten } : current)
  }

  const updateProfilePhoto = async (path: string) => {
    if (!user) throw new Error('Vui lòng đăng nhập lại.')
    const { data, error } = await supabase.from('nguoi_dung').update({ anh_dai_dien: path }).eq('id', user.id).select('anh_dai_dien').single()
    if (error) throw error
    setUser(current => current?.id === user.id ? { ...current, anhDaiDien: data.anh_dai_dien ?? undefined } : current)
  }

  const updateProfileEmail = (email: string) => {
    setUser(current => current ? { ...current, email } : current)
  }
  
  const signOut = async () => {
    if ('serviceWorker' in navigator) {
      const registration = await navigator.serviceWorker.getRegistration()
      const subscription = await registration?.pushManager?.getSubscription()
      if (subscription) {
        const { error: pushError } = await supabase.from('dang_ky_push')
          .delete().eq('endpoint', subscription.endpoint).eq('nguoi_dung_id', user!.id)
        const unsubscribed = await subscription.unsubscribe()
        if (pushError && !unsubscribed) throw new Error('Chưa tắt được thông báo trên thiết bị. Kiểm tra kết nối rồi đăng xuất lại.')
      }
    }
    const { error: signOutError } = await supabase.auth.signOut()
    if (signOutError) throw signOutError
  }

  return (
    <AuthContext.Provider value={{ user, loading, error, signIn, signOut, updateProfileName, updateProfilePhoto, updateProfileEmail }}>
      {children}
    </AuthContext.Provider>
  )
}
