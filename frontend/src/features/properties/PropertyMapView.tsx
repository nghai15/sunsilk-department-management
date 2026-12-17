import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'
import { inputClass, primaryClass } from '../../components/Modal'
import { supabase } from '../../services/supabase'
import PropertyMap, { propertyPoint, type Point, type Property } from './PropertyMap'
import type { PropertyEntity } from './PropertiesPage'

type Room = {
  id: string
  so_phong: string
  tang: number | null
  dien_tich_m2: number | null
  so_nguoi_toi_da: number
  trang_thai: string
  hop_dong: { so_nguoi_o: number }[]
}
type PinEdit = { id: string; latitude: string; longitude: string }
type Service = { id: string; ten: string; so_tien: number; cach_tinh: string }
const statuses: Record<string, string> = { trong: 'Trống', dang_thue: 'Đang thuê', bao_tri: 'Bảo trì' }
const serviceMethods: Record<string, string> = { theo_phong: 'phòng', theo_nguoi: 'người', theo_don_vi: 'đơn vị' }
const vnd = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' })

function occupants(room: Room) {
  return room.hop_dong[0]?.so_nguoi_o ?? (room.trang_thai === 'trong' ? 0 : null)
}

export default function PropertyMapView({ isTenant, canWrite, revision, onManage, managing }: {
  isTenant: boolean; canWrite: boolean; revision: number; managing: boolean
  onManage: (entity: PropertyEntity, property: Property, rowId?: string) => Promise<void>
}) {
  const [params, setParams] = useSearchParams()
  const { hash, key } = useLocation()
  const roomListHeading = useRef<HTMLHeadingElement>(null)
  const selectedId = params.get('khu') ?? ''
  const [properties, setProperties] = useState<Property[]>([])
  const [propertiesReady, setPropertiesReady] = useState(false)
  const [propertyError, setPropertyError] = useState('')
  const [rooms, setRooms] = useState<{ propertyId: string; items: Room[]; error: boolean }>()
  const [services, setServices] = useState<{ propertyId: string; items: Service[]; error: boolean }>()
  const [filter, setFilter] = useState('')
  const [pinEdit, setPinEdit] = useState<PinEdit>()
  const [pinError, setPinError] = useState('')
  const [saving, setSaving] = useState(false)
  const singleTenantProperty = isTenant && properties.length === 1
  const selected = singleTenantProperty ? properties[0] : properties.find(property => property.id === selectedId)
  const selectedPoint = propertyPoint(selected)
  const mapsQuery = selectedPoint?.join(',') ?? selected?.dia_chi.trim()
  const edit = pinEdit?.id === selected?.id ? pinEdit : undefined
  const currentRooms = rooms?.propertyId === selected?.id ? rooms : undefined
  const currentServices = services?.propertyId === selected?.id ? services : undefined

  useEffect(() => {
    if (isTenant || !selected || hash !== '#danh-sach-phong') return
    const heading = roomListHeading.current
    heading?.focus({ preventScroll: true })
    heading?.scrollIntoView({ block: 'start' })
  }, [hash, isTenant, key, selected?.id])

  const select = useCallback((id: string) => {
    setPinEdit(undefined)
    setPinError('')
    setFilter('')
    setParams(current => {
      const next = new URLSearchParams(current)
      if (id) next.set('khu', id)
      else next.delete('khu')
      return next
    })
  }, [setParams])

  useEffect(() => {
    let cancelled = false
    async function load() {
      const all: Property[] = []
      for (let offset = 0; !cancelled; offset += 500) {
        const { data, error } = await supabase.from('khu_tro').select('id,ten,dia_chi,vi_do,kinh_do,so_tang,don_gia_dien,don_gia_nuoc').order('ten').order('id').range(offset, offset + 499)
        if (cancelled) return
        if (error) { setPropertyError('Không tải được bản đồ khu trọ.'); setPropertiesReady(true); return }
        all.push(...data)
        if (data.length < 500) break
      }
      if (!cancelled) {
        setProperties(all)
        setPropertiesReady(true)
        setPropertyError('')
      }
    }
    void load()
    return () => { cancelled = true }
  }, [revision])

  useEffect(() => {
    const id = selected?.id
    if (isTenant || !id) return
    let cancelled = false
    async function load(propertyId: string) {
      const all: Room[] = []
      for (let offset = 0; !cancelled; offset += 500) {
        const { data, error } = await supabase.from('phong_tro')
          .select('id,so_phong,tang,dien_tich_m2,so_nguoi_toi_da,trang_thai,hop_dong(so_nguoi_o)')
          .eq('khu_tro_id', propertyId).eq('hop_dong.trang_thai', 'hieu_luc')
          .order('tang').order('so_phong').order('id').range(offset, offset + 499)
        if (cancelled) return
        if (error) { setRooms({ propertyId, items: [], error: true }); return }
        all.push(...data)
        if (data.length < 500) break
      }
      if (!cancelled) setRooms({ propertyId, items: all, error: false })
    }
    void load(id)
    return () => { cancelled = true }
  }, [isTenant, selected?.id, revision])

  useEffect(() => {
    const id = selected?.id
    if (!id) return
    let cancelled = false
    async function load(propertyId: string) {
      const all: Service[] = []
      for (let offset = 0; !cancelled; offset += 500) {
        const { data, error } = await supabase.from('phi_dich_vu').select('id,ten,so_tien,cach_tinh')
          .eq('khu_tro_id', propertyId).order('ten').order('id').range(offset, offset + 499)
        if (cancelled) return
        if (error) { setServices({ propertyId, items: [], error: true }); return }
        all.push(...data)
        if (data.length < 500) break
      }
      if (!cancelled) setServices({ propertyId, items: all, error: false })
    }
    void load(id)
    return () => { cancelled = true }
  }, [selected?.id, revision])

  const placePin = useCallback(([latitude, longitude]: Point) => {
    setPinEdit(current => current && { ...current, latitude: String(latitude), longitude: String(longitude) })
  }, [])
  const latitude = Number(edit?.latitude)
  const longitude = Number(edit?.longitude)
  const draft: Point | null = edit?.latitude.trim() && edit.longitude.trim() && Math.abs(latitude) <= 85 && Math.abs(longitude) <= 180
    ? [latitude, longitude] : null

  async function savePin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!edit || !draft || saving) return
    setSaving(true)
    setPinError('')
    const [vi_do, kinh_do] = draft
    try {
      const { error } = await supabase.from('khu_tro').update({ vi_do, kinh_do }).eq('id', edit.id).select('id').single()
      if (error) { setPinError('Không lưu được vị trí. Vui lòng thử lại.'); return }
      setProperties(current => current.map(property => property.id === edit.id ? { ...property, vi_do, kinh_do } : property))
      setPinEdit(undefined)
    } finally {
      setSaving(false)
    }
  }

  const visible = (currentRooms?.items ?? []).filter(room => {
    const count = occupants(room)
    if (filter === 'con_cho') return room.trang_thai === 'dang_thue' && count != null && count < room.so_nguoi_toi_da
    if (filter === 'du_nguoi') return room.trang_thai === 'dang_thue' && count != null && count >= room.so_nguoi_toi_da
    return !filter || room.trang_thai === filter
  })

  return <section aria-label="Khu trọ trên bản đồ">
    {!singleTenantProperty && <div className="mb-3 flex flex-wrap items-end gap-3">
      <label className="block min-w-52 text-sm">Chọn khu trọ
        <select className={inputClass} value={selected?.id ?? ''} disabled={saving} onChange={event => select(event.target.value)}>
          <option value="">Tất cả khu trọ</option>
          {properties.map(property => <option key={property.id} value={property.id}>{property.ten}{!propertyPoint(property) ? ' · Chưa ghim' : ''}</option>)}
        </select>
      </label>
      {selected && <button type="button" disabled={saving} className="min-h-11 px-2 text-sm text-emerald-900 underline" onClick={() => select('')}>Về toàn bản đồ</button>}
    </div>}
    {!propertiesReady && <p role="status" className="mb-3 text-sm">Đang tải khu trọ…</p>}
    {propertyError && <p role="alert" className="mb-3 text-sm text-red-800">{propertyError}</p>}
    {propertiesReady && !propertyError && properties.length === 0 && <p className="mb-3 text-sm text-gray-600">Chưa có khu trọ.</p>}
    <div className={`overflow-hidden rounded-2xl border border-emerald-100 bg-white ${selected ? 'flex flex-col lg:grid lg:grid-cols-[6fr_4fr]' : ''}`}>
        <div className={selected ? 'order-2 h-[42vh] min-h-60 lg:h-[68vh]' : 'h-[68vh] min-h-60'}>
        <PropertyMap properties={properties} selectedId={selected?.id} draft={draft} onSelect={select} onPlace={edit && !saving ? placePin : undefined} />
      </div>
      {selected && <aside aria-label={`Thông tin khu trọ · ${selected.ten}`} className="order-1 min-w-0 border-b border-emerald-100 bg-white p-4 sm:p-5 lg:max-h-[max(68vh,15rem)] lg:overflow-y-auto lg:border-b-0 lg:border-r">
        <header className="mb-4">
          <h2 className="text-lg font-semibold text-emerald-950">{selected.ten}</h2>
          <p className="mt-1 break-words text-sm leading-relaxed text-gray-600">{selected.dia_chi}</p>
        </header>
        <div className="space-y-4">
          <dl className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-gray-700">
            {selected.so_tang != null && <div><dt className="inline">Số tầng </dt><dd className="inline font-medium">{selected.so_tang}</dd></div>}
            <div><dt className="inline">Giá điện ban đầu </dt><dd className="inline font-medium">{vnd.format(selected.don_gia_dien)}/kWh</dd></div>
            <div><dt className="inline">Giá nước ban đầu </dt><dd className="inline font-medium">{vnd.format(selected.don_gia_nuoc)}/m³</dd></div>
          </dl>
          {(mapsQuery || canWrite) && <div className="flex flex-wrap gap-2">
            {mapsQuery && <a className="inline-flex min-h-11 items-center rounded-lg border border-emerald-200 px-3 text-sm text-emerald-900" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapsQuery)}`} target="_blank" rel="noopener noreferrer">Mở trong Google Maps ↗</a>}
            {canWrite && <button type="button" disabled={managing || saving} className="min-h-11 rounded-lg border border-emerald-200 px-3 text-sm text-emerald-900" onClick={() => void onManage('khu', selected, selected.id)}>Sửa khu trọ</button>}
            {!edit && canWrite && <button type="button" className="min-h-11 rounded-lg border border-emerald-200 px-3 text-sm text-emerald-900" onClick={() => {
            setPinError('')
            setPinEdit({ id: selected.id, latitude: String(selected.vi_do ?? ''), longitude: String(selected.kinh_do ?? '') })
            }}>{selectedPoint ? 'Sửa vị trí ghim' : 'Ghim khu trọ'}</button>}
          </div>}
          {!propertyPoint(selected) && !edit && !canWrite && <p className="mb-3 text-sm text-gray-600">Chưa ghim vị trí trên bản đồ.</p>}
          {edit && <form onSubmit={savePin} className="mb-4 rounded-xl bg-emerald-50 p-3">
            <p className="mb-2 text-sm">Chọn vị trí trên bản đồ hoặc nhập tọa độ.</p>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-sm">Vĩ độ<input className={inputClass} type="number" step="any" min={-85} max={85} required value={edit.latitude} disabled={saving} onChange={e => setPinEdit({ ...edit, latitude: e.target.value })} /></label>
              <label className="text-sm">Kinh độ<input className={inputClass} type="number" step="any" min={-180} max={180} required value={edit.longitude} disabled={saving} onChange={e => setPinEdit({ ...edit, longitude: e.target.value })} /></label>
            </div>
            {pinError && <p role="alert" className="mt-2 text-sm text-red-800">{pinError}</p>}
            <div className="mt-3 flex items-center gap-3"><button className={primaryClass} disabled={!draft || saving}>{saving ? 'Đang lưu…' : 'Lưu vị trí'}</button><button type="button" className="min-h-11 px-2 text-sm underline" disabled={saving} onClick={() => setPinEdit(undefined)}>Hủy</button></div>
          </form>}
          <details className="border-y border-emerald-100 py-2">
            <summary className="cursor-pointer py-2 font-semibold text-emerald-950">Dịch vụ</summary>
            {canWrite && <button type="button" disabled={managing} className="min-h-11 text-sm text-emerald-900 underline" onClick={() => void onManage('dichvu', selected)}>Thêm dịch vụ</button>}
            {!currentServices ? <p role="status" className="text-sm">Đang tải dịch vụ…</p>
              : currentServices.error ? <p role="alert" className="text-sm text-red-800">Không tải được danh sách dịch vụ.</p>
              : !currentServices.items.length ? <p className="text-sm text-gray-600">Chưa có dịch vụ.</p>
              : <ul className="divide-y divide-emerald-100">
                {currentServices.items.map(service => <li key={service.id} className="flex items-center justify-between gap-2 py-3 text-sm">
                  <div><strong>{service.ten}</strong><p className="text-xs text-gray-600">{vnd.format(service.so_tien)} / {serviceMethods[service.cach_tinh] ?? service.cach_tinh}</p></div>
                  {canWrite && <button type="button" disabled={managing} className="min-h-9 text-sm text-emerald-900 underline" aria-label={`Sửa dịch vụ ${service.ten}`} onClick={() => void onManage('dichvu', selected, service.id)}>Sửa</button>}
                </li>)}
              </ul>}
          </details>
          {!isTenant && <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 id="danh-sach-phong" ref={roomListHeading} tabIndex={-1} className="scroll-mt-28 font-semibold text-emerald-950">Phòng trọ</h3>
              {canWrite && <button type="button" disabled={managing} className="min-h-11 px-2 text-sm text-emerald-900 underline" onClick={() => void onManage('phong', selected)}>Thêm phòng</button>}
            </div>
            <label className="mb-3 block text-sm">Tình trạng phòng
              <select className={inputClass} value={filter} onChange={event => setFilter(event.target.value)}>
                <option value="">Tất cả phòng</option><option value="trong">Trống</option><option value="con_cho">Còn chỗ</option><option value="du_nguoi">Đã đủ người</option><option value="bao_tri">Bảo trì</option>
              </select>
            </label>
            {!currentRooms ? <p role="status" className="text-sm">Đang tải phòng…</p>
              : currentRooms.error ? <p role="alert" className="text-sm text-red-800">Không tải được danh sách phòng.</p>
              : !visible.length ? <p className="text-sm text-gray-600">Chưa có phòng phù hợp.</p>
              : <ul className="divide-y divide-emerald-100">
                {visible.map(room => {
                  const count = occupants(room)
                  return <li key={room.id} className="flex items-center justify-between gap-2 py-3 text-sm">
                    <div><strong className="text-emerald-950">{room.so_phong}</strong>
                      {room.tang != null && <p className="text-xs text-gray-600">Tầng {room.tang}</p>}
                      {room.dien_tich_m2 != null && <p className="text-xs text-gray-600">{room.dien_tich_m2} m²</p>}
                    </div>
                    <div className="text-right"><p>{statuses[room.trang_thai] ?? room.trang_thai}</p><p className="text-xs text-gray-600">{count == null ? `Tối đa ${room.so_nguoi_toi_da} người` : `${count}/${room.so_nguoi_toi_da} người`}</p>
                      {canWrite && <button type="button" disabled={managing} className="min-h-9 text-sm text-emerald-900 underline" aria-label={`Sửa phòng ${room.so_phong}`} onClick={() => void onManage('phong', selected, room.id)}>Sửa</button>}
                    </div>
                  </li>
                })}
              </ul>}
          </div>}

        </div>
      </aside>}
    </div>
  </section>
}
