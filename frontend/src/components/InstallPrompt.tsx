import { useState } from 'react'
import { usePWAInstall } from '../hooks/usePWAInstall'

export function InstallPrompt({ className }: { className: string }) {
  const { canInstall, showIOSGuide, install } = usePWAInstall()
  const [showGuide, setShowGuide] = useState(false)

  if (!canInstall && !showIOSGuide) return null

  return (
    <>
      <button type="button" onClick={canInstall ? install : () => setShowGuide(true)} className={className}>
        Cài đặt ứng dụng
        <svg aria-hidden="true" className="ml-auto size-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 3v12m-4-4 4 4 4-4M5 16v4h14v-4" />
        </svg>
      </button>
      {!canInstall && showIOSGuide && showGuide && (
        <div onClick={event => { if (event.target === event.currentTarget) setShowGuide(false) }} className="fixed inset-0 bg-black/50 flex items-end justify-center p-4 z-50">
          <div className="bg-white rounded-xl p-5 w-full max-w-sm space-y-3">
            <h2 className="font-semibold">Cài đặt trên iPhone / iPad</h2>
            <ol className="list-decimal pl-5 text-sm space-y-1">
              <li>Mở trang này bằng <b>Safari</b>.</li>
              <li>Bấm nút <b>Chia sẻ</b> (biểu tượng hình vuông có mũi tên lên).</li>
              <li>Chọn <b>Thêm vào Màn hình chính</b>, rồi bấm <b>Thêm</b>.</li>
            </ol>
            <p className="text-xs text-gray-500">
              Cần cài đặt trước để nhận được thông báo đẩy trên iPhone.
            </p>
            <button onClick={() => setShowGuide(false)} className="w-full border rounded-lg py-2">
              Đã hiểu
            </button>
          </div>
        </div>
      )}
    </>
  )
}
