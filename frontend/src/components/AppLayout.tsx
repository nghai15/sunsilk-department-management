import { ProfileSummary } from './ProfileSummary'
import { supabase } from '../services/supabase'
import { ContractExpiryNotice } from '../features/contracts/ContractExpiryNotice'

import { Fragment, useEffect, useRef, useState } from 'react'
import { Link, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../features/auth/useAuth'
import { InstallPrompt } from './InstallPrompt'
import { MeterReviewNotice } from '../features/billing/MeterReviewNotice'
import { messagesReadEvent } from '../features/messages/messageRead'

const NHAN_VAI_TRO = {
  quan_tri: 'Quản trị hệ thống',
  chu_tro: 'Chủ trọ',
  quan_ly: 'Quản lý',
  nguoi_thue: 'Người thuê',
} as const

export function AppLayout({ wide = false }: { wide?: boolean }) {
  const { user, signOut } = useAuth()
  useEffect(() => {
    if (user?.vaiTro !== 'nguoi_thue') return
    const check = () => { if (navigator.onLine) void supabase.rpc('nhac_cong_to_cua_toi') }
    check(); const timer = setInterval(check, 15 * 60 * 1000)
    window.addEventListener('focus', check)
    return () => { clearInterval(timer); window.removeEventListener('focus', check) }
  }, [user?.id, user?.vaiTro])
  const logoutDialog = useRef<HTMLDialogElement>(null)
  const [signingOut, setSigningOut] = useState(false)
  const [logoutError, setLogoutError] = useState('')
  async function confirmLogout() {
    if (signingOut) return
    setSigningOut(true)
    setLogoutError('')
    try {
      await signOut()
      logoutDialog.current?.close()
    } catch {
      setLogoutError('Không thể đăng xuất. Vui lòng thử lại.')
    } finally {
      setSigningOut(false)
    }
  }
  const location = useLocation()
  const { pathname } = location
  const [unread, setUnread] = useState<{ userId: string; count: number } | null>(null)
  const [roomUnread, setRoomUnread] = useState<{ userId: string; count: number } | null>(null)
  const [noticePopup, setNoticePopup] = useState(0)
  const [roomPopup, setRoomPopup] = useState(0)
  const [messageDestination, setMessageDestination] = useState('/tin-nhan')
  const [roomDestination, setRoomDestination] = useState('/tin-nhan')
  const hasUnreadNotifications = (unread?.userId === user?.id && (unread?.count ?? 0) > 0)
    || (roomUnread?.userId === user?.id && (roomUnread?.count ?? 0) > 0)
  useEffect(() => {
    if (!user?.id) return
    const { id: userId } = user
    let cancelled = false
    let live = false
    let tick = 0
    let request = 0
    const loadUnread = async () => {
      const currentRequest = ++request
      const [messages, rooms, latestMessage] = await Promise.all([
        supabase.rpc('so_tin_nhan_chua_doc'),
        user.vaiTro === 'chu_tro'
          ? supabase.rpc('thong_bao_cua_phong', {}, { count: 'exact' })
            .order('tao_luc', { ascending: false }).order('id', { ascending: false }).limit(1)
          : null,
        supabase.from('thong_bao').select('duong_dan').eq('nguoi_nhan_id', userId)
          .is('doc_luc', null).contains('du_lieu', { tin_nhan: true })
          .order('tao_luc', { ascending: false }).order('id', { ascending: false }).limit(1),
      ])
      if (cancelled || currentRequest !== request) return
      function announce(count: number, topic: string, setPopup: typeof setNoticePopup) {
        const key = `sunsilk-bao-${topic}:${userId}`
        let announced = 0
        try { announced = Number(sessionStorage.getItem(key)) || 0 } catch { /* không dùng được bộ nhớ phiên */ }
        if (count > announced) setPopup(count)
        else setPopup(current => Math.min(current, count))
        if (count !== announced) {
          try { sessionStorage.setItem(key, String(count)) } catch { /* bỏ qua */ }
        }
      }
      if (!messages.error && messages.data !== null) {
        const count = Number(messages.data)
        const path = latestMessage.data?.[0]?.duong_dan
        setMessageDestination(path?.startsWith('/tin-nhan?') ? path : '/tin-nhan')
        setUnread({ userId: user.id, count })
        announce(count, 'tin-nhan', setNoticePopup)
      }
      if (rooms && !rooms.error && rooms.count !== null) {
        const path: string | null | undefined = rooms.data?.[0]?.duong_dan
        setRoomDestination(path?.startsWith('/issue-management/') ? path + '#lich-su-su-co'
          : path?.startsWith('/') && !path.startsWith('//') ? path : '/tin-nhan')
        setRoomUnread({ userId: user.id, count: rooms.count })
        announce(rooms.count, 'thong-bao-phong', setRoomPopup)
      }
    }
    void loadUnread()
    const channel = supabase.channel(`app-notifications-${user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'thong_bao', filter: `nguoi_nhan_id=eq.${user.id}` }, () => { void loadUnread() })
      .subscribe(status => {
        live = status === 'SUBSCRIBED'
        if (live) void loadUnread()
      })
    // Realtime lỗi thì kiểm tra mỗi 5 giây; realtime ổn thì chỉ kiểm tra bù mỗi 30 giây
    const timer = window.setInterval(() => {
      tick += 1
      if (!live || tick % 6 === 0) void loadUnread()
    }, 5000)
    const onFocus = () => { void loadUnread() }
    window.addEventListener('focus', onFocus)
    window.addEventListener(messagesReadEvent, onFocus)
    document.addEventListener('visibilitychange', onFocus)
    return () => {
      cancelled = true
      window.clearInterval(timer)
      window.removeEventListener('focus', onFocus)
      window.removeEventListener(messagesReadEvent, onFocus)
      document.removeEventListener('visibilitychange', onFocus)
      void supabase.removeChannel(channel)
    }
  }, [user?.id, user?.vaiTro])
  useEffect(() => {
    if (!noticePopup && !roomPopup) return
    const timer = window.setTimeout(() => {
      setNoticePopup(0)
      setRoomPopup(0)
    }, 10000)
    return () => window.clearTimeout(timer)
  }, [noticePopup, roomPopup])
  const [menuOpen, setMenuOpen] = useState(false)
  const [menuLocation, setMenuLocation] = useState(location)
  if (menuLocation !== location) {
    setMenuLocation(location)
    setMenuOpen(false)
  }
  const menuButton = useRef<HTMLButtonElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!menuOpen) return
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setMenuOpen(false) }
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKey)
    closeButton.current?.focus()
    const button = menuButton.current
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = previousOverflow
      button?.focus()
    }
  }, [menuOpen])
  const staff = user?.vaiTro !== 'nguoi_thue'
  const admin = user?.vaiTro === 'chu_tro' || user?.vaiTro === 'quan_tri'
  const linkGroups = [
    { id: 'operations', links: [['/', 'Tổng quan'], ...(staff ? [['/khu-phong', 'Khu & phòng']] : []), ['/hop-dong', 'Hợp đồng'], ['/billing', 'Hóa đơn & thanh toán'], ...(admin ? [['/nguoi-thue', 'Người thuê']] : []), [staff ? '/issue-management' : '/issues', 'Sự cố']] },
    ...(admin ? [{ id: 'staff', links: [['/nhan-su', 'Nhân sự']] }] : []),
    { id: 'account', links: [['/tin-nhan', 'Tin nhắn'], ['/tai-khoan', 'Tài khoản']] },
  ]
  const drawerLinkClass = (active: boolean) => `flex min-h-11 items-center rounded-lg px-4 py-2 text-base ${active ? 'bg-emerald-900 font-medium text-white' : 'text-gray-800 hover:bg-emerald-50'}`

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="sticky top-0 z-30 flex items-center gap-3 bg-white px-4 py-3 shadow-sm">
        <button
          ref={menuButton}
          type="button"
          aria-label="Mở menu"
          aria-expanded={menuOpen}
          aria-controls="menu-chinh"
          onClick={() => setMenuOpen(true)}
          className="flex h-11 w-11 shrink-0 flex-col items-center justify-center gap-[5px] rounded-lg border border-gray-200 hover:bg-gray-50"
        >
          <span aria-hidden="true" className="h-0.5 w-5 rounded bg-emerald-900" />
          <span aria-hidden="true" className="h-0.5 w-5 rounded bg-emerald-900" />
          <span aria-hidden="true" className="h-0.5 w-5 rounded bg-emerald-900" />
        </button>
        <Link to="/" onClick={() => setMenuOpen(false)} aria-label="Sunsilk — Về Dashboard" title="Về Dashboard" className="sunsilk-brand focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-700">
          <img src="/sunsilk-mark.svg" alt="" width="56" height="56" className="sunsilk-brand-mark" />
          <span className="sunsilk-brand-copy"><span className="sunsilk-brand-name">SUNSILK</span><span className="sunsilk-brand-description">QUẢN LÝ NHÀ TRỌ</span></span>
        </Link>
        <div className="ml-auto flex min-w-0 items-center gap-2 sm:gap-3">
         <Link to="/tin-nhan" aria-label={hasUnreadNotifications ? 'Tin nhắn, có thông báo chưa đọc' : 'Tin nhắn'} aria-current={pathname === '/tin-nhan' ? 'page' : undefined} className={`relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${pathname === '/tin-nhan' ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-gray-200 text-emerald-900 hover:bg-emerald-50'}`}>
          <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H5l1.6-3.1A7.5 7.5 0 1 1 20 11.5Z" /><path d="M9 11.5h7" /></svg>
          {hasUnreadNotifications && <span aria-hidden="true" className="absolute right-1 top-1 h-2.5 w-2.5 rounded-full bg-red-500 ring-2 ring-white" />}
         </Link>
            {(noticePopup > 0 || roomPopup > 0) && (
            <div role="status" className="fixed right-4 top-[88px] z-50 w-72 max-w-[calc(100vw-2rem)] rounded-xl border border-emerald-100 bg-white p-4 shadow-lg">
              {noticePopup > 0 && <p className="text-sm font-semibold text-emerald-950">Bạn có {noticePopup} tin nhắn mới</p>}
              {roomPopup > 0 && <p className="text-sm font-semibold text-emerald-950">Bạn có {roomPopup} thông báo mới từ phòng</p>}
              <p className="mt-1 text-xs text-gray-600">Nhấn để xem nội dung chi tiết.</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {noticePopup > 0 && <Link to={messageDestination} onClick={() => setNoticePopup(0)} className="rounded-lg bg-emerald-900 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800">Mở tin nhắn</Link>}
                {roomPopup > 0 && <Link to={roomDestination} onClick={() => setRoomPopup(0)} className="rounded-lg bg-emerald-900 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800">{roomDestination.endsWith('#lich-su-su-co') ? 'Lịch sử sự cố' : 'Xem thông báo'}</Link>}
                <button type="button" onClick={() => { setNoticePopup(0); setRoomPopup(0) }} className="rounded-lg border border-gray-200 px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50">Để sau</button>
              </div>
            </div>
          )}
          <div className="min-w-0"><ProfileSummary roleLabel={user ? NHAN_VAI_TRO[user.vaiTro] : ''} onLogout={() => { setLogoutError(''); logoutDialog.current?.showModal() }} /></div>
        </div>
      </header>

      {menuOpen && (
        <div className="fixed inset-0 z-40">
          <div className="absolute inset-0 bg-black/40" aria-hidden="true" onClick={() => setMenuOpen(false)} />
          <aside
            id="menu-chinh"
            role="dialog"
            aria-modal="true"
            aria-label="Menu chính"
            className="drawer-in absolute inset-y-0 left-0 flex w-[min(20rem,85vw)] flex-col bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b px-4 py-3">
              <div className="min-w-0">
                <p className="truncate font-semibold leading-tight">{user?.hoTen}</p>
                <p className="text-xs text-gray-500">{user && NHAN_VAI_TRO[user.vaiTro]}</p>
              </div>
              <button
                ref={closeButton}
                type="button"
                aria-label="Đóng menu"
                onClick={() => setMenuOpen(false)}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-gray-200 text-xl leading-none hover:bg-gray-50"
              >
                <span aria-hidden="true">×</span>
              </button>
            </div>

            <nav aria-label="Điều hướng chính" className="flex-1 space-y-0.5 overflow-y-auto px-3 py-2">
              {linkGroups.map(({ id, links }, index) => <Fragment key={id}>
                {index > 0 && <hr className="my-2 border-gray-200" />}
                {links.map(([to, label]) => {
                  const active = pathname === to || pathname.startsWith(`${to}/`)
                  return <Link key={to} to={to} onClick={() => setMenuOpen(false)} aria-current={active ? 'page' : undefined} className={drawerLinkClass(active)}>{label}</Link>
                })}
              </Fragment>)}
              <InstallPrompt className={`${drawerLinkClass(false)} w-full gap-2 text-left`} />
            </nav>

            <div className="border-t border-gray-200 px-3 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
              <button
                type="button"
                onClick={() => { setMenuOpen(false); setLogoutError(''); logoutDialog.current?.showModal() }}
                className="min-h-11 w-full rounded-lg border px-4 py-2 text-base"
              >
                Đăng xuất
              </button>
            </div>
          </aside>
        </div>
      )}
      <dialog ref={logoutDialog} aria-labelledby="logout-title" aria-describedby="logout-description"
        className="m-auto w-[calc(100%-32px)] max-w-sm rounded-2xl border-0 bg-white p-6 text-gray-900 shadow-2xl backdrop:bg-black/40 backdrop:backdrop-blur-sm"
        onCancel={event => { if (signingOut) event.preventDefault() }}
        onClick={event => { if (!signingOut && event.target === event.currentTarget) {
          const bounds = event.currentTarget.getBoundingClientRect()
          if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) logoutDialog.current?.close()
        } }}>
        <h2 id="logout-title" className="text-lg font-semibold">Xác nhận đăng xuất</h2>
        <p id="logout-description" className="mt-2 text-sm text-gray-600">Bạn có chắc muốn đăng xuất khỏi tài khoản?</p>
        {logoutError && <p role="alert" className="mt-3 text-sm text-red-700">{logoutError}</p>}
        <div className="mt-6 flex justify-end gap-3">
          <button autoFocus type="button" disabled={signingOut} onClick={() => logoutDialog.current?.close()} className="rounded-lg border border-gray-300 px-4 py-2 text-sm disabled:opacity-50">Hủy</button>
          <button type="button" disabled={signingOut} onClick={confirmLogout} className="rounded-lg bg-emerald-900 px-4 py-2 text-sm text-white disabled:opacity-50">{signingOut ? 'Đang đăng xuất…' : 'Đăng xuất'}</button>
        </div>
      </dialog>

      <div className={wide ? 'max-w-6xl mx-auto' : 'p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto'}>
        {user?.vaiTro === 'nguoi_thue' && <MeterReviewNotice userId={user.id} />}
        {user?.vaiTro === 'nguoi_thue' && <ContractExpiryNotice userId={user.id} />}
        <Outlet />
      </div>
    </div>
  )
}
