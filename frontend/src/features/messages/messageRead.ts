import { supabase } from '../../services/supabase'

export const messagesReadEvent = 'sunsilk:messages-read'

export async function markMessagesRead(userId: string, messageIds: string[]) {
  const { data, error } = await supabase.from('thong_bao').update({ doc_luc: new Date().toISOString() })
    .eq('nguoi_nhan_id', userId)
    .is('doc_luc', null)
    .in('du_lieu->>tin_nhan_id', messageIds)
    .select('id')
  if (error) return false
  if (data.length) window.dispatchEvent(new Event(messagesReadEvent))
  return true
}
