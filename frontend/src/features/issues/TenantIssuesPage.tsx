import { IssueMedia } from './IssueMedia'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase } from '../../services/supabase'
import { useAuth } from '../auth/useAuth'
import { NHAN_TRANG_THAI_SU_CO } from '../../utils/suCo'
import type { TrangThaiSuCo } from '../../types'
import { Modal, errorMessage, primaryClass } from '../../components/Modal'
import IssueManagementPage from './IssueManagementPage'

type Issue = { id: string; tieu_de: string; mo_ta: string; trang_thai: TrangThaiSuCo; ghi_chu_xu_ly: string | null; tao_luc: string; anh_urls: string[]; minh_chung_xu_ly: string[]; chi_phi_sua_chua: number; phong_tro: { so_phong: string } | null }
export default function TenantIssuesPage() {
  const { user } = useAuth()
  return user?.vaiTro === 'nguoi_thue' ? <TenantIssueList /> : <IssueManagementPage />
}
function TenantIssueList() {
  const { issueId } = useParams()
  const [rows, setRows] = useState<Issue[]>([])
  const [selected, setSelected] = useState<Issue>()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    let cancelled = false
    void supabase.from('su_co').select('*,phong_tro(so_phong)').order('tao_luc', { ascending: false }).then(({ data, error: err }) => {
      if (cancelled) return
      if (err) setError(errorMessage(err))
      else {
        setRows(data ?? [])
        setError('')
        if (issueId) setSelected(data?.find(issue => issue.id === issueId))
      }
      setLoading(false)
    })
    return () => { cancelled = true }
  }, [issueId, revision])

  return <main className="p-4 sm:p-6">
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-semibold text-emerald-950">Sự cố của bạn</h1>
      <Link className={primaryClass} to="/issues/new">+ Báo sự cố</Link>
    </div>
    {error && <p role="alert" className="my-4 text-red-700">{error}</p>}
    <button type="button" className="mb-3 min-h-11 text-sm text-emerald-900 underline" onClick={() => setRevision(n => n + 1)}>Làm mới</button>
    {loading ? <p role="status">Đang tải…</p> : <div className="space-y-3">
      {rows.map(issue => <button key={issue.id} className="block w-full rounded-xl border border-emerald-100 bg-white p-4 text-left hover:bg-emerald-50 sm:p-5" onClick={() => setSelected(issue)}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <span className="min-w-0 break-words font-semibold text-emerald-950">{issue.tieu_de}</span>
          <IssueStatus status={issue.trang_thai} />
        </div>
        <p className="mt-2 text-sm text-gray-600">Phòng {issue.phong_tro?.so_phong} · {new Date(issue.tao_luc).toLocaleString('vi-VN')}</p>
      </button>)}
      {!rows.length && !error && <p>Chưa có báo cáo sự cố.</p>}
    </div>}
    {selected && <IssueDetails key={selected.id} issue={selected} onClose={() => setSelected(undefined)} />}
  </main>
}

type HistoryEntry = { id: string; tao_luc: string; den_trang_thai: TrangThaiSuCo; ghi_chu: string | null }

function IssueStatus({ status }: { status: TrangThaiSuCo }) {
  return <span className="inline-flex rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-900">{NHAN_TRANG_THAI_SU_CO[status]}</span>
}

async function loadIssueMedia(paths: string[], failureMessage: string) {
  if (!paths.length) return { urls: [], error: '' }
  const { data, error } = await supabase.storage.from('anh-su-co').createSignedUrls(paths, 600)
  const urls = (data ?? []).flatMap(file => file.signedUrl ? [file.signedUrl] : [])
  return { urls, error: error || urls.length !== paths.length ? failureMessage : '' }
}

