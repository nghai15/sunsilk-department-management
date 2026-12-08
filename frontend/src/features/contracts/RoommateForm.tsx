import { useEffect, useState, type FormEvent } from 'react'
import { errorMessage, inputClass, primaryClass } from '../../components/Modal'
import { supabase } from '../../services/supabase'

type Tenant = { id: string; ho_ten: string; so_dien_thoai: string }

export function RoommateForm({ contractId, primaryId, occupantCount, capacity, onSaved }: {
  contractId: string; primaryId: string; occupantCount: number; capacity: number; onSaved: (count: number) => void
}) {
  const [tenants, setTenants] = useState<Tenant[]>([])
  const [roommates, setRoommates] = useState<string[]>([])
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    void Promise.all([
      supabase.from('nguoi_o_cung').select('nguoi_dung_id').eq('hop_dong_id', contractId).order('tao_luc'),
      supabase.from('nguoi_dung').select('id,ho_ten,so_dien_thoai').eq('vai_tro', 'nguoi_thue').eq('dang_hoat_dong', true).neq('id', primaryId).order('ho_ten'),
    ]).then(([linked, accounts]) => {
      if (cancelled) return
      if (linked.error || accounts.error) { setError('Không tải được thông tin người ở cùng.'); return }
      setTenants(accounts.data)
      setRoommates(linked.data.map(row => row.nguoi_dung_id))
      setReady(true)
    })
    return () => { cancelled = true }
  }, [contractId, primaryId])

  async function link(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || roommates.length + 1 >= capacity) return
    const id = String(new FormData(event.currentTarget).get('resident') ?? '')
    setBusy(true)
    setError('')
    try {
      const { error } = await supabase.rpc('them_nguoi_o_cung', { p_hop_dong_id: contractId, p_nguoi_dung_id: id })
      if (error) { setError(errorMessage(error)); return }
      setRoommates(current => [...current, id])
      onSaved(Math.max(occupantCount, roommates.length + 2))
    } finally {
      setBusy(false)
    }
  }

  const available = tenants.filter(tenant => !roommates.includes(tenant.id))
  return <section className="mt-5 space-y-3 border-t border-gray-200 pt-4">
    <h3 className="font-semibold">Người ở cùng</h3>
    {!ready && !error && <p role="status" className="text-sm">Đang tải…</p>}
    {roommates.length > 0 && <ul className="list-inside list-disc text-sm">
      {roommates.map(id => <li key={id}>{tenants.find(tenant => tenant.id === id)?.ho_ten ?? 'Tài khoản người ở cùng'}</li>)}
    </ul>}
    {ready && roommates.length + 1 < capacity && <form onSubmit={link} className="space-y-3">
      <label className="block text-sm">Tài khoản người ở cùng
        <select name="resident" required defaultValue="" disabled={busy} className={inputClass}>
          <option value="" disabled>Chọn tài khoản</option>
          {available.map(tenant => <option key={tenant.id} value={tenant.id}>{tenant.ho_ten} · {tenant.so_dien_thoai}</option>)}
        </select>
      </label>
      <p className="text-sm text-gray-600">Tạo tài khoản trong mục Người thuê nếu chưa có. Người ở cùng dùng chung các hóa đơn phát hành sau khi liên kết.</p>
      <button disabled={busy || !available.length} className={primaryClass}>{busy ? 'Đang liên kết…' : 'Thêm người ở cùng'}</button>
    </form>}
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
  </section>
}
