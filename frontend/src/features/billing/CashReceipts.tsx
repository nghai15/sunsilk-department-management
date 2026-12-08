import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../services/supabase'

interface Row { id: string; so_tien: number; trang_thai: string; so_bien_lai: string | null; ngay_thu: string | null; duyet_luc: string | null; bao_sai_luc: string | null }
const vnd = (value: number) => new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(value)
const DAY = 24 * 60 * 60 * 1000

export function CashReceipts({ billId }: { billId: string }) {
  const [rows, setRows] = useState<Row[]>([])
  const [reportId, setReportId] = useState('')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    const result = await supabase.from('thanh_toan')
      .select('id,so_tien,trang_thai,so_bien_lai,ngay_thu,duyet_luc,bao_sai_luc')
      .eq('hoa_don_id', billId).eq('phuong_thuc', 'tien_mat').order('tao_luc', { ascending: false })
    if (!result.error) setRows(result.data as unknown as Row[])
  }, [billId])
  useEffect(() => { void load() }, [load])

  async function report(id: string) {
    if (busy) return
    if (reason.trim().length < 5) { setError('Hãy mô tả vì sao thông tin chưa đúng (ít nhất 5 ký tự).'); return }
    setBusy(true); setError('')
    const result = await supabase.rpc('bao_sai_thu_tien_mat', { p_id: id, p_ly_do: reason.trim() })
    setBusy(false)
    if (result.error) { setError(result.error.message); return }
    setReportId(''); setReason('')
    await load()
  }

  if (!rows.length) return null
  return <section className="px-7 pb-5" aria-label="Thanh toán tiền mặt">
    <h3 className="text-sm font-semibold">Thanh toán tiền mặt</h3>
    {rows.map(r => {
      const canReport = r.trang_thai === 'da_duyet' && !r.bao_sai_luc && r.duyet_luc !== null && Date.now() - new Date(r.duyet_luc).getTime() < 7 * DAY
      return <div key={r.id} className="mt-3 rounded-lg border border-gray-200 p-3 text-sm">
        <div className="flex flex-wrap justify-between gap-2"><strong>{vnd(Number(r.so_tien))}</strong><span className="text-xs text-gray-500">{r.trang_thai === 'da_duyet' ? 'Đã ghi nhận' : 'Đã hủy'}</span></div>
        <p className="text-xs text-gray-500">Biên lai {r.so_bien_lai} · Ngày thu {r.ngay_thu ? new Date(`${r.ngay_thu}T00:00:00`).toLocaleDateString('vi-VN') : ''}</p>
        {r.bao_sai_luc && r.trang_thai === 'da_duyet' && <p className="mt-2 text-xs text-amber-800">Bạn đã báo sai khoản này. Quản lý sẽ xem xét.</p>}
        {canReport && (reportId === r.id
          ? <div className="mt-3 grid gap-2">
            <input className="rounded-lg border border-gray-300 px-3 py-2 text-sm" placeholder="Thông tin nào chưa đúng?" value={reason} disabled={busy} onChange={e => setReason(e.target.value)} />
            <div className="flex gap-3"><button type="button" className="rounded-lg bg-emerald-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50" disabled={busy} onClick={() => void report(r.id)}>Gửi báo sai</button><button type="button" className="bill-link text-sm" onClick={() => { setReportId(''); setReason('') }}>Không báo</button></div>
          </div>
          : <button type="button" className="bill-link mt-2 text-xs" onClick={() => setReportId(r.id)}>Thông tin chưa đúng? Báo sai</button>)}
      </div>
    })}
    {error && <p role="alert" className="bill-error mt-3">{error}</p>}
  </section>
}