
import { IssueEvidencePicker } from './IssueEvidencePicker'
import { mediaExtensions } from './issueMediaValidation'
import { IssueMedia } from './IssueMedia'

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useParams } from 'react-router-dom'
import { supabase } from '../../services/supabase'
import { useAuth } from '../auth/useAuth'
import { messagesReadEvent } from '../messages/messageRead'
import { NHAN_TRANG_THAI_SU_CO } from '../../utils/suCo'
import type { TrangThaiSuCo } from '../../types'

type SuCoItem = {
  id: string
  phong_id: string
  nguoi_thue_id: string | null
  tieu_de: string
  mo_ta: string
  anh_urls: string[]
  minh_chung_xu_ly: string[]
  chi_phi_sua_chua: number
  ghi_chu_xu_ly: string | null
  trang_thai: TrangThaiSuCo
  phan_loai: string
  tao_luc: string
}

type LichSuItem = {
  id: string
  tu_trang_thai: TrangThaiSuCo | null
  den_trang_thai: TrangThaiSuCo
  ghi_chu: string | null
  chi_phi_sua_chua: number | null
  tao_luc: string
}

type PhongItem = {
  id: string
  so_phong: string
  tang: number
}

const NHAN_PHAN_LOAI: Record<string, string> = {
  dien: 'Điện',
  nuoc: 'Nước',
  may_lanh: 'Máy lạnh',
  noi_that: 'Nội thất',
  mang: 'Mạng Internet',
  khac: 'Khác',
}

const CAC_TRANG_THAI: TrangThaiSuCo[] = [
  'cho_tiep_nhan',
  'dang_xu_ly',
  'chua_the_xu_ly',
  'hoan_tat',
  'da_huy',
]

type ThongBao = {
  loai: 'error' | 'success'
  noiDung: string
}

