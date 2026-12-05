import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { supabase } from '../../services/supabase'
import { money } from './TenantBillingFlow'

interface CashRow {
  id: string; so_tien: number; trang_thai: string; so_bien_lai: string | null; ngay_thu: string | null
  ghi_chu: string | null; ly_do_tu_choi: string | null; bao_sai_luc: string | null; ly_do_bao_sai: string | null
}
const field = 'rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm'
const button = 'rounded-lg bg-emerald-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50'
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' })
const dateText = (iso: string | null) => iso ? new Date(`${iso}T00:00:00`).toLocaleDateString('vi-VN') : ''

export function CashCollect({ billId, total, paid, issued, onSaved }: { billId: string; total: number; paid: number; issued: boolean; onSaved: () => void }) {
  const remaining = Math.max(0, total - paid)
  const [rows, setRows] = useState<CashRow[]>([])
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(today())
  const [note, setNote] = useState('')
  const [cancelId, setCancelId] = useState('')
  const [cancelReason, setCancelReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [confirmValue, setConfirmValue] = useState<number | null>(null)

  const load = useCallback(async () => {
    const result = await supabase.from('thanh_toan')
      .select('id,so_tien,trang_thai,so_bien_lai,ngay_thu,ghi_chu,ly_do_tu_choi,bao_sai_luc,ly_do_bao_sai')
      .eq('hoa_don_id', billId).eq('phuong_thuc', 'tien_mat').order('tao_luc', { ascending: false })
    if (!result.error) setRows(result.data as unknown as CashRow[])
  }, [billId])
  useEffect(() => { void load() }, [load])

  function collect(event: FormEvent) {
  event.preventDefault()
  if (busy) return
  const value = Number(amount)
  if (!Number.isInteger(value) || value <= 0) { setError('Nhập số tiền là số nguyên dương.'); return }
  if (value > remaining) { setError(`Số tiền vượt quá số còn phải thu (${money(remaining)}).`); return }
  setError('')
  setConfirmValue(value)
}

async function submitCollect() {
  if (busy || confirmValue === null) return
  setBusy(true); setError('')
  const result = await supabase.rpc('thu_tien_mat', { p_hoa_don_id: billId, p_so_tien: confirmValue, p_ngay: date, p_ghi_chu: note })
  setBusy(false)
  setConfirmValue(null)
  if (result.error) { setError(result.error.message); return }
  setAmount(''); setNote('')
  await load()
  onSaved()
}

  async function cancel(id: string) {
    if (busy) return
    if (cancelReason.trim().length < 5) { setError('Nhập lý do hủy (ít nhất 5 ký tự).'); return }
    setBusy(true); setError('')
    const result = await supabase.rpc('huy_thu_tien_mat', { p_id: id, p_ly_do: cancelReason.trim() })
    setBusy(false)
    if (result.error) { setError(result.error.message); return }
    setCancelId(''); setCancelReason('')
    await load()
    onSaved()
  }

  return <section className="my-6 rounded-xl border border-gray-200 p-4" aria-label="Thu tiền mặt">
    <h3 className="font-semibold">Thu tiền mặt</h3>
    {!issued ? <p className="mt-2 text-sm text-gray-500">Chỉ thu tiền khi hóa đơn đã được phát hành.</p>
      : remaining <= 0 ? <p className="mt-2 text-sm text-gray-500">Hóa đơn đã thu đủ.</p>
      : <form onSubmit={collect} className="mt-3 grid gap-3 sm:grid-cols-3">
        <label className="text-xs">Số tiền (₫)
          <input className={`${field} mt-1 block w-full`} type="number" min={1} max={remaining} step={1} required value={amount} disabled={busy} placeholder={String(remaining)} onChange={e => setAmount(e.target.value)} />
          <button type="button" className="bill-link mt-1 text-xs" onClick={() => setAmount(String(remaining))}>Thu đủ {money(remaining)}</button>
        </label>
        <label className="text-xs">Ngày thu
          <input className={`${field} mt-1 block w-full`} type="date" required max={today()} value={date} disabled={busy} onChange={e => setDate(e.target.value)} />
        </label>
        <label className="text-xs">Ghi chú (không bắt buộc)
          <input className={`${field} mt-1 block w-full`} maxLength={200} value={note} disabled={busy} onChange={e => setNote(e.target.value)} />
        </label>
        <p className="text-xs text-gray-500 sm:col-span-3">Còn phải thu: <strong>{money(remaining)}</strong>. Người thuê sẽ nhận thông báo và có 7 ngày để báo sai.</p>
        <div className="sm:col-span-3"><button className={button} disabled={busy || !amount}>{busy ? 'Đang ghi nhận…' : 'Ghi nhận đã thu'}</button></div>
      </form>}
    {error && <p role="alert" className="bill-error mt-3">{error}</p>}
    {rows.map(r => <div key={r.id} className="mt-3 rounded-lg border p-3 text-sm">
      <div className="flex flex-wrap justify-between gap-2">
        <strong>{money(Number(r.so_tien))}</strong>
        <span className={r.trang_thai === 'da_duyet' ? 'text-emerald-800' : 'text-gray-500'}>{r.trang_thai === 'da_duyet' ? 'Đã ghi nhận' : 'Đã hủy'}</span>
      </div>
      <p className="text-xs text-gray-500">{r.so_bien_lai} · Ngày thu {dateText(r.ngay_thu)}{r.ghi_chu ? ` · ${r.ghi_chu}` : ''}</p>
      {r.trang_thai === 'tu_choi' && r.ly_do_tu_choi && <p className="mt-1 text-xs text-gray-500">{r.ly_do_tu_choi}</p>}
      {r.bao_sai_luc && r.trang_thai === 'da_duyet' && <p role="alert" className="mt-2 rounded bg-amber-50 p-2 text-xs text-amber-900">Người thuê báo sai lúc {new Date(r.bao_sai_luc).toLocaleString('vi-VN')}: {r.ly_do_bao_sai}</p>}
      {r.trang_thai === 'da_duyet' && (cancelId === r.id
        ? <div className="mt-3 grid gap-2">
          <input className={`${field} block w-full`} placeholder="Lý do hủy khoản thu" value={cancelReason} disabled={busy} onChange={e => setCancelReason(e.target.value)} />
          <div className="flex gap-3"><button type="button" className={button} disabled={busy} onClick={() => void cancel(r.id)}>Xác nhận hủy</button><button type="button" className="bill-link text-sm" onClick={() => { setCancelId(''); setCancelReason('') }}>Không hủy</button></div>
        </div>
        : <button type="button" className="bill-link mt-2 text-xs" onClick={() => setCancelId(r.id)}>Hủy khoản thu này</button>)}
    </div>)}
    {confirmValue !== null && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => !busy && setConfirmValue(null)}>
  <div role="dialog" aria-modal="true" aria-label="Xác nhận thu tiền mặt" className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl" onClick={e => e.stopPropagation()}>
    <h4 className="text-base font-semibold">Xác nhận đã thu tiền mặt</h4>
    <p className="mt-3 text-3xl font-bold text-emerald-900">{money(confirmValue)}</p>
    <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
      <dt className="text-gray-500">Ngày thu</dt><dd>{dateText(date)}</dd>
      {note.trim() && <><dt className="text-gray-500">Ghi chú</dt><dd>{note}</dd></>}
      <dt className="text-gray-500">Còn lại</dt><dd>{money(remaining - confirmValue)}</dd>
    </dl>
    <p className="mt-3 text-xs text-gray-500">Người thuê sẽ nhận thông báo và có 7 ngày để báo sai.</p>
    <div className="mt-5 flex justify-end gap-3">
      <button type="button" className="rounded-lg border border-gray-300 px-4 py-2 text-sm" disabled={busy} onClick={() => setConfirmValue(null)}>Hủy</button>
      <button type="button" className={button} disabled={busy} onClick={() => void submitCollect()}>{busy ? 'Đang ghi nhận…' : 'Xác nhận'}</button>
    </div>
  </div>
</div>}
 </section>
}