import { lazy, Suspense, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase } from '../../services/supabase'
import { useAuth } from '../auth/useAuth'
import { Modal, inputClass, primaryClass, errorMessage } from '../../components/Modal'
import type { Property } from './PropertyMap'

const PropertyMapView = lazy(() => import('./PropertyMapView'))

type Row = Record<string, string | number | null>
type Field = { key: string; label: string; type?: string; min?: number; max?: number; optional?: boolean; initial?: string; fixed?: boolean }
export type PropertyEntity = 'khu' | 'phong' | 'dichvu'
const definitions: Record<PropertyEntity, { title: string; table: string; search: string; fields: Field[] }> = {
  khu: { title: 'Khu trọ', table: 'khu_tro', search: 'ten', fields: [
    { key: 'ten', label: 'Tên khu trọ' }, { key: 'dia_chi', label: 'Địa chỉ' }, { key: 'so_tang', label: 'Số tầng', type: 'number', min: 1, initial: '1' },
    { key: 'don_gia_dien', label: 'Giá điện ban đầu / kWh', type: 'number', min: 0, initial: '3500', fixed: true }, { key: 'don_gia_nuoc', label: 'Giá nước ban đầu / m³', type: 'number', min: 0, initial: '20000', fixed: true },
    { key: 'ma_bin_ngan_hang', label: 'Mã BIN ngân hàng (6 số)', optional: true }, { key: 'so_tai_khoan', label: 'Số tài khoản nhận tiền', optional: true }, { key: 'ten_tai_khoan', label: 'Tên chủ tài khoản', optional: true },
    { key: 'thanh_toan_tu_dong', label: 'Tự động xác nhận chuyển khoản qua SePay', type: 'automatic', initial: 'false' },
  ] },
  phong: { title: 'Phòng trọ', table: 'phong_tro', search: 'so_phong', fields: [
    { key: 'khu_tro_id', label: 'Khu trọ', type: 'area', fixed: true }, { key: 'so_phong', label: 'Số phòng' }, { key: 'tang', label: 'Tầng', type: 'number', min: 0, initial: '1' },
    { key: 'dien_tich_m2', label: 'Diện tích (m²)', type: 'number', min: 1, optional: true }, { key: 'so_nguoi_toi_da', label: 'Số người tối đa', type: 'number', min: 1, initial: '2' },
    { key: 'gia_thue_co_ban', label: 'Giá thuê ban đầu / tháng', type: 'number', min: 0, fixed: true }, { key: 'tien_coc', label: 'Tiền cọc', type: 'number', min: 0, initial: '0' }, { key: 'ghi_chu', label: 'Ghi chú', optional: true },
  ] },
  dichvu: { title: 'Dịch vụ', table: 'phi_dich_vu', search: 'ten', fields: [
    { key: 'khu_tro_id', label: 'Khu trọ', type: 'area', fixed: true }, { key: 'ten', label: 'Tên dịch vụ' }, { key: 'so_tien', label: 'Đơn giá ban đầu', type: 'number', min: 0, fixed: true }, { key: 'cach_tinh', label: 'Cách tính', type: 'method', fixed: true, initial: 'theo_phong' },
  ] },
}
const methods: Record<string, string> = { theo_phong: 'Theo phòng', theo_nguoi: 'Theo người', theo_don_vi: 'Theo số lượng' }


type Editor = { entity: PropertyEntity; property?: Property; row: Row | null }

