import { supabase } from '../../services/supabase'

const vapidKey = import.meta.env.VITE_VAPID_PUBLIC_KEY?.trim()
export const devicePushConfigured = Boolean(vapidKey)

export async function enableDevicePush(userId: string) {
  if (!vapidKey) throw new Error('Máy chủ chưa được cấu hình để gửi thông báo đẩy.')
  if (!window.isSecureContext) throw new Error('Mở ứng dụng qua HTTPS để bật thông báo.')
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    throw new Error('Trên iPhone hoặc iPad, hãy mở Sunsilk từ Màn hình chính. Trình duyệt khác cần hỗ trợ thông báo đẩy.')
  }
  if (await Notification.requestPermission() !== 'granted') {
    throw new Error('Hãy cho phép thông báo trong cài đặt của thiết bị hoặc trình duyệt.')
  }
  await navigator.serviceWorker.register('/sw.js')
  const registration = await navigator.serviceWorker.ready
  const key = vapidKey.replace(/-/g, '+').replace(/_/g, '/')
  const bytes = Uint8Array.from(atob(key.padEnd(Math.ceil(key.length / 4) * 4, '=')), char => char.charCodeAt(0))
  const subscription = await registration.pushManager.getSubscription()
    ?? await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes })
  const { keys } = subscription.toJSON()
  if (!keys?.p256dh || !keys.auth) throw new Error('Không lấy được thông tin đăng ký thông báo.')
  const { error } = await supabase.from('dang_ky_push').upsert({
    nguoi_dung_id: userId, endpoint: subscription.endpoint, p256dh: keys.p256dh, khoa_auth: keys.auth,
  }, { onConflict: 'endpoint' })
  if (error) throw new Error(error.message)
}
