import { useEffect, useState } from 'react'
import { supabase } from '../../services/supabase'
import { money } from './TenantBillingFlow'

type Transaction = { id: number; tai_khoan: string; noi_dung: string; so_tien: number; da_phan_bo: number; trang_thai: string; ghi_chu: string | null; tao_luc: string }
export function BankTransactions() {
  const [rows, setRows] = useState<Transaction[]>([]); const [error, setError] = useState(''); const [loading, setLoading] = useState(true); const [revision, setRevision] = useState(0); const [page, setPage] = useState(0)
  useEffect(() => {
    let cancelled = false
    async function load() {
      setLoading(true); setError('')
      const query = supabase.from('giao_dich_ngan_hang').select('*').eq('trang_thai', 'can_doi_soat').order('tao_luc', { ascending: false }).order('id').range(page * 20, page * 20 + 19)
      const result = await query
      if (cancelled) return
      if (result.error) setError('Không tải được giao dịch ngân hàng. Hãy kiểm tra kết nối và cấu hình dữ liệu.')
      else setRows(result.data ?? [])
      setLoading(false)
    }
    void load()
    return () => { cancelled = true }
  }, [revision, page])
  return <section className="meter-card">
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div><p className="eyebrow">SEPAY</p><h2>Thanh toán tự động</h2><p className="mt-2 text-sm text-gray-600">Giao dịch đúng mã hóa đơn sẽ tự động cập nhật trạng thái và gửi thông báo cho người thuê.</p></div>
      <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">Đang kết nối</span> </div>
    <div className="my-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-100 bg-emerald-50 p-4">
      <div><strong className="text-sm">Chỉ cần xử lý ngoại lệ</strong><p className="mt-1 text-xs text-gray-600">Khoản sai mã, thiếu tiền hoặc chuyển dư sẽ xuất hiện bên dưới.</p></div>
      <button className="text-sm font-medium text-emerald-900 underline" onClick={() => setRevision(value => value + 1)}>Làm mới</button></div>
    {error && <p role="alert">{error}</p>}
    {loading ? <p>Đang tải…</p> : !error && <>
      {!rows.length && <p>Chưa có giao dịch ngoại lệ.</p>}
      {rows.map(row => <TransactionCard key={`${row.id}-${revision}`} row={row} onSaved={() => setRevision(value => value + 1)} />)}
      <div className="mt-4 flex gap-4"><button disabled={page === 0} onClick={() => setPage(value => value - 1)}>← Trước</button><span>Trang {page + 1}</span><button disabled={rows.length < 20} onClick={() => setPage(value => value + 1)}>Sau →</button></div> </>}</section>
}
function TransactionCard({ row, onSaved }: { row: Transaction; onSaved: () => void }) {
  const [code, setCode] = useState(''); const [note, setNote] = useState(''); const [close, setClose] = useState(false); const [busy, setBusy] = useState(false); const [error, setError] = useState('')
  return <article className="my-4 rounded-xl border p-4">
    <div className="flex flex-wrap justify-between gap-2"><strong>{money(Number(row.so_tien))}</strong><span>Cần xử lý ngoại lệ</span></div>
    <p className="my-2 break-all text-sm">{row.noi_dung}</p>
    <p className="text-sm text-gray-600">SePay #{row.id} · Tài khoản {row.tai_khoan} · {new Date(row.tao_luc).toLocaleString('vi-VN')}</p>
    <p className="my-2 text-sm">Đã ghi vào hóa đơn: {money(Number(row.da_phan_bo))} · Chưa phân bổ: {money(Number(row.so_tien) - Number(row.da_phan_bo))}</p>
    {row.ghi_chu && <p className="text-sm">Ghi chú xử lý: {row.ghi_chu}</p>}
    <details>
      <summary className="cursor-pointer text-emerald-900">Xử lý giao dịch</summary>
      <form className="mt-3 space-y-3" onSubmit={async event => {
        event.preventDefault(); if (busy) return
        setBusy(true); setError('')
        try {
          const result = await supabase.rpc('doi_soat_giao_dich', { p_id: row.id, p_ma: code.trim().toUpperCase(), p_ghi_chu: note.trim(), p_dong: close })
          if (result.error) throw result.error
          onSaved()
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Không xử lý được giao dịch.')
        } finally {
          setBusy(false)
        }
      }}>
        <label className="block text-sm"><input type="checkbox" checked={close} disabled={busy} onChange={event => setClose(event.target.checked)} /> Đã xử lý khoản này bên ngoài, không ghi thêm vào hóa đơn</label>
        {!close && <label className="block text-sm">Mã thanh toán của hóa đơn<input required pattern="[Ss][Ss][a-fA-F0-9]{32}" className="mt-1 block w-full rounded-lg border p-2" value={code} onChange={event => setCode(event.target.value)} disabled={busy} placeholder="SS…" /></label>}
        <label className="block text-sm">Lý do / thông tin đối soát<textarea required maxLength={1000} className="mt-1 block w-full rounded-lg border p-2" value={note} onChange={event => setNote(event.target.value)} disabled={busy} /></label>
        {error && <p role="alert" className="text-red-700">{error}</p>}
        <button disabled={busy || !note.trim()} className="rounded-lg bg-emerald-900 px-4 py-2 text-white disabled:opacity-50">{busy ? 'Đang xử lý…' : close ? 'Lưu kết quả xử lý' : 'Ghi nhận vào hóa đơn'}</button>
      </form>
    </details>
  </article>
}