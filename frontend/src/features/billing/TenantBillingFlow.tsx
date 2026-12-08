import { supabase } from '../../services/supabase'
import { useEffect, useRef, useState } from 'react'
import { CashReceipts } from './CashReceipts'
import { CameraCapture, type MeterPhoto } from './CameraCapture'
import { taoUrlVietQR } from '../../utils/billing'
import './billing.css'

export interface BillingConfig {
  entryWindow?: { allowed: boolean; reason: string; opens: string; closes: string; due: string; extraUntil: string | null }; 
  room: string; property: string; period: string; rent: number; electricityRate: number; waterRate: number;
  previousElectricity: number; previousWater: number;
  autoPayment?: boolean; bank?: string; account?: string; accountName?: string; initialBill?: BillingInvoice;
}
export interface BillingSubmission { electricity: number; water: number; electricityPhoto: MeterPhoto; waterPhoto: MeterPhoto }
export interface BillingInvoice {
  repairs?: { label: string; amount: number }[];
  id: string; rent: number; electricity: number; water: number; services: number; total: number;
  electricityUsage: number; waterUsage: number; memo: string; due: string; remaining: number; pending?: boolean; draft?: boolean; reviewNote?: string;
}
export const money = (value: number) => new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(value)

type SplitPayment = { ma_thanh_toan: string; phan_tien: number | null; da_thu: number; con_phan: number | null; con_tong: number }

