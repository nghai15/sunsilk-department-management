import { supabase } from '../../services/supabase'

export async function callAccountOtp(body: Record<string, unknown>) {
  const result = await supabase.functions.invoke('account-otp', { body })
  if (result.error) {
    let message = 'Không kết nối được dịch vụ. Vui lòng thử lại.'
    if (result.error.context instanceof Response) {
      const data = await result.error.context.json().catch(() => null)
      if (typeof data?.error === 'string') message = data.error
    }
    throw new Error(message)
  }
  if (result.data?.error) throw new Error(String(result.data.error))
  return result.data as Record<string, unknown>
}