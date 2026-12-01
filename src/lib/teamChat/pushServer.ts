// Servidor do Web Push do Chat da equipe: autenticação das rotas e configuração das chaves VAPID.
// As chaves moram só nas variáveis de ambiente do servidor; sem elas o recurso fica desligado.
import { NextResponse } from 'next/server'
// web-push 4 é só ESM e não tem export default: importa o espaço de nomes inteiro (setVapidDetails, sendNotification).
import * as webpush from 'web-push'
import { getAdminClient } from '@/lib/supabaseAdmin'

export interface PushConfig { publicKey: string; privateKey: string; subject: string }

/** Chaves VAPID do ambiente; null quando o recurso não foi configurado. */
export function getPushConfig(): PushConfig | null {
  const publicKey = process.env.VAPID_PUBLIC_KEY?.trim()
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim()
  if (!publicKey || !privateKey) return null
  return { publicKey, privateKey, subject: process.env.VAPID_SUBJECT?.trim() || 'https://myclinica.online' }
}

let configured = false
/** Registra as chaves na biblioteca (uma vez). */
export function applyVapid(cfg: PushConfig): typeof webpush {
  if (!configured) {
    webpush.setVapidDetails(cfg.subject, cfg.publicKey, cfg.privateKey)
    configured = true
  }
  return webpush
}

export interface TeamUserCtx { userId: string; clinicId: string; clinicUserId: string }

/** Quem chama: login ativo de uma clínica (token Bearer). A clínica vem sempre do banco, nunca do corpo. */
export async function requireTeamUser(req: Request): Promise<TeamUserCtx | NextResponse> {
  const header = req.headers.get('authorization')
  if (!header?.startsWith('Bearer ')) return NextResponse.json({ error: 'Não autorizado' }, { status: 401 })
  const admin = getAdminClient()
  const { data: { user }, error } = await admin.auth.getUser(header.slice(7))
  if (error || !user) return NextResponse.json({ error: 'Não autorizado' }, { status: 401 })
  const { data: row } = await admin
    .from('clinic_users')
    .select('id, clinic_id')
    .eq('user_id', user.id)
    .eq('is_active', true)
    .maybeSingle()
  if (!row?.clinic_id) return NextResponse.json({ error: 'Não autorizado' }, { status: 403 })
  return { userId: user.id, clinicId: row.clinic_id as string, clinicUserId: row.id as string }
}

/** Inscrição que o navegador manda: confere forma e tamanho antes de gravar. */
export function parseSubscription(body: unknown): { endpoint: string; p256dh: string; auth: string } | null {
  if (!body || typeof body !== 'object') return null
  const sub = (body as { subscription?: unknown }).subscription
  if (!sub || typeof sub !== 'object') return null
  const { endpoint, keys } = sub as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } }
  if (typeof endpoint !== 'string' || endpoint.length < 20 || endpoint.length > 2000) return null
  let url: URL
  try { url = new URL(endpoint) } catch { return null }
  if (url.protocol !== 'https:') return null
  const p256dh = keys?.p256dh
  const auth = keys?.auth
  if (typeof p256dh !== 'string' || typeof auth !== 'string') return null
  if (p256dh.length < 20 || p256dh.length > 200 || auth.length < 8 || auth.length > 100) return null
  return { endpoint, p256dh, auth }
}