export function TenantBillingFlow({ config, onSubmit, onPaymentUpdated, demo = false, invoiceOnly = false }: { config: BillingConfig; onPaymentUpdated?: (remaining: number, pending: boolean) => void; onSubmit?: (values: BillingSubmission) => Promise<BillingInvoice>; demo?: boolean; invoiceOnly?: boolean }) {
  const [electricity, setElectricity] = useState('')
  const [water, setWater] = useState('')
  const [electricityPhoto, setElectricityPhoto] = useState<MeterPhoto>()
  const [waterPhoto, setWaterPhoto] = useState<MeterPhoto>()
  const [bill, setBill] = useState(config.initialBill?.draft && config.initialBill.reviewNote && !invoiceOnly ? undefined : config.initialBill)
  const [paymentError, setPaymentError] = useState('')
  const [split, setSplit] = useState<{ billId: string; share: SplitPayment | null }>()
  const [payShare, setPayShare] = useState(false)
  useEffect(() => {
    if (demo || !bill || bill.draft) return
    const { id, total } = bill
    let cancelled = false
    let timer: ReturnType<typeof setTimeout>
    async function refresh() {
      if (!document.hidden && navigator.onLine) {
        const [result, splitResult] = await Promise.all([
          supabase.from('thanh_toan').select('so_tien,trang_thai').eq('hoa_don_id', id),
          supabase.rpc('phan_thanh_toan_cua_toi', { p_hoa_don_id: id }).maybeSingle(),
        ])
        if (cancelled) return
        if (result.error || (splitResult.error && splitResult.error.code !== 'PGRST202')) {
          setSplit(undefined)
          setPaymentError('Chưa cập nhật được thanh toán. Hệ thống sẽ tự thử lại.')
        }
        else {
          setPaymentError('')
          setSplit({ billId: id, share: splitResult.data as SplitPayment | null })
          const paid = result.data.filter(p => p.trang_thai === 'da_duyet').reduce((sum, p) => sum + Number(p.so_tien), 0)
          const remaining = Math.max(0, total - paid)
          const pending = result.data.some(p => p.trang_thai === 'cho_duyet')
          setBill(current => current ? { ...current, remaining, pending } : current)
          onPaymentUpdated?.(remaining, pending)
        }
      }
      if (!cancelled) timer = setTimeout(() => { void refresh() }, 5000)
    }
    void refresh()
    return () => { cancelled = true; clearTimeout(timer) }
  }, [bill?.id, bill?.draft, bill?.total, demo, onPaymentUpdated])
  const [payment, setPayment] = useState(false)
  const [saving, setSaving] = useState(false)
  const busy = useRef(false)
  const [error, setError] = useState('')
  const [qrFailed, setQrFailed] = useState(false)
  const [copied, setCopied] = useState('')
  const heading = useRef<HTMLHeadingElement>(null)
  const validReading = (value: string, old: number) => /^\d+$/.test(value) && Number.isSafeInteger(Number(value)) && Number(value) >= old && Number(value) <= 2147483647
  const valid = validReading(electricity, config.previousElectricity) && validReading(water, config.previousWater) && electricityPhoto && waterPhoto
  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (!onSubmit || !valid || busy.current || !electricityPhoto || !waterPhoto) return
    busy.current = true; setSaving(true); setError('')
    try {
      const result = await onSubmit({ electricity: Number(electricity), water: Number(water), electricityPhoto, waterPhoto })
      setBill(result)
      requestAnimationFrame(() => { heading.current?.focus(); heading.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }) })
    } catch (err) { setError(err instanceof Error ? err.message : 'Chưa lưu được hóa đơn. Vui lòng thử lại.') }
    finally { busy.current = false; setSaving(false) }
  }
  async function copy(value: string) {
    try { await navigator.clipboard.writeText(value); setCopied('Đã sao chép') }
    catch { setCopied('Không sao chép được. Bạn có thể chọn và sao chép thông tin bên dưới.') }
  }
  const meter = (kind: 'electricity' | 'water') => {
    const electric = kind === 'electricity', label = electric ? 'điện' : 'nước', unit = electric ? 'kWh' : 'm³'
    const old = electric ? config.previousElectricity : config.previousWater
    const rate = electric ? config.electricityRate : config.waterRate
    const value = electric ? electricity : water
    const isValid = validReading(value, old)
    const used = isValid ? Number(value) - old : 0
    return <section className="meter-card">
      <header>
        <span className={`utility-icon ${electric ? 'electric' : 'water'}`} aria-hidden="true">{electric ? 'ϟ' : '◈'}</span>
        <div><h2>Công tơ {label}</h2><p>Đơn giá <strong>{money(rate)} / {unit}</strong></p></div>
      </header>
      <div className="meter-inputs">
        <div><span className="bill-label">Chỉ số kỳ trước</span><div className="previous-reading">{old.toLocaleString('vi-VN')} <small>{unit}</small></div></div>
        <div>
          <label className="bill-label" htmlFor={kind}>Chỉ số hiện tại <span aria-hidden="true">*</span></label>
          <div className="reading-field"><input id={kind} inputMode="numeric" type="number" min={old} max={2147483647} step="1" required value={value} disabled={saving} placeholder="Nhập chỉ số" aria-describedby={`${kind}-help`} aria-invalid={Boolean(value && !isValid)} onChange={event => (electric ? setElectricity : setWater)(event.target.value)} /><span>{unit}</span></div>
        </div>
      </div>
      <p id={`${kind}-help`} className={value && !isValid ? 'reading-error' : 'meter-hint'}>
        {value && !isValid ? `Nhập số nguyên từ ${old.toLocaleString('vi-VN')} trở lên.` : isValid ? <>Tiêu thụ <strong>{used.toLocaleString('vi-VN')} {unit}</strong> · tạm tính <strong>{money(used * rate)}</strong></> : 'Nhập đúng các chữ số trên công tơ, không gồm phần thập phân.'}
      </p>
      <CameraCapture label={`công tơ ${label}`} photo={electric ? electricityPhoto : waterPhoto} onCapture={electric ? setElectricityPhoto : setWaterPhoto} disabled={saving} />
    </section>   }
  const repairTotal = bill?.repairs?.reduce((sum, line) => sum + line.amount, 0) ?? 0
  const hasBank = config.bank && config.account && config.accountName
  const paymentReady = demo || split?.billId === bill?.id
  const share = split?.billId === bill?.id ? split?.share : undefined
  const shareAvailable = Boolean(config.autoPayment && share?.con_phan != null)
  const paymentAmount = payShare && shareAvailable ? share?.con_phan ?? 0 : bill?.remaining ?? 0
  const paymentMemo = config.autoPayment ? share?.ma_thanh_toan ?? bill?.memo ?? '' : bill?.memo ?? ''
  const qr = bill && hasBank && paymentReady && paymentAmount > 0 ? taoUrlVietQR({ maBin: config.bank!, soTaiKhoan: config.account!, tenTaiKhoan: config.accountName, soTien: paymentAmount, noiDung: paymentMemo, template: 'qr_only' }) : ''
  const dateText = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('vi-VN')
  const win = config.entryWindow
  const locked = !bill && Boolean(win && !win.allowed)
  const step = payment ? 2 : bill ? 1 : 0
  const checklist: [string, boolean][] = [
    ['Chỉ số điện', validReading(electricity, config.previousElectricity)],
    ['Ảnh công tơ điện', Boolean(electricityPhoto)],
    ['Chỉ số nước', validReading(water, config.previousWater)],
    ['Ảnh công tơ nước', Boolean(waterPhoto)],
  ]
  return <div className="tenant-billing">
    {demo && <>
      <header className="billing-brand"><span className="brand-mark">S</span><strong>Sunsilk<span>Không gian sống của bạn</span></strong><span className="room-pill">Phòng {config.room}</span></header>
      <div className="demo-notice">Bản xem thử · Dữ liệu mẫu, chưa lưu vào hệ thống.</div>
    </>}
    <div className="billing-title">
      <div>
        <p className="eyebrow">ĐIỆN NƯỚC & THANH TOÁN</p>
        <h1 ref={heading} tabIndex={-1}>{bill ? 'Hóa đơn của bạn' : `Ghi chỉ số tháng ${config.period}`}</h1>
        <p>{config.property} <span className="dot">·</span> Phòng {config.room}</p>
      </div>
    </div>
    {!invoiceOnly && win && (!bill || !win.allowed) && <section className={`entry-notice ${win.allowed ? 'open' : 'locked'}`} role="status">
      <div className="entry-notice-head">
        <span className="entry-notice-icon" aria-hidden="true">{win.allowed ? '✓' : '◷'}</span>
        <div>
          <h2>{win.reason}</h2>
          {win.extraUntil && win.allowed && <p className="muted">Được mở bổ sung đến {new Date(win.extraUntil).toLocaleString('vi-VN')}.</p>}
        </div>
      </div>
      <dl className="entry-dates">
        <div><dt>Mở nhập</dt><dd>{dateText(win.opens)}</dd></div>
        <div><dt>Hết hạn nhập</dt><dd>{dateText(win.closes)}</dd></div>
        <div><dt>Hạn đóng tiền</dt><dd>{dateText(win.due)}</dd></div>
      </dl>
    </section>
    }
    {!invoiceOnly && !locked && <ol className="billing-steps">{['Ghi chỉ số', 'Xem hóa đơn', 'Thanh toán'].map((label, i) => <li key={label} className={step >= i ? 'active' : ''} aria-current={step === i ? 'step' : undefined}><span>{i + 1}</span>{label}</li>)}</ol>}
    {!bill && invoiceOnly ? <p className="muted">Chưa có hóa đơn được phát hành.</p>
      : locked ? <section className="meter-card">
        <h2 className="locked-title">Chỉ số gần nhất</h2>
        <p className="muted">Chỉ số kỳ trước chỉ hiển thị trong thời gian khóa nhập. Chỉ số bàn giao ban đầu do quản lý thiết lập.</p>
        <div className="last-readings">
          <div className="last-reading"><span className="utility-icon electric" aria-hidden="true">ϟ</span><div><small>Điện</small><strong>{config.previousElectricity.toLocaleString('vi-VN')} kWh</strong><em>{money(config.electricityRate)} / kWh</em></div></div>
          <div className="last-reading"><span className="utility-icon water" aria-hidden="true">◈</span><div><small>Nước</small><strong>{config.previousWater.toLocaleString('vi-VN')} m³</strong><em>{money(config.waterRate)} / m³</em></div></div>
        </div>
      </section>
      : !bill ? <form onSubmit={submit}>
        {config.initialBill?.reviewNote && <p role="alert" className="bill-error mb-5">Quản lý yêu cầu gửi lại: {config.initialBill.reviewNote}. Bạn cần nhập lại chỉ số và chụp mới cả công tơ điện lẫn nước.</p>}
        <p className="entry-tip">Chụp trực tiếp bằng camera, rõ mặt số của từng công tơ, rồi nhập chỉ số tương ứng.</p>
        <div className="meter-stack">{meter('electricity')}{meter('water')}</div>
        <div className="billing-submit">
          {error && <p className="bill-error" role="alert">{error}</p>}
          <ul className="submit-checklist" aria-label="Việc cần hoàn thành">{checklist.map(([label, done]) => <li key={label} className={done ? 'done' : ''}><span aria-hidden="true">{done ? '✓' : '○'}</span>{label}</li>)}</ul>
          <button className="bill-primary" disabled={!valid || saving} type="submit">{saving ? 'Đang lưu & lập hóa đơn…' : 'Gửi chỉ số để kiểm tra'} <span aria-hidden="true">→</span></button>
        </div>
      </form>
      : <div className="invoice-grid"><section className="invoice-card"><header><div><p className="eyebrow">HÓA ĐƠN TIỀN PHÒNG</p><h2>Tháng {config.period}</h2><p>Phòng {config.room} · {config.property}</p></div><span className="invoice-status">{bill.draft ? 'Chờ kiểm tra chỉ số' : bill.remaining <= 0 ? 'Đã thanh toán' : bill.pending ? 'Chờ xác nhận' : bill.remaining < bill.total ? 'Đã thanh toán một phần' : 'Chưa thanh toán'}</span></header><div className="invoice-reference"><span>Mã hóa đơn <strong>{bill.id.slice(0, 8).toUpperCase()}</strong></span><span>Hạn thanh toán <strong>{new Date(`${bill.due}T00:00:00`).toLocaleDateString('vi-VN')}</strong></span></div><div className="invoice-lines"><div><span>Khoản thu</span><span>Thành tiền</span></div><div><span><strong>Tiền phòng</strong><small>Phòng {config.room} · 1 tháng</small></span><strong>{money(bill.rent)}</strong></div><div><span><strong>Tiền điện</strong><small>{bill.electricityUsage} kWh</small></span><strong>{money(bill.electricity)}</strong></div><div><span><strong>Tiền nước</strong><small>{bill.waterUsage} m³</small></span><strong>{money(bill.water)}</strong></div>{bill.services - repairTotal > 0 && <div><span><strong>Phí dịch vụ</strong><small>Theo hợp đồng</small></span><strong>{money(bill.services - repairTotal)}</strong></div>}{bill.repairs?.map((line, index) => <div key={index}><span><strong>{line.label}</strong><small>Phí sửa chữa · thu cùng tiền phòng</small></span><strong>{money(line.amount)}</strong></div>)}</div><div className="invoice-total"><span>Tổng cộng</span><strong>{money(bill.total)}</strong></div>{bill.remaining < bill.total && <div className="invoice-reference"><span>Còn phải thanh toán</span><strong>{money(bill.remaining)}</strong></div>}<p className="invoice-footnote">Ảnh và chỉ số công tơ được lưu cùng kỳ hóa đơn để đối chiếu.</p>{!demo && !bill.draft && <CashReceipts billId={bill.id} />}</section><aside className="payment-card"><span className="payment-symbol">↗</span><h2>{bill.draft ? 'Hóa đơn tạm tính' : bill.remaining <= 0 ? 'Thanh toán hoàn tất' : 'Thanh toán chuyển khoản'}</h2><p>{bill.draft ? (bill.reviewNote || 'Quản lý đang kiểm tra ảnh và chỉ số. Mã QR sẽ xuất hiện sau khi hóa đơn được phát hành.') : bill.remaining <= 0 ? 'Hệ thống đã ghi nhận thanh toán của hóa đơn này.' : bill.pending ? 'Biên lai đang chờ xác nhận. Hãy chờ đối soát trước khi chuyển thêm.' : 'Quét mã bằng ứng dụng ngân hàng. Số tiền và nội dung đã được điền sẵn.'}</p>{share && <div className="space-y-1 text-sm"><p>Đã ghi nhận từ bạn <strong>{money(share.da_thu)}</strong></p>{share.phan_tien != null && share.con_phan != null && <><p>Phần của bạn <strong>{money(share.phan_tien)}</strong></p><p>Còn phải trả trong phần của bạn <strong>{money(share.con_phan)}</strong></p></>}{!config.autoPayment && <p>Chuyển khoản cần đối soát tự động để ghi nhận theo từng người.</p>}</div>}
      {!bill.draft && bill.remaining > 0 && !bill.pending && paymentReady && <>{!payment ? <button type="button" className="bill-primary" onClick={() => setPayment(true)}>Hiện mã QR thanh toán →</button> : !hasBank ? <p className="bill-error" role="alert">Chủ trọ chưa cấu hình đủ thông tin ngân hàng. Vui lòng liên hệ quản lý.</p> : <>{shareAvailable && <fieldset className="space-y-2"><legend className="text-sm font-medium">Số tiền thanh toán</legend><label className="flex items-center gap-2 text-sm"><input type="radio" name="payment-share" checked={!payShare} onChange={() => setPayShare(false)} />Trả toàn bộ số còn lại</label><label className="flex items-center gap-2 text-sm"><input type="radio" name="payment-share" checked={payShare} onChange={() => setPayShare(true)} />Trả phần của tôi</label></fieldset>}{paymentAmount <= 0 ? <p>Phần của bạn đã được thanh toán.</p> : <><div className="payment-qr">{!qrFailed ? <img src={qr} alt={`QR thanh toán ${money(paymentAmount)}`} onError={() => setQrFailed(true)} /> : <div role="alert"><p>Chưa tải được mã QR.</p><button className="bill-link" onClick={() => setQrFailed(false)}>Thử lại</button></div>}</div><strong className="payment-amount">{money(paymentAmount)}</strong><dl><div><dt>Ngân hàng</dt><dd>{config.bank}</dd></div><div><dt>Chủ tài khoản</dt><dd>{config.accountName}</dd></div><div><dt>Số tài khoản</dt><dd><button className="bill-link" onClick={() => copy(config.account!)} aria-label="Sao chép số tài khoản">{config.account} ⧉</button></dd></div><div><dt>Nội dung</dt><dd><button className="bill-link" onClick={() => copy(paymentMemo)} aria-label="Sao chép nội dung chuyển khoản">{paymentMemo} ⧉</button></dd></div></dl><p role="status">{copied}</p><p className="payment-note">{config.autoPayment ? 'Thanh toán được tự động cập nhật khi ngân hàng báo tiền vào. Giữ nguyên nội dung chuyển khoản; không cần gửi biên lai.' : 'Hóa đơn chỉ được đánh dấu đã thanh toán sau khi giao dịch được xác nhận.'}</p></>}</>}</>}</aside></div>}
    {paymentError && <p role="status" className="bill-error">{paymentError}</p>}
  </div>
}

