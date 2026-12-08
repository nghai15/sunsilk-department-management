import { SettlementDialog } from './ContractSettlement'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { supabase } from '../../services/supabase'
import { Modal, inputClass, primaryClass, errorMessage } from '../../components/Modal'
import { useAuth } from '../auth/useAuth'
import { contractDate, contractToday, sixMonthsAfter, terminationReasons } from './contractDates'

type RequestRow = { id: string; hop_dong_id: string; loai: string; ngay_de_nghi: string; ly_do: string; trang_thai: string; phan_hoi: string | null; ngay_duyet: string | null; hop_dong?: { phong_tro: { so_phong: string } | null; nguoi_thue: { ho_ten: string } | null } | null }
export function ContractRequestForm({ contractId, end, kind, onSent }: { contractId: string; end: string; kind: 'gia_han' | 'cham_dut'; onSent: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); if (busy) return
    const data = new FormData(e.currentTarget)
    setBusy(true); setError('')
    const reason = [data.get('reason'), data.get('detail')].filter(Boolean).join(': ')
    const result = await supabase.rpc('gui_yeu_cau_hop_dong', { p_id: contractId, p_loai: kind, p_ngay: data.get('day'), p_ly_do: reason })
    setBusy(false)
    if (result.error) setError(errorMessage(result.error)); else onSent()
  }
  return <form onSubmit={send} className="space-y-4"><p className="text-sm text-gray-600">Yêu cầu được gửi đến chủ trọ và quản trị viên. Hợp đồng chỉ thay đổi sau khi được chấp thuận.</p><label className="block text-sm">{kind === 'gia_han' ? 'Đề nghị gia hạn đến ngày' : 'Ngày muốn chấm dứt'}<input type="date" name="day" className={inputClass} required min={kind === 'gia_han' && end > contractToday() ? end : contractToday()} defaultValue={kind === 'gia_han' ? sixMonthsAfter(end > contractToday() ? end : contractToday()) : contractToday()} disabled={busy} /></label>{kind === 'cham_dut' && <label className="block text-sm">Lý do<select name="reason" className={inputClass} required disabled={busy}>{terminationReasons.map(reason => <option key={reason}>{reason}</option>)}</select></label>}<label className="block text-sm">{kind === 'gia_han' ? 'Nội dung đề nghị' : 'Chi tiết lý do'}<textarea name="detail" required maxLength={700} className={inputClass} disabled={busy} /></label>{error && <p role="alert" className="text-red-700">{error}</p>}<button disabled={busy} className={primaryClass}>{busy ? 'Đang gửi…' : 'Gửi yêu cầu'}</button></form>
}

