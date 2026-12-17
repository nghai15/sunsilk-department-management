import { Link, useLocation } from 'react-router-dom'

export function BillingNavigation() {
  const { pathname } = useLocation()
  const meterActive = pathname === '/billing/chi-so'
  const tabClass = (active: boolean) => `flex min-h-11 items-center justify-center rounded-lg px-2 py-2 text-center text-sm font-medium transition-colors sm:px-4 ${active ? 'bg-emerald-900 text-white' : 'text-gray-600 hover:bg-gray-100'}`

  return <nav className="flex flex-col items-start gap-2 px-4 py-3 sm:flex-row sm:flex-wrap sm:items-center sm:gap-5 sm:px-6" aria-label="Hóa đơn và thanh toán">
    <Link to="/" className="text-sm text-gray-600 hover:underline">← Tổng quan</Link>
    <div className="grid w-full grid-cols-2 gap-1 rounded-xl border border-gray-200 bg-white p-1 sm:inline-flex sm:w-auto">
      <Link to="/billing" className={tabClass(!meterActive)} aria-current={!meterActive ? 'location' : undefined}>Xem hóa đơn</Link>
      <Link to="/billing/chi-so" className={tabClass(meterActive)} aria-current={meterActive ? 'page' : undefined}>Ghi chỉ số công tơ</Link>
    </div>
  </nav>
}
