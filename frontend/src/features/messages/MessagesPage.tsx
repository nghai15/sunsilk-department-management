import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { primaryClass } from '../../components/Modal'
import { supabase } from '../../services/supabase'
import { useAuth } from '../auth/useAuth'
import { devicePushConfigured, enableDevicePush } from '../notifications/devicePush'
import { markMessagesRead, messagesReadEvent } from './messageRead'

type Thread = {
  kenh: 'phong' | 'quan_tri' | 'tat_ca' | 'nguoi_thue'
  luong_id: string
  tieu_de: string
  khu_id: string | null
  ten_khu: string | null
  co_the_gui: boolean
  chua_doc: number
}

type RoomAlert = { id: string; luong_id: string; tieu_de: string; noi_dung: string; duong_dan: string | null; tao_luc: string; doc_luc: string | null }

type Message = {
  id: string
  nguoi_gui_id: string
  ten_nguoi_gui: string
  noi_dung: string
  tao_luc: string
  tep_duong_dan: string | null
  tep_loai: string | null
}

const pageSize = 40
const messageColumns = 'id, nguoi_gui_id, ten_nguoi_gui, noi_dung, tao_luc, tep_duong_dan, tep_loai'
const attachmentBucket = 'tep-tin-nhan'
const maxAttachmentSize = 20 * 1024 * 1024
const attachmentExtensions: Record<string, string> = { 'image/jpeg': 'jpg', 'image/gif': 'gif', 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov' }
const dateTime = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' })
const threadKey = (thread: Thread) => `${thread.kenh}:${thread.luong_id}`
const threadUrl = (thread: Thread) => `/tin-nhan?${new URLSearchParams({ kenh: thread.kenh, luong: thread.luong_id })}`

export default function MessagesPage() {
  const { user } = useAuth()
  const [params] = useSearchParams()
  const [threads, setThreads] = useState<Thread[]>([])
  const [roomAlerts, setRoomAlerts] = useState<RoomAlert[]>([])
  const [alertError, setAlertError] = useState('')
  const [revision, setRevision] = useState(0)
  const [loaded, setLoaded] = useState(false)
  const [listError, setListError] = useState('')
  const [groupExpansion, setGroupExpansion] = useState<Record<string, boolean>>({})
  const landlord = user?.vaiTro === 'chu_tro'
  const isGroupExpanded = (id: string) => groupExpansion[id] ?? !landlord
  const tenant = user?.vaiTro === 'nguoi_thue'
  const threadTitle = (thread: Thread) => tenant && thread.kenh === 'phong' ? `Chủ trọ · ${thread.tieu_de}` : thread.tieu_de
  const selected = threads.find(thread => thread.kenh === params.get('kenh') && thread.luong_id === params.get('luong'))
  const groups = new Map<string, Thread[]>()
  const alertsByThread = new Map<string, RoomAlert[]>()
  for (const alert of roomAlerts) {
    const alerts = alertsByThread.get(alert.luong_id) ?? []
    alerts.push(alert)
    alertsByThread.set(alert.luong_id, alerts)
  }
  for (const thread of threads) {
    if (!thread.khu_id) continue
    const rooms = groups.get(thread.khu_id) ?? []
    rooms.push(thread)
    groups.set(thread.khu_id, rooms)
  }

  useEffect(() => {
    if (!user) return
    const refresh = () => setRevision(value => value + 1)
    const channel = supabase.channel(`message-inbox-${user.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'thong_bao', filter: `nguoi_nhan_id=eq.${user.id}` }, refresh)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'thong_bao', filter: `nguoi_nhan_id=eq.${user.id}` }, refresh)
      .subscribe(status => { if (status === 'SUBSCRIBED') refresh() })
    const timer = window.setInterval(refresh, 15000)
    window.addEventListener('focus', refresh)
    window.addEventListener(messagesReadEvent, refresh)
    return () => {
      void supabase.removeChannel(channel)
      window.clearInterval(timer)
      window.removeEventListener('focus', refresh)
      window.removeEventListener(messagesReadEvent, refresh)
    }
  }, [user?.id])

  useEffect(() => {
    let cancelled = false
    void supabase.rpc('danh_sach_luong_tin_nhan').then(({ data, error }) => {
      if (cancelled) return
      if (error) setListError('Không tải được danh sách cuộc trò chuyện.')
      else { setThreads((data ?? []) as Thread[]); setListError('') }
      setLoaded(true)
    })
    return () => { cancelled = true }
  }, [revision, user?.id])

  useEffect(() => {
    if (!landlord) return
    let cancelled = false
    void supabase.rpc('thong_bao_cua_phong').then(({ data, error }) => {
      if (cancelled) return
      if (error && error.code !== 'PGRST202') setAlertError('Không tải được thông báo của phòng.')
      else {
        setRoomAlerts((data ?? []) as RoomAlert[])
        setAlertError('')
      }
    })
    return () => { cancelled = true }
  }, [landlord, revision, user?.id])

  async function readRoomAlert(id: string) {
    if (!user) return
    const { error } = await supabase.from('thong_bao').update({ doc_luc: new Date().toISOString() })
      .eq('id', id).eq('nguoi_nhan_id', user.id).is('doc_luc', null)
    if (error) { setAlertError('Không đánh dấu được thông báo là đã đọc.'); return }
    setRoomAlerts(current => current.filter(alert => alert.id !== id))
    window.dispatchEvent(new Event(messagesReadEvent))
  }

  function renderThread(thread: Thread) {
    const alerts = thread.kenh === 'phong' ? alertsByThread.get(thread.luong_id) : undefined
    const label = <><span className="min-w-0 break-words">{threadTitle(thread)}{alerts?.length ? <span className="block text-xs">{alerts[0].tieu_de}</span> : null}</span><span className="flex shrink-0 gap-1">
      {thread.chua_doc > 0 && <span aria-label={`${thread.chua_doc} tin chưa đọc`} className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-950">{thread.chua_doc}</span>}
      {alerts?.length ? <span aria-label={`${alerts.length} thông báo phòng chưa đọc`} className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-950">{alerts.length}</span> : null}
    </span></>
    const active = selected && threadKey(selected) === threadKey(thread)
    const row = 'flex min-h-11 items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm'
    return !landlord && thread.kenh === 'phong' && !thread.co_the_gui
      ? <div key={threadKey(thread)} className={`${row} text-gray-500`}>{label}<small>Chưa có người thuê</small></div>
      : <Link key={threadKey(thread)} to={threadUrl(thread)} aria-current={active ? 'page' : undefined} className={`${row} ${active ? 'bg-emerald-900 font-medium text-white' : 'hover:bg-emerald-50'}`}>{label}</Link>
  }

  return <main className="tenant-mobile-page mx-auto max-w-6xl px-4 py-5 sm:p-6">
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <h1 className="tenant-mobile-title text-2xl font-semibold text-emerald-950">Tin nhắn</h1>
      {user && devicePushConfigured && <PushSetup userId={user.id} />}
    </div>
    {listError && <p role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-red-800">{listError} <button className="underline" onClick={() => setRevision(value => value + 1)}>Thử lại</button></p>}
    {alertError && <p role="alert" className="mb-4 text-sm text-red-800">{alertError}</p>}
    <div className="grid overflow-hidden md:min-h-[24rem] rounded-2xl border border-emerald-100 bg-white md:grid-cols-[17rem_minmax(0,1fr)]">
      <nav aria-label="Cuộc trò chuyện" className={`${selected ? 'hidden md:block' : ''} max-h-[70dvh] overflow-y-auto border-emerald-100 p-3 md:border-r`}>
        {!loaded && <p role="status" className="p-3 text-sm text-gray-600">Đang tải cuộc trò chuyện…</p>}
        {loaded && !listError && !threads.length && <p className="p-3 text-sm text-gray-600">Bạn chưa có cuộc trò chuyện nào.</p>}
        {landlord && groups.size > 1 && <div className="flex justify-end">
          <button type="button" className="min-h-11 px-3 text-sm text-emerald-900 underline" onClick={() => {
            const expand = ![...groups.keys()].some(isGroupExpanded)
            setGroupExpansion(Object.fromEntries([...groups.keys()].map(id => [id, expand])))
          }}>{[...groups.keys()].some(isGroupExpanded) ? 'Thu gọn tất cả khu' : 'Mở tất cả khu'}</button>
        </div>}
        {[...groups.entries()].map(([id, rooms]) => {
          const alertCount = rooms.reduce((count, room) => count + (room.kenh === 'phong' ? alertsByThread.get(room.luong_id)?.length ?? 0 : 0), 0)
          return <section key={id} aria-labelledby={`message-property-${id}`} className="mt-2 border-t border-emerald-100 pt-2">
          <h2 id={`message-property-${id}`}>
            <button type="button" aria-expanded={isGroupExpanded(id)} aria-controls={`message-rooms-${id}`}
              className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-sm font-semibold text-emerald-950 hover:bg-emerald-50"
              onClick={() => setGroupExpansion(current => ({ ...current, [id]: !(current[id] ?? !landlord) }))}>
              <span aria-hidden="true">{isGroupExpanded(id) ? '▾' : '▸'}</span>
              {rooms[0].ten_khu}
              {alertCount > 0 && <span aria-label={`${alertCount} thông báo phòng chưa đọc`} className="ml-auto rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-950">{alertCount}</span>}
            </button>
          </h2>
          <div id={`message-rooms-${id}`} hidden={!isGroupExpanded(id)} className="pl-2">
            {rooms.filter(room => room.kenh !== 'nguoi_thue').map(renderThread)}
            {rooms.some(room => room.kenh === 'nguoi_thue') && <p className="px-3 pt-2 text-xs font-medium text-gray-600">Nhóm phòng</p>}
            {rooms.filter(room => room.kenh === 'nguoi_thue').map(renderThread)}
          </div>
        </section>})}
        {threads.filter(thread => !thread.khu_id).map(renderThread)}
      </nav>
      {selected && user ? <Conversation key={threadKey(selected)} thread={selected} title={threadTitle(selected)} userId={user.id} revision={revision}
        showRoomHistory={landlord && selected.kenh === 'phong'} onReadAlert={readRoomAlert} />
        : <div className="hidden place-items-center p-6 text-sm text-gray-500 md:grid">Chọn một cuộc trò chuyện để xem tin nhắn.</div>}
    </div>
  </main>
}

function Conversation({ thread, title, userId, revision, showRoomHistory, onReadAlert }: {
  thread: Thread; title: string; userId: string; revision: number; showRoomHistory: boolean; onReadAlert: (id: string) => Promise<void>
}) {
  const [messages, setMessages] = useState<Message[]>([])
  const [hasOlder, setHasOlder] = useState<boolean | null>(null)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [readError, setReadError] = useState('')
  const [receiptError, setReceiptError] = useState(false)
  const [draft, setDraft] = useState('')
  const [attachment, setAttachment] = useState<File | null>(null)
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState('')
  const [refresh, setRefresh] = useState(0)
  const log = useRef<HTMLDivElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const sendInProgress = useRef(false)
  const newest = messages[0]?.id
  const { kenh, luong_id } = thread

  useEffect(() => {
    let cancelled = false
    async function load() {
      const { data, error } = await supabase.from('tin_nhan').select(messageColumns)
        .eq('kenh', kenh).eq('luong_id', luong_id)
        .order('tao_luc', { ascending: false }).order('id', { ascending: false }).limit(pageSize + 1)
      if (cancelled) return
      setLoaded(true)
      if (error) { setReadError('Không tải được tin nhắn.'); return }
      setReadError('')
      const latest = data.slice(0, pageSize)
      setMessages(current => {
        const latestIds = new Set(latest.map(message => message.id))
        return [...latest, ...current.filter(message => !latestIds.has(message.id))]
      })
      setHasOlder(current => current ?? data.length > pageSize)
      if (latest.length) {
        const saved = await markMessagesRead(userId, latest.map(message => message.id))
        if (!cancelled) setReceiptError(!saved)
      }
    }
    void load()
    return () => { cancelled = true }
  }, [kenh, luong_id, userId, revision, refresh])

  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight
  }, [newest])

  async function loadOlder() {
    const cursor = messages.at(-1)
    if (!cursor || loadingOlder) return
    setLoadingOlder(true)
    const { data, error } = await supabase.from('tin_nhan').select(messageColumns)
      .eq('kenh', kenh).eq('luong_id', luong_id)
      .or(`tao_luc.lt.${cursor.tao_luc},and(tao_luc.eq.${cursor.tao_luc},id.lt.${cursor.id})`)
      .order('tao_luc', { ascending: false }).order('id', { ascending: false }).limit(pageSize + 1)
    setLoadingOlder(false)
    if (error) { setReadError('Không tải được tin nhắn cũ.'); return }
    setReadError('')
    setHasOlder(data.length > pageSize)
    const older = data.slice(0, pageSize)
    setMessages(current => [...current, ...older])
    if (older.length) setReceiptError(!await markMessagesRead(userId, older.map(message => message.id)))
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if ((!draft.trim() && !attachment) || sendInProgress.current) return
    sendInProgress.current = true
    setSending(true)
    setSendError('')
    let uploadedPath: string | null = null
    try {
      if (attachment) {
        const path = `${userId}/${crypto.randomUUID()}.${attachmentExtensions[attachment.type]}`
        const upload = await supabase.storage.from(attachmentBucket).upload(path, attachment, { contentType: attachment.type })
        if (upload.error) throw new Error('Không tải được tệp đính kèm. Vui lòng thử lại.')
        uploadedPath = path
      }
      const { error } = await supabase.rpc('gui_tin_nhan', { p_kenh: kenh, p_luong_id: luong_id, p_noi_dung: draft, p_tep: uploadedPath })
      if (error) throw new Error(error.code === '42501' || error.code === '22023' ? error.message : 'Không gửi được tin nhắn. Vui lòng thử lại.')
      setDraft('')
      setAttachment(null)
      if (fileInput.current) fileInput.current.value = ''
      setRefresh(value => value + 1)
    } catch (error) {
      if (uploadedPath) await supabase.storage.from(attachmentBucket).remove([uploadedPath])
      setSendError(error instanceof Error ? error.message : 'Không gửi được tin nhắn. Vui lòng thử lại.')
    } finally {
      sendInProgress.current = false
      setSending(false)
    }
  }

  const visible = [...messages].reverse()

  return <section className="flex min-w-0 flex-col" aria-label={title}>
    <header className="flex min-h-14 items-center gap-3 border-b border-emerald-100 px-4 py-2">
      <Link to="/tin-nhan" className="flex min-h-11 items-center text-sm text-emerald-900 underline md:hidden">← Quay lại</Link>
      <div><h2 className="font-semibold text-emerald-950">{title}</h2>{thread.ten_khu && <p className="text-xs text-gray-600">{thread.ten_khu}</p>}</div>
    </header>
    {showRoomHistory && <RoomHistory roomThreadId={luong_id} revision={revision} onReadAlert={onReadAlert} />}
    <div ref={log} role="log" aria-label="Nội dung tin nhắn" className="flex max-h-[55dvh] min-h-52 flex-1 flex-col gap-3 overflow-y-auto bg-emerald-50/40 p-3 sm:p-5">
      {hasOlder && <button type="button" className="min-h-11 self-center text-sm text-emerald-900 underline" onClick={() => void loadOlder()} disabled={loadingOlder}>{loadingOlder ? 'Đang tải…' : 'Xem tin nhắn cũ hơn'}</button>}
      {!loaded && <p className="text-sm text-gray-600">Đang tải tin nhắn…</p>}
      {readError && <p role="alert" className="text-sm text-red-800">{readError} <button className="underline" onClick={() => setRefresh(value => value + 1)}>Thử lại</button></p>}
      {receiptError && <p role="status" className="text-sm text-gray-600">Chưa cập nhật được trạng thái đã đọc.</p>}
      {loaded && !readError && !visible.length && <p className="text-sm text-gray-600">Chưa có tin nhắn.</p>}
      {visible.map(message => {
        const mine = message.nguoi_gui_id === userId
        return <article key={message.id} className={`max-w-[90%] rounded-xl px-3 py-2 sm:max-w-[75%] ${mine ? 'self-end bg-emerald-900 text-white' : 'self-start border border-emerald-100 bg-white text-gray-900'}`}>
          <p className={`mb-1 break-words text-xs ${mine ? 'text-emerald-100' : 'text-gray-600'}`}><strong>{message.ten_nguoi_gui}</strong>{mine && ' (bạn)'} · <time dateTime={message.tao_luc}>{dateTime.format(new Date(message.tao_luc))}</time></p>
          {message.noi_dung && <p className="whitespace-pre-wrap break-words text-sm [overflow-wrap:anywhere]">{message.noi_dung}</p>}
          {message.tep_duong_dan && message.tep_loai && <MessageAttachment path={message.tep_duong_dan} mime={message.tep_loai} />}
        </article>
      })}
    </div>
    {thread.co_the_gui && <form onSubmit={send} className="space-y-2 border-t border-emerald-100 p-3 sm:p-4">
      {kenh === 'tat_ca' && <p className="text-sm text-gray-600">Gửi đến tất cả người thuê có hợp đồng hiệu lực trong các khu của bạn.</p>}
      {kenh === 'nguoi_thue' && <p className="text-sm text-gray-600">Tin nhắn được gửi cho người thuê đang ở cả hai phòng.</p>}
      <label htmlFor="message-body" className="sr-only">Nội dung tin nhắn</label>
      <div className="rounded-2xl border border-gray-300 bg-white p-2 focus-within:border-emerald-600">
        <textarea id="message-body" rows={2} maxLength={2000} value={draft} onChange={event => setDraft(event.target.value)} disabled={sending}
          onKeyDown={event => {
            if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || event.keyCode === 229) return
            event.preventDefault()
            if (!event.repeat) event.currentTarget.form?.requestSubmit()
          }}
          className="block w-full resize-y rounded-lg border-0 p-2 text-base focus-visible:outline-2 focus-visible:outline-emerald-700" placeholder="Nhập tin nhắn…" />
        {attachment && <AttachmentPreview file={attachment} />}
        <div className="mt-1 flex min-w-0 items-center gap-2">
          <label title="Đính kèm tệp" className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg text-emerald-900 hover:bg-emerald-50 focus-within:ring-2 focus-within:ring-emerald-700 has-disabled:cursor-not-allowed has-disabled:opacity-50">
            <svg aria-hidden="true" className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="m21 11.5-8.5 8.5a5 5 0 0 1-7-7l9-9a3.5 3.5 0 0 1 5 5l-9 9a2 2 0 0 1-3-3l8-8" />
            </svg>
            <span className="sr-only">Đính kèm tệp (JPG, GIF hoặc video, tối đa 20 MB)</span>
            <input ref={fileInput} type="file" className="sr-only" accept={Object.keys(attachmentExtensions).join(',')} disabled={sending} onChange={event => {
              const file = event.target.files?.[0] ?? null
              setSendError('')
              if (file && (!Object.hasOwn(attachmentExtensions, file.type) || !file.size || file.size > maxAttachmentSize)) {
                event.target.value = ''
                setAttachment(null)
                setSendError('Chọn ảnh JPG, GIF hoặc video MP4, WebM, MOV tối đa 20 MB.')
              } else {
                setAttachment(file)
              }
            }} />
          </label>
          {attachment && <div className="flex min-w-0 items-center rounded-lg bg-emerald-50 pl-2 text-sm text-emerald-950">
            <span className="truncate" title={attachment.name}>{attachment.name}</span>
            <button type="button" aria-label="Bỏ tệp đính kèm" disabled={sending} className="flex size-11 shrink-0 items-center justify-center rounded-lg text-lg hover:bg-emerald-100" onClick={() => {
              setAttachment(null)
              if (fileInput.current) fileInput.current.value = ''
            }}>×</button>
          </div>}
          <button className={`${primaryClass} ml-auto min-h-11 shrink-0 whitespace-nowrap`} disabled={sending || (!draft.trim() && !attachment)}>{sending ? 'Đang gửi…' : 'Gửi'}</button>
        </div>
      </div>
      {sendError && <p role="alert" className="text-sm text-red-800">{sendError}</p>}
    </form>}
  </section>
}

function RoomHistory({ roomThreadId, revision, onReadAlert }: {
  roomThreadId: string; revision: number; onReadAlert: (id: string) => Promise<void>
}) {
  const [expanded, setExpanded] = useState(false)
  const [page, setPage] = useState(0)
  const [history, setHistory] = useState<{ page: number; rows: RoomAlert[]; error: boolean }>()
  const pageSize = 20

  useEffect(() => {
    if (!expanded) return
    let cancelled = false
    const start = page * pageSize
    void supabase.rpc('thong_bao_cua_phong', { p_luong_id: roomThreadId }).range(start, start + pageSize)
      .then(({ data, error }) => {
        if (!cancelled) setHistory({ page, rows: (data ?? []) as RoomAlert[], error: Boolean(error) })
      })
    return () => { cancelled = true }
  }, [expanded, page, revision, roomThreadId])

  const current = history?.page === page ? history : undefined
  return <details className="border-b border-amber-100 bg-amber-50 px-4" onToggle={event => setExpanded(event.currentTarget.open)}>
    <summary className="cursor-pointer py-3 text-sm font-semibold text-amber-950">Lịch sử hoạt động của phòng</summary>
    {expanded && <div className="max-h-64 overflow-y-auto pb-3 text-sm">
      {!current && <p role="status">Đang tải lịch sử…</p>}
      {current?.error && <p role="alert">Không tải được lịch sử hoạt động.</p>}
      {current && !current.error && current.rows.length === 0 && <p>Chưa có hoạt động.</p>}
      <ol className="ml-2 space-y-3 border-l border-amber-200 pl-4">
        {current?.rows.slice(0, pageSize).map(alert => <li key={alert.id} className="relative">
          <span aria-hidden="true" className={`absolute -left-[21px] top-1.5 size-2.5 rounded-full ${alert.doc_luc ? 'bg-gray-400' : 'bg-amber-500'}`} />
          <p className="font-medium">{alert.tieu_de}{!alert.doc_luc && <span className="ml-2 text-xs text-amber-800">Mới</span>}</p>
          <p className="whitespace-pre-wrap break-words text-gray-700">{alert.noi_dung}</p>
          {alert.tao_luc && <time className="text-xs text-gray-500" dateTime={alert.tao_luc}>{dateTime.format(new Date(alert.tao_luc))}</time>}
          <div className="flex flex-wrap gap-x-4">
            {alert.duong_dan?.startsWith('/') && !alert.duong_dan.startsWith('//') && <Link className="inline-flex min-h-11 items-center text-emerald-900 underline" to={alert.duong_dan}>Xem chi tiết</Link>}
            {!alert.doc_luc && !alert.duong_dan?.startsWith('/issue-management/') && <button type="button" className="min-h-11 text-emerald-900 underline" onClick={() => void onReadAlert(alert.id)}>Đánh dấu đã đọc</button>}
          </div>
        </li>)}
      </ol>
      <div className="flex gap-4">
        {page > 0 && <button type="button" className="min-h-11 underline" onClick={() => setPage(value => value - 1)}>Mới hơn</button>}
        {current && current.rows.length > pageSize && <button type="button" className="min-h-11 underline" onClick={() => setPage(value => value + 1)}>Cũ hơn</button>}
      </div>
    </div>}
  </details>
}

function AttachmentPreview({ file }: { file: File }) {
  const media = useRef<HTMLImageElement | HTMLVideoElement | null>(null)
  const [failedFile, setFailedFile] = useState<File | null>(null)
  const failed = failedFile === file

  useEffect(() => {
    const element = media.current
    if (!element) return
    const url = URL.createObjectURL(file)
    element.src = url
    return () => {
      element.removeAttribute('src')
      URL.revokeObjectURL(url)
    }
  }, [file])

  const className = failed ? 'hidden' : 'max-h-44 max-w-full rounded-lg object-contain'
  return <div className="px-2 py-1">
    {file.type.startsWith('video/')
      ? <video ref={element => { media.current = element }} aria-label="Xem trước video" controls playsInline preload="metadata" className={className} onError={() => setFailedFile(file)} />
      : <img ref={element => { media.current = element }} alt="Xem trước ảnh đính kèm" className={className} onError={() => setFailedFile(file)} />}
    {failed && <p role="status" className="text-sm text-gray-600">Thiết bị này không xem trước được tệp đã chọn.</p>}
  </div>
}

function MessageAttachment({ path, mime }: { path: string; mime: string }) {
  const [url, setUrl] = useState('')
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const video = mime.startsWith('video/')

  useEffect(() => {
    let cancelled = false
    void supabase.storage.from(attachmentBucket).createSignedUrl(path, 600).then(result => {
      if (cancelled) return
      if (result.error) setError('Không tải được tệp.')
      else setUrl(result.data.signedUrl)
    })
    return () => { cancelled = true }
  }, [path, attempt])

  function mediaError() {
    setUrl('')
    setError('Không phát được tệp trên thiết bị này.')
  }

  if (url) return video
    ? <><video src={url} controls playsInline preload="metadata" className="mt-2 max-h-72 max-w-full rounded-lg" onError={mediaError} /><a href={url} target="_blank" rel="noreferrer" className="mt-1 inline-block text-sm underline">Mở video</a></>
    : <img src={url} loading="lazy" alt={mime === 'image/gif' ? 'Ảnh GIF đính kèm' : 'Ảnh JPG đính kèm'} className="mt-2 max-h-72 max-w-full rounded-lg object-contain" onError={mediaError} />
  return <p role="status" className="mt-1 text-sm">
    {error ? <>{error} <button type="button" className="min-h-11 underline" onClick={() => { setError(''); setAttempt(value => value + 1) }}>Thử lại</button></> : 'Đang tải tệp…'}
  </p>
}

function PushSetup({ userId }: { userId: string }) {
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ text: string; error: boolean } | null>(null)
  async function enable() {
    setBusy(true)
    setResult(null)
    try {
      await enableDevicePush(userId)
      setResult({ text: 'Đã bật thông báo trên thiết bị này.', error: false })
    } catch (error) {
      setResult({ text: error instanceof Error ? error.message : 'Không bật được thông báo trên thiết bị.', error: true })
    } finally { setBusy(false) }
  }
  return <div className="text-sm">
    <button type="button" className="min-h-11 text-emerald-900 underline" onClick={() => void enable()} disabled={busy}>Bật thông báo trên thiết bị</button>
    {result && <p role={result.error ? 'alert' : 'status'}>{result.text}</p>}
  </div>
}
