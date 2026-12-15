
import { useRef, useState, type ChangeEvent } from 'react'
import {
  ISSUE_MEDIA_ACCEPT,
  ISSUE_MEDIA_HELP,
  validateMediaFiles,
  validateVideoDuration,
  readVideoDuration,
} from './issueMediaValidation'
import { IssueMediaPreview } from './IssueMedia'

type Props = {
  files: File[]
  disabled: boolean
  onChange: (files: File[]) => void
  onChecking: (checking: boolean) => void
}

export function IssueEvidencePicker({
  files,
  disabled,
  onChange,
  onChecking,
}: Props) {
  const pending = useRef(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const [checking, setChecking] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')

  async function chonTep(event: ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(event.target.files ?? [])

    // Cho phép chọn lại cùng một file
    event.target.value = ''

    if (!selected.length || pending.current) return

    pending.current = true
    setChecking(true)
    onChecking(true)

    // Xóa thông báo lỗi cũ, không gọi popup
    setErrorMessage('')

    try {
      // Gộp các tệp đã chọn với các tệp mới
      const next = [...files, ...selected]

      // Kiểm tra định dạng và giới hạn tệp
      validateMediaFiles(next)

      // Kiểm tra thời lượng video
      for (const file of selected) {
        if (file.type.startsWith('video/')) {
          const duration = await readVideoDuration(file)
          validateVideoDuration(duration)
        }
      }

      onChange(next)
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Không thể đọc tệp đã chọn.',
      )
    } finally {
      pending.current = false
      setChecking(false)
      onChecking(false)
    }
  }

  function xoaTep(index: number) {
    onChange(files.filter((_, i) => i !== index))
    setErrorMessage('')
  }

  return (
    <div className="space-y-3">
      <div>
        <label className="block text-sm font-semibold text-gray-800">
          Ảnh/video minh chứng xử lý
        </label>

        <p className="mt-1 text-xs text-gray-500">
          Bạn có thể chọn nhiều ảnh cùng lúc hoặc thêm ảnh nhiều lần.
        </p>
      </div>

      <input
        ref={inputRef}
        type="file"
        multiple
        accept={ISSUE_MEDIA_ACCEPT}
        disabled={disabled || checking}
        onChange={chonTep}
        className="hidden"
      />

      <button
        type="button"
        disabled={disabled || checking}
        onClick={() => inputRef.current?.click()}
        className="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-blue-300 bg-blue-50 px-4 py-5 text-blue-700 transition hover:bg-blue-100 disabled:opacity-50"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="25"
          height="25"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <rect x="3" y="3" width="18" height="18" rx="2" />
          <circle cx="8.5" cy="8.5" r="1.5" />
          <path d="m21 15-5-5L5 21" />
        </svg>

        <span className="font-semibold">
          {checking ? 'Đang kiểm tra...' : 'Thêm nhiều ảnh/video'}
        </span>
      </button>

      <p className="text-xs text-gray-500">
        {ISSUE_MEDIA_HELP}
      </p>

      {checking && (
        <p role="status" className="text-sm text-blue-600">
          Đang kiểm tra tệp, vui lòng chờ...
        </p>
      )}

      {/* HIỂN THỊ LỖI NGAY TẠI KHU VỰC CHỌN TỆP */}
      {errorMessage && (
        <p
          role="alert"
          className="rounded-lg bg-red-50 p-3 text-sm text-red-600"
        >
          {errorMessage}
        </p>
      )}

      {/* DANH SÁCH ẢNH ĐÃ CHỌN */}
      {files.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-semibold text-gray-800">
              Danh sách minh chứng
            </h4>

            <span className="rounded-full bg-blue-100 px-3 py-1 text-xs font-semibold text-blue-700">
              {files.length} tệp
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {files.map((file, index) => (
              <div
                key={`${file.name}-${index}`}
                className="min-w-0 overflow-hidden rounded-xl border bg-white p-2 shadow-sm"
              >
                <IssueMediaPreview file={file} />

                <p
                  className="mt-2 truncate text-xs text-gray-600"
                  title={file.name}
                >
                  {file.name}
                </p>

                <p className="mt-1 text-xs text-gray-400">
                  {(file.size / 1024 / 1024).toFixed(2)} MB
                </p>

                <button
                  type="button"
                  disabled={disabled || checking}
                  onClick={() => xoaTep(index)}
                  className="mt-2 w-full rounded-lg bg-red-50 py-2 text-xs font-medium text-red-600 hover:bg-red-100 disabled:opacity-50"
                >
                  Xóa ảnh
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {files.length === 0 && (
        <p className="rounded-lg bg-gray-50 p-3 text-center text-sm text-gray-500">
          Chưa chọn ảnh/video minh chứng.
        </p>
      )}
    </div>
  )
}