const CONTRACT_FILE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
export function OriginalContract({ id, editable }: { id: string; editable: boolean }) {
  const [open, setOpen] = useState(false)
  const [paths, setPaths] = useState<string[]>([])
  const [items, setItems] = useState<{ path: string; url: string }[]>([])
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const picker = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!open) return
    let cancelled = false
    setLoading(true); setError('')
    void (async () => {
      const result = await supabase.from('hop_dong').select('anh_hop_dong').eq('id', id).single()
      if (cancelled) return
      if (result.error) { setError(errorMessage(result.error)); setLoading(false); return }
      const list = (result.data.anh_hop_dong ?? []) as string[]
      const signed = list.length ? await supabase.storage.from('hop-dong-goc').createSignedUrls(list, 600) : null
      if (cancelled) return
      if (signed?.error) setError('Không tải được file hợp đồng. Hãy tải lại.')
      setPaths(list)
      setItems((signed?.data ?? []).flatMap(x => x.signedUrl && x.path ? [{ path: x.path, url: x.signedUrl }] : []))
      setLoading(false)
    })()
    return () => { cancelled = true }
  }, [open, id, revision])
  async function replace(list: File[]) {
    if (busy || !list.length) return
    if (list.length > 10 || list.some(f => !CONTRACT_FILE_TYPES.includes(f.type) || f.size > 5 * 1024 * 1024 || f.size === 0)) { setError('Tối đa 10 file ảnh (JPG/PNG/WEBP) hoặc PDF, mỗi file không quá 5 MB.'); return }
    setBusy(true); setError('')
    const added: string[] = []
    try {
      for (const file of list) {
        const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' }[file.type]
        const path = `${id}/${crypto.randomUUID()}.${ext}`
        const up = await supabase.storage.from('hop-dong-goc').upload(path, file, { contentType: file.type, upsert: false })
        if (up.error) throw up.error
        added.push(path)
      }
      const saved = await supabase.from('hop_dong').update({ anh_hop_dong: added }).eq('id', id).select('id').single()
      if (saved.error) throw saved.error
      if (paths.length) await supabase.storage.from('hop-dong-goc').remove(paths)
      setRevision(n => n + 1)
    } catch (err) {
      if (added.length) await supabase.storage.from('hop-dong-goc').remove(added)
      setError(errorMessage(err))
    } finally { setBusy(false) }
  }
  return <section className="mt-5 border-t pt-4">
    <button type="button" aria-expanded={open} className="flex w-full items-center justify-between text-left font-medium" onClick={() => setOpen(v => !v)}>Hợp đồng gốc<span aria-hidden="true">{open ? '▴' : '▾'}</span></button>
    {open && <div className="mt-3">
      {loading ? <p className="text-sm text-gray-500">Đang tải…</p> : <>
        {!paths.length && <p className="text-sm text-gray-500">{editable ? 'Chưa có hợp đồng gốc. Bấm "Thêm" để tải ảnh hoặc PDF lên.' : 'Chưa có hợp đồng gốc. Vui lòng liên hệ chủ trọ.'}</p>}
        <div className="space-y-3">{items.map((item, i) => /\.pdf$/i.test(item.path) ? <a key={item.path} className="underline" href={item.url} target="_blank" rel="noreferrer">Mở file PDF {i + 1}</a> : <a key={item.path} href={item.url} target="_blank" rel="noreferrer"><img src={item.url} alt={`Trang hợp đồng ${i + 1}`} className="w-full rounded-lg border" /></a>)}</div>
        {editable && <div className="mt-4">
          <input ref={picker} type="file" multiple accept="image/jpeg,image/png,image/webp,application/pdf" className="hidden" aria-label="Chọn file hợp đồng gốc" disabled={busy} onChange={e => { const list = Array.from(e.target.files ?? []); e.target.value = ''; void replace(list) }} />
          <button type="button" disabled={busy} className="underline" onClick={() => picker.current?.click()}>{busy ? 'Đang lưu…' : paths.length ? 'Đổi' : 'Thêm'}</button>
          <p className="mt-2 text-xs text-gray-500">Ảnh JPG/PNG/WEBP hoặc PDF, tối đa 10 file, mỗi file 5 MB.{paths.length ? ' Chọn file mới sẽ thay toàn bộ file hiện tại.' : ''}</p>
        </div>}
      </>}
      {error && <p role="alert" className="mt-3 text-red-700">{error}</p>}
    </div>}
  </section>
}

