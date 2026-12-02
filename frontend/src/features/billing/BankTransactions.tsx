import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../services/supabase'
import { money } from './TenantBillingFlow'

type PaymentArea = { id: string; ten: string; thanh_toan_tu_dong: boolean; ma_bin_ngan_hang: string | null; so_tai_khoan: string | null; ten_tai_khoan: string | null }

type Transaction = { id: number; tai_khoan: string; noi_dung: string; so_tien: number; da_phan_bo: number; trang_thai: string; ghi_chu: string | null; tao_luc: string }
export function BankTransactions() {
  const [rows, setRows] = useState<Transaction[]>([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [revision, setRevision] = useState(0)
  const [page, setPage] = useState(0)
  const [filter, setFilter] = useState('can_doi_soat')
  const [areas, setAreas] = useState<PaymentArea[]>([])
  const [configError, setConfigError] = useState('')
  const [configLoading, setConfigLoading] = useState(true)
  useEffect(() => {
    let cancelled = false
    setConfigLoading(true)
    void supabase.from('khu_tro').select('id,ten,thanh_toan_tu_dong,ma_bin_ngan_hang,so_tai_khoan,ten_tai_khoan').order('ten').then(({ data, error }) => {
      if (cancelled) return
      setConfigError(error ? 'Chưa tải được cấu hình thanh toán.' : '')
      setAreas(data ?? [])
      setConfigLoading(false)
    })
    return () => { cancelled = true }
  }, [revision])
  useEffect(() => {
    let cancelled = false
    async function load() {
      setLoading(true); setError('')
      let query = supabase.from('giao_dich_ngan_hang').select('*').order('tao_luc', { ascending: false }).order('id').range(page * 20, page * 20 + 19)
      if (filter) query = query.eq('trang_thai', filter)
      const result = await query
      if (cancelled) return
      if (result.error) setError('Không tải được giao dịch ngân hàng. Hãy kiểm tra kết nối và cấu hình dữ liệu.')
      else setRows(result.data ?? [])
      setLoading(false)
    }
    void load()
    return () => { cancelled = true }
  }, [revision, page, filter])
  return <section className="meter-card"><h2>Thanh toán ngân hàng · SePay</h2><p className="my-3 text-sm text-gray-600">Khi kết nối SePay được cấu hình và bật cho khu trọ, tiền chuyển đúng tài khoản và mã hóa đơn được tự ghi nhận. Khoản dư hoặc không khớp được giữ lại để đối soát.</p>
    <div className="my-4 rounded-xl border border-emerald-100 bg-emerald-50 p-4">
      <h3 className="font-semibold">Cấu hình theo khu trọ</h3>
      {configLoading ? <p className="mt-2 text-sm">Đang tải cấu hình…</p> : configError ? <p role="alert">{configError}</p> : !areas.length ? <p className="mt-2 text-sm">Chưa có khu trọ.</p> : areas.map(area => {
        const hasBank = Boolean(area.ma_bin_ngan_hang && area.so_tai_khoan && area.ten_tai_khoan)
        return <div key={area.id} className="mt-3 flex flex-wrap justify-between gap-2 text-sm"><strong>{area.ten}</strong><span>{!hasBank ? 'Chưa đủ thông tin tài khoản nhận tiền' : area.thanh_toan_tu_dong ? 'Đã bật chế độ tự động' : 'Xác nhận thủ công · Chưa bật SePay'}</span></div>
      })}
      <p className="mt-3 text-sm text-gray-600">Trạng thái bật/tắt không xác nhận kết nối ngân hàng đang hoạt động. Chỉ bật tự động sau khi thử nhận giao dịch thành công.</p>
      <Link to="/khu-phong" className="mt-3 inline-block text-sm text-emerald-900 underline">Cài đặt tài khoản nhận tiền tại Khu & phòng</Link>
    </div>
    <div className="my-4 flex gap-4"><label className="text-sm">Trạng thái <select className="rounded-lg border bg-white p-2" value={filter} onChange={e => { setFilter(e.target.value); setPage(0) }}><option value="can_doi_soat">Cần đối soát</option><option value="da_khop">Đã tự khớp hóa đơn</option><option value="da_xu_ly">Đã xử lý đối soát</option><option value="">Tất cả giao dịch</option></select></label><button className="underline" onClick={() => setRevision(n => n + 1)}>Làm mới</button></div>
    {error && <p role="alert">{error}</p>}{loading ? <p>Đang tải…</p> : !error && <>{!rows.length && <p>{filter === 'can_doi_soat' ? 'Không có khoản cần đối soát. Chọn Tất cả giao dịch để xem tiền đã ghi nhận.' : 'Chưa có giao dịch trong danh sách này. Giao dịch sẽ xuất hiện sau khi hệ thống nhận dữ liệu từ SePay.'}</p>}{rows.map(row => <TransactionCard key={`${row.id}-${revision}`} row={row} onSaved={() => setRevision(n => n + 1)} />)}<div className="mt-4 flex gap-4"><button disabled={page === 0} onClick={() => setPage(n => n - 1)}>← Trước</button><span>Trang {page + 1}</span><button disabled={rows.length < 20} onClick={() => setPage(n => n + 1)}>Sau →</button></div></>}
  </section>
}
function TransactionCard({ row, onSaved }: { row: Transaction; onSaved: () => void }) {
  const [code, setCode] = useState('')
  const [note, setNote] = useState('')
  const [close, setClose] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  return <article className="my-4 rounded-xl border p-4"><div className="flex flex-wrap justify-between gap-2"><strong>{money(Number(row.so_tien))}</strong><span>{row.trang_thai === 'da_khop' ? 'Đã khớp hóa đơn' : row.trang_thai === 'da_xu_ly' ? 'Đã xử lý đối soát' : 'Cần đối soát'}</span></div><p className="my-2 break-all text-sm">{row.noi_dung}</p><p className="text-sm text-gray-600">SePay #{row.id} · Tài khoản {row.tai_khoan} · {new Date(row.tao_luc).toLocaleString('vi-VN')}</p><p className="my-2 text-sm">Đã ghi vào hóa đơn: {money(Number(row.da_phan_bo))} · Chưa phân bổ: {money(Number(row.so_tien) - Number(row.da_phan_bo))}</p>{row.ghi_chu && <p className="text-sm">Ghi chú xử lý: {row.ghi_chu}</p>}
    {row.trang_thai === 'can_doi_soat' && <details><summary className="cursor-pointer text-emerald-900">Xử lý giao dịch</summary><form className="mt-3 space-y-3" onSubmit={async e => {
      e.preventDefault(); if (busy) return
      setBusy(true); setError('')
      try {
        const result = await supabase.rpc('doi_soat_giao_dich', { p_id: row.id, p_ma: code.trim().toUpperCase(), p_ghi_chu: note.trim(), p_dong: close })
        if (result.error) throw result.error
        onSaved()
      } catch (err) { setError(err instanceof Error ? err.message : 'Không xử lý được. Kiểm tra mã hóa đơn, khoản dư và quyền truy cập.') }
      finally { setBusy(false) }
    }}><label className="block text-sm"><input type="checkbox" checked={close} disabled={busy} onChange={e => setClose(e.target.checked)} /> Đã xử lý khoản này bên ngoài (ví dụ đã hoàn tiền), không ghi thêm vào hóa đơn</label>{!close && <label className="block text-sm">Mã thanh toán của hóa đơn<input required pattern="[Ss][Ss][a-fA-F0-9]{32}" className="mt-1 block w-full rounded-lg border p-2" value={code} onChange={e => setCode(e.target.value)} disabled={busy} placeholder="SS…" /></label>}<label className="block text-sm">Lý do / thông tin đối soát<textarea required maxLength={1000} className="mt-1 block w-full rounded-lg border p-2" value={note} onChange={e => setNote(e.target.value)} disabled={busy} /></label>{error && <p role="alert" className="text-red-700">{error}</p>}<button disabled={busy || !note.trim()} className="rounded-lg bg-emerald-900 px-4 py-2 text-white disabled:opacity-50">{busy ? 'Đang xử lý…' : close ? 'Lưu kết quả đối soát' : 'Ghi nhận vào hóa đơn'}</button></form></details>}
  </article>
}