function IssueDetails({ issue, onClose }: { issue: Issue; onClose: () => void }) {
  const [images, setImages] = useState<Awaited<ReturnType<typeof loadIssueMedia>>>()
  const [proofs, setProofs] = useState<Awaited<ReturnType<typeof loadIssueMedia>>>()
  const [history, setHistory] = useState<{ entries: HistoryEntry[]; error: boolean }>()
  const hasImages = Boolean(issue.anh_urls?.length)
  const hasProofs = Boolean(issue.minh_chung_xu_ly?.length)

  useEffect(() => {
    let cancelled = false
    void loadIssueMedia(issue.anh_urls ?? [], 'Không tải được đầy đủ ảnh và video báo cáo.').then(result => {
      if (!cancelled) setImages(result)
    })
    void loadIssueMedia(issue.minh_chung_xu_ly ?? [], 'Không tải được đầy đủ minh chứng xử lý.').then(result => {
      if (!cancelled) setProofs(result)
    })
    void supabase.from('lich_su_su_co').select('id,tao_luc,den_trang_thai,ghi_chu')
      .eq('su_co_id', issue.id).order('tao_luc', { ascending: false }).then(({ data, error }) => {
        if (!cancelled) setHistory({ entries: data ?? [], error: Boolean(error) })
      })
    return () => { cancelled = true }
  }, [issue])

  return <Modal title={issue.tieu_de} onClose={onClose}>
    <div className="space-y-5 text-sm text-gray-700">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <IssueStatus status={issue.trang_thai} />
        {issue.phong_tro && <span>Phòng {issue.phong_tro.so_phong}</span>}
      </div>
      <p className="whitespace-pre-wrap break-words leading-relaxed">{issue.mo_ta}</p>
      {hasImages && <IssueAttachments title="Ảnh và video báo cáo" media={images} />}
      {issue.ghi_chu_xu_ly && <section className="rounded-xl bg-emerald-50 p-4">
        <h3 className="font-semibold text-emerald-950">Phản hồi</h3>
        <p className="mt-2 whitespace-pre-wrap break-words">{issue.ghi_chu_xu_ly}</p>
      </section>}
      {hasProofs && <IssueAttachments title="Minh chứng xử lý" media={proofs} />}
      {issue.trang_thai === 'hoan_tat' && issue.chi_phi_sua_chua > 0 && <p className="rounded-xl bg-emerald-50 p-4">Phí sửa chữa <strong>{Number(issue.chi_phi_sua_chua).toLocaleString('vi-VN')} đ</strong> được thu chung trên hóa đơn tiền phòng.</p>}
      <section className="border-t border-emerald-100 pt-4">
        <h3 className="font-semibold text-emerald-950">Lịch sử xử lý</h3>
        {!history ? <p role="status" className="mt-2">Đang tải lịch sử…</p>
          : history.error ? <p role="alert" className="mt-2 text-red-700">Không tải được lịch sử xử lý.</p>
          : history.entries.length ? <ol className="mt-2 divide-y divide-emerald-100">
            {history.entries.map(entry => <li key={entry.id} className="py-2">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <span className="font-medium">{NHAN_TRANG_THAI_SU_CO[entry.den_trang_thai]}</span>
                <time dateTime={entry.tao_luc} className="text-xs text-gray-600">{new Date(entry.tao_luc).toLocaleString('vi-VN')}</time>
              </div>
              {entry.ghi_chu && <p className="mt-1 whitespace-pre-wrap break-words">{entry.ghi_chu}</p>}
            </li>)}
          </ol> : <p className="mt-2">Chưa có lịch sử xử lý.</p>}
      </section>
    </div>
  </Modal>
}

function IssueAttachments({ title, media }: { title: string; media?: Awaited<ReturnType<typeof loadIssueMedia>> }) {
  return <section>
    <h3 className="mb-2 font-semibold text-emerald-950">{title}</h3>
    {!media && <p role="status">Đang tải tệp…</p>}
    {media?.error && <p role="alert" className="mb-2 text-red-700">{media.error}</p>}
    {media && media.urls.length > 0 && <div className={media.urls.length > 1 ? 'grid gap-3 sm:grid-cols-2' : 'max-w-md'}>
      {media.urls.map((url, index) => <IssueMedia key={index} url={url} />)}
    </div>}
  </section>
}