export default function PropertiesPage() {
  const { user } = useAuth()
  const isTenant = user?.vaiTro === 'nguoi_thue'
  const canWrite = user?.vaiTro === 'chu_tro' || user?.vaiTro === 'quan_tri'
  const [, setParams] = useSearchParams()
  const [revision, setRevision] = useState(0)
  const [editor, setEditor] = useState<Editor>()
  const [deleting, setDeleting] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [values, setValues] = useState<Record<string, string>>({})
  const def = editor && definitions[editor.entity]

  async function open(entity: PropertyEntity, property?: Property, rowId?: string) {
    if (!canWrite || busy) return
    setError('')
    setMessage('')
    const definition = definitions[entity]
    let row: Row | null = null
    if (rowId) {
      setBusy(true)
      let query = supabase.from(definition.table).select('*').eq('id', rowId)
      if (entity !== 'khu' && property) query = query.eq('khu_tro_id', property.id)
      const result = await query.single()
      setBusy(false)
      if (result.error) { setError(errorMessage(result.error)); return }
      row = result.data as Row
    }
    setValues(Object.fromEntries(definition.fields.map(field => [
      field.key, row?.[field.key]?.toString() ?? field.initial ?? (field.type === 'area' ? property?.id ?? '' : ''),
    ])))
    if (row?.trang_thai) setValues(current => ({ ...current, trang_thai: String(row.trang_thai) }))
    setDeleting(false)
    setEditor({ entity, property, row })
  }

  function updateField(key: string, value: string) {
    setValues(current => ({ ...current, [key]: value }))
  }

  function closeEditor() {
    setEditor(undefined)
    setDeleting(false)
    setError('')
  }

  function refresh(message: string) {
    closeEditor()
    setMessage(message)
    setRevision(value => value + 1)
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    if (!editor || !def || busy) return
    setBusy(true)
    setError('')
    try {
      const { row, entity } = editor
      const body: Record<string, unknown> = {}
      for (const field of def.fields) {
        if (row && field.fixed) continue
        const value = values[field.key]?.trim() ?? ''
        body[field.key] = field.type === 'automatic' ? value === 'true' : value === '' && field.optional ? null : field.type === 'number' ? Number(value) : value
      }
      if (entity === 'khu') {
        const bank = ['ma_bin_ngan_hang', 'so_tai_khoan', 'ten_tai_khoan'].map(key => values[key]?.trim())
        if (values.thanh_toan_tu_dong === 'true' && !bank.every(Boolean)) throw new Error('Cần nhập đủ thông tin ngân hàng trước khi bật tự động xác nhận.')
        if (bank.some(Boolean) && (!bank.every(Boolean) || !/^\d{6}$/.test(bank[0]) || !/^\d{4,30}$/.test(bank[1]))) throw new Error('Nhập đủ mã BIN 6 số, số tài khoản và tên người nhận.')
        if (!row && user?.vaiTro === 'chu_tro') body.chu_tro_id = user.id
      }
      if (entity === 'phong' && row && row.trang_thai !== 'dang_thue') body.trang_thai = values.trang_thai ?? row.trang_thai
      const result = row
        ? await supabase.from(def.table).update(body).eq('id', row.id).select('id').single()
        : await supabase.from(def.table).insert(body).select('id').single()
      if (result.error) throw result.error
      if (entity === 'khu' && !row) setParams({ khu: result.data.id })
      refresh('Đã lưu thông tin.')
    } catch (error) {
      setError(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    if (!editor?.row || !def || busy) return
    setBusy(true)
    setError('')
    try {
      const result = await supabase.from(def.table).delete().eq('id', editor.row.id).select('id').single()
      if (result.error) throw result.error
      if (editor.entity === 'khu') setParams({})
      refresh('Đã xóa.')
    } catch (error) {
      setError(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  return <main className="p-6">
    <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
      <h1 className="text-2xl font-semibold">{isTenant ? 'Khu trọ' : 'Khu trọ & phòng'}</h1>
      {canWrite && <button type="button" className={primaryClass} disabled={busy} onClick={() => void open('khu')}>Thêm khu trọ</button>}
    </div>
    {message && <p role="status" className="mb-4 text-emerald-800">{message}</p>}
    {error && !editor && <p role="alert" className="mb-4 text-red-700">{error}</p>}
    <Suspense fallback={<p role="status">Đang tải bản đồ…</p>}>
      <PropertyMapView key={user?.id} isTenant={isTenant} canWrite={canWrite} revision={revision} onManage={open} managing={busy} />
    </Suspense>

    {editor && def && <Modal title={deleting ? 'Xác nhận xóa' : `${editor.row ? 'Sửa' : 'Thêm'} ${def.title.toLowerCase()}`}
      busy={busy} onClose={closeEditor}>
      {deleting ? <>
        <p>Xóa {def.title.toLowerCase()} <strong>{editor.row?.[def.search]}</strong>? Dữ liệu đang có hợp đồng hoặc lịch sử liên quan sẽ không xóa được.</p>
        <div className="mt-4 flex gap-3">
          <button type="button" disabled={busy} className="rounded-lg bg-red-700 px-4 py-2 text-white" onClick={() => void remove()}>Xóa</button>
          <button type="button" disabled={busy} className="underline" onClick={() => { setDeleting(false); setError('') }}>Quay lại</button>
        </div>
      </> : <form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
        {def.fields.map(field => {
          if (field.type === 'area') return <p key={field.key} className="text-sm">Khu trọ <strong className="block">{editor.property?.ten}</strong></p>
          const disabled = busy || Boolean(editor.row && field.fixed)
          return <label className="text-sm" key={field.key}>
            {field.label}{field.optional ? ' (tùy chọn)' : ''}
            {field.type === 'automatic' ? <>
              <input className="ml-3" type="checkbox" checked={values[field.key] === 'true'} disabled={busy}
                onChange={event => updateField(field.key, String(event.target.checked))} />
              <span className="mt-2 block text-xs text-gray-600">Chỉ bật sau khi đã thử nhận giao dịch qua SePay.</span>
            </> : field.type === 'method' ? <select className={inputClass} required value={values[field.key]} disabled={disabled}
              onChange={event => updateField(field.key, event.target.value)}>
              {Object.entries(methods).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
            </select> : <input className={inputClass} type={field.type ?? 'text'} min={field.min}
              max={field.max ?? (field.type === 'number' ? 999999999 : undefined)}
              maxLength={field.key === 'dia_chi' || field.key === 'ghi_chu' ? 1000 : 100} required={!field.optional}
              disabled={disabled} value={values[field.key]} onChange={event => updateField(field.key, event.target.value)} />}
          </label>
        })}
        {editor.row && editor.entity === 'phong' && editor.row.trang_thai !== 'dang_thue' && <label className="text-sm">Tình trạng phòng
          <select className={inputClass} value={values.trang_thai} disabled={busy} onChange={event => updateField('trang_thai', event.target.value)}>
            <option value="trong">Trống</option><option value="bao_tri">Bảo trì</option>
          </select>
        </label>}
        {editor.row && <p className="text-xs text-gray-600 sm:col-span-2">Đổi giá cho kỳ sau tại Hóa đơn & thanh toán → Đơn giá.</p>}
        <div className="flex flex-wrap items-center gap-4 sm:col-span-2">
          <button className={primaryClass} disabled={busy}>{busy ? 'Đang lưu…' : 'Lưu thông tin'}</button>
          {editor.row && <button type="button" disabled={busy} className="text-sm text-red-700 underline" onClick={() => { setError(''); setDeleting(true) }}>Xóa {def.title.toLowerCase()}</button>}
        </div>
      </form>}
      {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
    </Modal>}
  </main>
}