export default function IssueManagementPage() {
  const { user } = useAuth()
  const { issueId } = useParams()
  const historySection = useRef<HTMLDivElement>(null)

  const [danhSach, setDanhSach] = useState<SuCoItem[]>([])
  const [danhSachPhong, setDanhSachPhong] = useState<PhongItem[]>([])
  const [dangTai, setDangTai] = useState(true)
  const [loi, setLoi] = useState('')
  const [suCoChon, setSuCoChon] = useState<SuCoItem | null>(null)

  const [trangThaiMoi, setTrangThaiMoi] =
    useState<TrangThaiSuCo>('dang_xu_ly')
  const [ghiChu, setGhiChu] = useState('')
  const [chiPhi, setChiPhi] = useState('0')
  const [dangCapNhat, setDangCapNhat] = useState(false)

  const [lichSu, setLichSu] = useState<LichSuItem[]>([])
  const [proofFiles, setProofFiles] = useState<File[]>([])
  const [proofUrls, setProofUrls] = useState<string[]>([])
  const [checkingProof, setCheckingProof] = useState(false)
  const [anhDaKy, setAnhDaKy] = useState<string[]>([])

  const [thongBao, setThongBao] = useState<ThongBao | null>(null)

  // HIỂN THỊ POPUP LỖI
  function hienThiLoi(message: string) {
    // Không mở popup nếu nhận thông báo rỗng
    if (!message.trim()) return

    setLoi(message)
    setThongBao({
      loai: 'error',
      noiDung: message,
    })
  }

  // HIỂN THỊ POPUP THÀNH CÔNG
  function hienThiThanhCong(message: string) {
    setLoi('')
    setThongBao({
      loai: 'success',
      noiDung: message,
    })
  }

  // LẤY NỘI DUNG LỖI
  function layThongBaoLoi(error: unknown): string {
    if (
      error &&
      typeof error === 'object' &&
      'message' in error
    ) {
      return String(error.message)
    }

    return 'Đã xảy ra lỗi. Vui lòng thử lại.'
  }

  // TẢI DANH SÁCH SỰ CỐ
  async function taiDanhSach() {
    setDangTai(true)
    setLoi('')

    try {
      const { data, error } = await supabase
        .from('su_co')
        .select('*')
        .order('tao_luc', { ascending: false })

      if (error) throw error

      const suCoList = (data ?? []) as SuCoItem[]
      setDanhSach(suCoList)

      const linked = issueId
        ? suCoList.find(item => item.id === issueId)
        : undefined

      if (linked) {
        void moChiTiet(linked)
      }

      const phongIds = [...new Set(suCoList.map(item => item.phong_id))]

      if (phongIds.length > 0) {
        const { data: phongData, error: phongError } = await supabase
          .from('phong_tro')
          .select('id, so_phong, tang')
          .in('id', phongIds)

        if (phongError) throw phongError

        setDanhSachPhong((phongData ?? []) as PhongItem[])
      } else {
        setDanhSachPhong([])
      }
    } catch (error) {
      hienThiLoi(layThongBaoLoi(error))
    } finally {
      setDangTai(false)
    }
  }

  useEffect(() => {
    void taiDanhSach()
  }, [issueId])

  const selectedIssueId = suCoChon?.id
  useEffect(() => {
    if (!issueId || selectedIssueId !== issueId) return
    const frame = window.requestAnimationFrame(() => historySection.current?.focus())
    return () => window.cancelAnimationFrame(frame)
  }, [issueId, selectedIssueId])

  // MỞ POPUP CHI TIẾT SỰ CỐ
  async function moChiTiet(item: SuCoItem) {
    setSuCoChon(item)
    if (user) {
      void supabase.from('thong_bao').update({ doc_luc: new Date().toISOString() })
        .eq('nguoi_nhan_id', user.id).eq('loai', 'su_co').is('doc_luc', null)
        .contains('du_lieu', { su_co_id: item.id }).then(({ error }) => {
          if (!error) window.dispatchEvent(new Event(messagesReadEvent))
        })
    }

    setTrangThaiMoi(
      item.trang_thai === 'cho_tiep_nhan'
        ? 'dang_xu_ly'
        : item.trang_thai
    )

    setGhiChu(item.ghi_chu_xu_ly ?? '')
    setChiPhi(String(item.chi_phi_sua_chua ?? 0))
    setLichSu([])
    setAnhDaKy([])
    setProofFiles([])
    setProofUrls([])
    setLoi('')

    try {
      // TẢI MINH CHỨNG ĐÃ XỬ LÝ
      if (item.minh_chung_xu_ly?.length) {
        const result = await supabase.storage
          .from('anh-su-co')
          .createSignedUrls(item.minh_chung_xu_ly, 3600)

        if (result.error) throw result.error

        setProofUrls(
          result.data
            ?.map(file => file.signedUrl)
            .filter((url): url is string => Boolean(url)) ?? []
        )
      }

      // TẢI LỊCH SỬ XỬ LÝ
      const { data: historyData, error: historyError } = await supabase
        .from('lich_su_su_co')
        .select('*')
        .eq('su_co_id', item.id)
        .order('tao_luc', { ascending: false })

      if (historyError) throw historyError

      setLichSu((historyData ?? []) as LichSuItem[])

      // TẢI ẢNH SỰ CỐ
      if (item.anh_urls?.length) {
        const ketQuaAnh = await Promise.all(
          item.anh_urls.map(path =>
            supabase.storage
              .from('anh-su-co')
              .createSignedUrl(path, 3600)
          )
        )

        const anhLoi = ketQuaAnh.find(result => result.error)

        if (anhLoi?.error) throw anhLoi.error

        setAnhDaKy(
          ketQuaAnh
            .map(result => result.data?.signedUrl)
            .filter((url): url is string => Boolean(url))
        )
      }
    } catch (error) {
      hienThiLoi(layThongBaoLoi(error))
    }
  }

  // CẬP NHẬT XỬ LÝ SỰ CỐ
  async function capNhatSuCo() {
    if (!suCoChon || !user || dangCapNhat || checkingProof) return

    const chiPhiSo = Number(chiPhi)

    if (!Number.isFinite(chiPhiSo) || chiPhiSo < 0) {
      hienThiLoi('Chi phí sửa chữa phải là số không âm.')
      return
    }

    if (trangThaiMoi === 'chua_the_xu_ly' && !ghiChu.trim()) {
      hienThiLoi('Vui lòng nhập lý do chưa thể xử lý.')
      return
    }

    if (
      trangThaiMoi === 'hoan_tat' &&
      !proofFiles.length &&
      !suCoChon.minh_chung_xu_ly?.length
    ) {
      hienThiLoi('Cần ảnh hoặc video chứng minh đã xử lý.')
      return
    }

    setDangCapNhat(true)
    setLoi('')

    const uploaded: string[] = []

    try {
      // TẢI ẢNH/VIDEO MINH CHỨNG LÊN STORAGE
      for (const file of proofFiles) {
        const extension = mediaExtensions[file.type]

        if (!extension) {
          throw new Error('Định dạng tệp minh chứng không hợp lệ.')
        }

        const path = `${suCoChon.phong_id}/xu-ly/${suCoChon.id}/${crypto.randomUUID()}.${extension}`

        const result = await supabase.storage
          .from('anh-su-co')
          .upload(path, file, {
            contentType: file.type,
            upsert: false,
          })

        if (result.error) throw result.error

        uploaded.push(path)
      }

      // GỌI RPC CẬP NHẬT
      const { error } = await supabase.rpc('cap_nhat_xu_ly_su_co', {
        p_su_co_id: suCoChon.id,
        p_trang_thai: trangThaiMoi,
        p_ghi_chu_xu_ly: ghiChu.trim() || null,
        p_chi_phi_sua_chua: chiPhiSo,
        p_minh_chung: uploaded.length ? uploaded : null,
      })

      if (error) throw error

      const idSuCo = suCoChon.id

      setProofFiles([])

      // TẢI LẠI DANH SÁCH
      await taiDanhSach()

      // TẢI LẠI CHI TIẾT
      const { data, error: detailError } = await supabase
        .from('su_co')
        .select('*')
        .eq('id', idSuCo)
        .single()

      if (detailError) {
        hienThiThanhCong(
          'Cập nhật thành công! Không thể tải lại chi tiết sự cố.'
        )
        return
      }

      if (data) {
        await moChiTiet(data as SuCoItem)
      }

      hienThiThanhCong('Cập nhật xử lý sự cố thành công!')
    } catch (error) {
      hienThiLoi(layThongBaoLoi(error))
    } finally {
      setDangCapNhat(false)
    }
  }

  // LẤY TÊN PHÒNG
  function tenPhong(phongId: string) {
    const phong = danhSachPhong.find(item => item.id === phongId)

    return phong
      ? `Phòng ${phong.so_phong} - Tầng ${phong.tang}`
      : 'Không xác định'
  }

  // ĐỊNH DẠNG NGÀY
  function dinhDangNgay(value: string) {
    return new Date(value).toLocaleString('vi-VN')
  }

  // KIỂM TRA QUYỀN
  if (
    user &&
    user.vaiTro !== 'chu_tro' &&
    user.vaiTro !== 'quan_ly' &&
    user.vaiTro !== 'quan_tri'
  ) {
    return <p className="p-4">Bạn không có quyền quản lý sự cố.</p>
  }

  return (
    <div className="w-full max-w-4xl p-6 mx-auto space-y-4">

      {/* POPUP THÔNG BÁO LỖI / THÀNH CÔNG */}
      {thongBao &&
        createPortal(
          <div
            className="fixed inset-0 z-[100000] flex items-center justify-center bg-black/50 p-4"
            onClick={() => setThongBao(null)}
          >
            <div
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="thong-bao-title"
              onClick={e => e.stopPropagation()}
              className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl"
            >
              <div className="flex flex-col items-center text-center">

                <div
                  className={`mb-4 flex h-16 w-16 items-center justify-center rounded-full ${
                    thongBao.loai === 'error'
                      ? 'bg-red-100 text-red-600'
                      : 'bg-green-100 text-green-600'
                  }`}
                >
                  {thongBao.loai === 'error' ? (
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      width="34"
                      height="34"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <circle cx="12" cy="12" r="10" />
                      <path d="m15 9-6 6" />
                      <path d="m9 9 6 6" />
                    </svg>
                  ) : (
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      width="34"
                      height="34"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                      <path d="m9 11 3 3L22 4" />
                    </svg>
                  )}
                </div>

                <h2
                  id="thong-bao-title"
                  className={`text-xl font-bold ${
                    thongBao.loai === 'error'
                      ? 'text-red-600'
                      : 'text-green-600'
                  }`}
                >
                  {thongBao.loai === 'error'
                    ? 'Có lỗi xảy ra!'
                    : 'Thành công!'}
                </h2>

                <p className="mt-3 text-sm leading-relaxed text-gray-600 whitespace-pre-wrap">
                  {thongBao.noiDung}
                </p>

                <button
                  type="button"
                  autoFocus
                  onClick={() => setThongBao(null)}
                  className={`mt-6 w-full rounded-lg py-3 font-semibold text-white transition ${
                    thongBao.loai === 'error'
                      ? 'bg-red-600 hover:bg-red-700'
                      : 'bg-green-600 hover:bg-green-700'
                  }`}
                >
                  OK
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* TIÊU ĐỀ TRANG */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Quản lý sự cố</h1>
          <p className="text-sm text-gray-500">
            Theo dõi và cập nhật tình trạng sửa chữa
          </p>
        </div>

        <button
          type="button"
          onClick={() => void taiDanhSach()}
          className="border rounded-lg px-3 py-2 text-sm hover:bg-gray-100"
        >
          Làm mới
        </button>
      </div>

      {/* THÔNG BÁO LỖI TRÊN TRANG */}
      {loi && (
        <div className="rounded-lg bg-red-50 text-red-700 p-3 text-sm">
          {loi}
        </div>
      )}

      {/* DANH SÁCH SỰ CỐ */}
      {dangTai ? (
        <p className="text-gray-500">Đang tải danh sách sự cố...</p>
      ) : danhSach.length === 0 ? (
        <div className="bg-white rounded-xl border p-6 text-center text-gray-500">
          Chưa có báo cáo sự cố nào.
        </div>
      ) : (
        <div className="space-y-2">
          {danhSach.map(item => (
            <button
              type="button"
              key={item.id}
              onClick={() => void moChiTiet(item)}
              className={`w-full text-left border rounded-lg px-3 py-2 transition ${
                suCoChon?.id === item.id
                  ? 'border-blue-500 bg-blue-50'
                  : 'bg-white hover:border-blue-400'
              }`}
            >
              <div className="flex justify-between items-center gap-2">
                <div className="min-w-0">
                  <h2 className="font-semibold text-sm truncate">
                    {item.tieu_de}
                  </h2>

                  <p className="text-xs text-gray-500 mt-1">
                    {tenPhong(item.phong_id)} ·{' '}
                    {NHAN_PHAN_LOAI[item.phan_loai] ?? item.phan_loai}
                  </p>

                  <p className="text-xs text-gray-400 mt-1">
                    {dinhDangNgay(item.tao_luc)}
                  </p>
                </div>

                <span className="shrink-0 text-xs bg-blue-50 text-blue-700 rounded-full px-2 py-1">
                  {NHAN_TRANG_THAI_SU_CO[item.trang_thai]}
                </span>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* POPUP CHI TIẾT SỰ CỐ */}
      {suCoChon &&
        createPortal(
          <div
            className="fixed inset-0 z-[99990] flex items-center justify-center bg-black/50 p-3 sm:p-5"
            onClick={() => {
              if (!dangCapNhat) setSuCoChon(null)
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="chi-tiet-su-co-title"
              onClick={e => e.stopPropagation()}
              className="relative w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-2xl bg-white p-4 shadow-2xl sm:p-6"
            >
              {/* TIÊU ĐỀ POPUP */}
              <div className="sticky top-0 z-10 -mx-4 -mt-4 mb-4 flex items-center justify-between gap-3 border-b bg-white px-4 py-3 sm:-mx-6 sm:-mt-6 sm:px-6">
                <h2
                  id="chi-tiet-su-co-title"
                  className="text-lg font-bold"
                >
                  Chi tiết sự cố
                </h2>

                <button
                  type="button"
                  disabled={dangCapNhat}
                  onClick={() => {
                    setSuCoChon(null)
                    setLoi('')
                  }}
                  className="shrink-0 rounded-lg border px-4 py-2 text-sm font-medium hover:bg-gray-100 disabled:opacity-50"
                >
                  Đóng
                </button>
              </div>

              <div className="space-y-4">

                {/* LÝ DO BÁO CÁO */}
                <div>
                  <p className="font-semibold">
                    {suCoChon.tieu_de}
                  </p>

                  <p className="text-sm text-gray-500">
                    {tenPhong(suCoChon.phong_id)}
                  </p>

                  <div className="mt-3 rounded-lg bg-gray-50 p-3">
                    <p className="mb-1 text-sm font-medium">
                      Lý do báo cáo
                    </p>

                    <p className="whitespace-pre-wrap text-sm">
                      {suCoChon.mo_ta}
                    </p>
                  </div>
                </div>

                {/* ẢNH SỰ CỐ */}
                {anhDaKy.length > 0 && (
                  <div>
                    <p className="mb-2 font-medium">
                      Ảnh và video sự cố
                    </p>

                    <div className="grid grid-cols-2 gap-2">
                      {anhDaKy.map((url, index) => (
                        <IssueMedia key={index} url={url} />
                      ))}
                    </div>
                  </div>
                )}

                {/* MINH CHỨNG ĐÃ XỬ LÝ */}
                {proofUrls.length > 0 && (
                  <section>
                    <h3 className="mb-2 font-medium">
                      Minh chứng đã xử lý
                    </h3>

                    <div className="grid grid-cols-2 gap-3">
                      {proofUrls.map(url => (
                        <IssueMedia key={url} url={url} />
                      ))}
                    </div>
                  </section>
                )}

                {/* CẬP NHẬT XỬ LÝ */}
                <fieldset
                  disabled={user?.vaiTro === 'quan_tri'}
                  className="space-y-3 border-t pt-4 disabled:opacity-60"
                >
                  {user?.vaiTro === 'quan_tri' && (
                    <p className="text-sm">
                      Quản trị viên chỉ xem. Quản lý khu trọ phụ trách xử lý sự cố.
                    </p>
                  )}

                  <h3 className="font-semibold">
                    Cập nhật xử lý
                  </h3>

                  <div>
                    <label className="mb-1 block text-sm font-medium">
                      Trạng thái
                    </label>

                    <select
                      value={trangThaiMoi}
                      onChange={e =>
                        setTrangThaiMoi(e.target.value as TrangThaiSuCo)
                      }
                      className="w-full rounded-lg border p-2"
                    >
                      {CAC_TRANG_THAI.map(status => (
                        <option key={status} value={status}>
                          {NHAN_TRANG_THAI_SU_CO[status]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-sm font-medium">
                      Ghi chú xử lý / Lý do
                    </label>

                    <textarea
                      value={ghiChu}
                      onChange={e => setGhiChu(e.target.value)}
                      rows={3}
                      className="w-full rounded-lg border p-2"
                      placeholder="Nhập ghi chú xử lý..."
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-sm font-medium">
                      Phí sửa chữa thu cùng tiền phòng (VNĐ)
                    </label>

                    <input
                      type="number"
                      min="0"
                      value={chiPhi}
                      onChange={e => setChiPhi(e.target.value)}
                      className="w-full rounded-lg border p-2"
                    />
                  </div>

                  <p className="text-xs text-gray-500">
                    Để 0 nếu không thu người thuê. Khi hoàn tất, phí được cộng một
                    lần vào hóa đơn nháp từ kỳ hiện tại; nếu đã phát hành sẽ thu ở kỳ sau.
                  </p>

                  {/* CHỌN ẢNH/VIDEO MINH CHỨNG */}
                  <IssueEvidencePicker
                    files={proofFiles}
                    disabled={dangCapNhat}
                    onChange={setProofFiles}
                    onChecking={setCheckingProof}
                  />

                  {/* NÚT LƯU */}
                  <button
                    type="button"
                    onClick={() => void capNhatSuCo()}
                    disabled={dangCapNhat || checkingProof}
                    className="w-full rounded-lg bg-blue-600 py-3 font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                  >
                    {dangCapNhat
                      ? 'Đang cập nhật...'
                      : 'Lưu cập nhật'}
                  </button>
                </fieldset>

                {/* LỊCH SỬ XỬ LÝ */}
                <div ref={historySection} id="lich-su-su-co" tabIndex={-1} aria-labelledby="lich-su-su-co-title" className="border-t pt-4">
                  <h3 id="lich-su-su-co-title" className="mb-3 font-semibold">
                    Lịch sử xử lý
                  </h3>

                  {lichSu.length === 0 ? (
                    <p className="text-sm text-gray-500">
                      Chưa có lịch sử xử lý.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {lichSu.map(item => (
                        <div
                          key={item.id}
                          className="border-l-2 border-blue-300 pl-3"
                        >
                          <p className="text-sm font-medium">
                            {item.tu_trang_thai
                              ? NHAN_TRANG_THAI_SU_CO[item.tu_trang_thai]
                              : 'Tạo mới'}
                            {' → '}
                            {NHAN_TRANG_THAI_SU_CO[item.den_trang_thai]}
                          </p>

                          {item.ghi_chu && (
                            <p className="text-sm text-gray-600">
                              {item.ghi_chu}
                            </p>
                          )}

                          {item.chi_phi_sua_chua !== null && (
                            <p className="text-sm text-gray-600">
                              Chi phí:{' '}
                              {Number(item.chi_phi_sua_chua).toLocaleString('vi-VN')} VNĐ
                            </p>
                          )}

                          <p className="mt-1 text-xs text-gray-400">
                            {dinhDangNgay(item.tao_luc)}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  )
}