export function ContractRequests({ contractId, end, active = true, onChanged }: { contractId?: string; end?: string; active?: boolean; onChanged?: () => void }) {
  const { user } = useAuth()
  const staff = user?.vaiTro === 'chu_tro' || user?.vaiTro === 'quan_tri'
  const [rows, setRows] = useState<RequestRow[]>([])
  const [kind, setKind] = useState<'gia_han' | 'cham_dut'>()
  const [review, setReview] = useState<RequestRow>()
  const [settling, setSettling] = useState<RequestRow>()
  const [decision, setDecision] = useState('yes')
  const [revision, setRevision] = useState(0)
  const [page, setPage] = useState(0)
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)
  useEffect(() => {
    let cancelled = false; setLoading(true); setError('')
    let query = supabase.from('yeu_cau_hop_dong').select('*,hop_dong(phong_tro(so_phong),nguoi_thue:nguoi_dung!hop_dong_nguoi_thue_id_fkey(ho_ten))').order('tao_luc', { ascending: false }).order('id').range(page * 20, page * 20 + 19)
    if (contractId) query = query.eq('hop_dong_id', contractId)
    if (staff) query = query.eq('trang_thai', 'cho_duyet')
    void query.then(result => { if (cancelled) return; if (result.error) setError(errorMessage(result.error)); else setRows(result.data as unknown as RequestRow[]); setLoading(false) })
    return () => { cancelled = true }
  }, [contractId, revision, page, staff])
  const pending = rows.some(row => row.trang_thai === 'cho_duyet')
  async function decide(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); if (!review || busy) return
    if (review.loai === 'cham_dut' && decision === 'yes') {
      setError(''); setSettling(review); setReview(undefined); return
    }
    const data = new FormData(e.currentTarget); setBusy(true); setError('')
    const result = await supabase.rpc('duyet_yeu_cau_hop_dong', { p_id: review.id, p_duyet: data.get('decision') === 'yes', p_ngay: data.get('day') || null, p_phan_hoi: data.get('note') })
    setBusy(false)
    if (result.error) setError(errorMessage(result.error)); else { setReview(undefined); setRevision(n => n + 1); onChanged?.() }
  }
  return <section className="my-6 rounded-xl border bg-white p-5"><h2 className="font-semibold">{staff ? 'Yêu cầu hợp đồng chờ xử lý' : 'Yêu cầu của bạn'}</h2>{!staff && contractId && end && active && <div className="my-4 flex flex-wrap gap-3"><button disabled={loading || pending} className={primaryClass} onClick={() => setKind('gia_han')}>Yêu cầu gia hạn</button><button disabled={loading || pending} className="rounded-lg border px-4 py-2 text-sm disabled:opacity-50" onClick={() => setKind('cham_dut')}>Yêu cầu chấm dứt</button></div>}{sent && <p role="status" className="my-3 text-emerald-800">Đã gửi yêu cầu đến chủ trọ và quản trị.</p>}{loading ? <p className="my-3 text-sm">Đang tải…</p> : rows.map(row => <article key={row.id} className="mt-3 border-t pt-3 text-sm"><strong>{row.loai === 'gia_han' ? 'Gia hạn' : 'Chấm dứt'} · {contractDate(row.ngay_de_nghi)}</strong>{staff && <p>{row.hop_dong?.nguoi_thue?.ho_ten} · Phòng {row.hop_dong?.phong_tro?.so_phong}</p>}<p className="my-2 whitespace-pre-wrap">{row.ly_do}</p><p>{{ cho_duyet: 'Đang chờ xử lý', da_duyet: 'Đã chấp thuận', tu_choi: 'Không chấp thuận' }[row.trang_thai]}</p>{row.phan_hoi && <p className="mt-2">Phản hồi: {row.phan_hoi}{row.ngay_duyet && ` · Ngày được duyệt: ${contractDate(row.ngay_duyet)}`}</p>}{staff && <button className="my-2 text-emerald-900 underline" onClick={() => { setDecision('yes'); setError(''); setReview(row) }}>Xử lý yêu cầu</button>}</article>)}{!loading && !rows.length && <p className="mt-3 text-sm text-gray-500">Chưa có yêu cầu.</p>}{(page > 0 || rows.length === 20) && <div className="mt-3 flex gap-3"><button disabled={!page} onClick={() => setPage(n => n - 1)}>Trước</button><button disabled={rows.length < 20} onClick={() => setPage(n => n + 1)}>Sau</button></div>}{error && <p role="alert" className="mt-3 text-red-700">{error}</p>}{kind && contractId && end && <Modal title={kind === 'gia_han' ? 'Đề nghị gia hạn hợp đồng' : 'Đề nghị chấm dứt hợp đồng'} onClose={() => setKind(undefined)}><ContractRequestForm contractId={contractId} end={end} kind={kind} onSent={() => { setKind(undefined); setSent(true); setPage(0); setRevision(n => n + 1) }} /></Modal>}{review && <Modal title="Xử lý yêu cầu hợp đồng" busy={busy} onClose={() => setReview(undefined)}>
      <form onSubmit={decide} className="space-y-4">
        <p>{review.ly_do} · Ngày đề nghị: {contractDate(review.ngay_de_nghi)}</p>
        <label className="block text-sm">Quyết định
          <select name="decision" className={inputClass} value={decision} disabled={busy} onChange={e => { setDecision(e.target.value); setError('') }}>
            <option value="yes">Chấp thuận</option>
            <option value="no">Không chấp thuận</option>
          </select>
        </label>
        {review.loai === 'cham_dut' && decision === 'yes' ? <p className="rounded-lg bg-emerald-50 p-4 text-sm text-emerald-900">Bước tiếp theo là đối chiếu công nợ, tiền cọc và xác nhận bàn giao. Yêu cầu chỉ được chấp thuận sau khi hoàn tất quyết toán. Nếu trả phòng trong tương lai, giữ yêu cầu chờ đến ngày bàn giao.</p> : <>
          {review.loai === 'gia_han' && decision === 'yes' && <label className="block text-sm">Ngày hết hạn mới<input type="date" name="day" required disabled={busy} className={inputClass} defaultValue={review.ngay_de_nghi} /></label>}
          <label className="block text-sm">{decision === 'no' ? 'Lý do không chấp thuận' : 'Phản hồi'}<textarea name="note" required disabled={busy} maxLength={1000} className={inputClass} /></label>
        </>}
        {error && <p role="alert" className="text-red-700">{error}</p>}
        <button disabled={busy} className={primaryClass}>{busy ? 'Đang lưu…' : review.loai === 'cham_dut' && decision === 'yes' ? 'Tiếp tục quyết toán' : decision === 'no' ? 'Xác nhận không chấp thuận' : 'Xác nhận gia hạn'}</button>
      </form>
    </Modal>}{settling && <SettlementDialog id={settling.hop_dong_id} requestId={settling.id} onClose={() => setSettling(undefined)} onDone={() => { setSettling(undefined); setRevision(n => n + 1); onChanged?.() }} />}</section>
}
