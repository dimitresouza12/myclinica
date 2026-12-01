import { NextResponse } from 'next/server'
import { getAdminClient } from '@/lib/supabaseAdmin'
import { buildPushPayload } from '@/lib/teamChat/pushPayload'
import { getPushConfig, requireTeamUser, applyVapid } from '@/lib/teamChat/pushServer'
import type { TeamChannelKind } from '@/lib/teamChat/types'

// Depois que o navegador de quem escreveu confirma o envio, ele chama esta rota com o id da mensagem. O servidor confere que a
// mensagem é MESMO do chamador (e recente), descobre quem deve ser avisado e manda o push. O texto nunca vem do corpo da requisição.
const MAX_AGE_MS = 2 * 60_000
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// mensagens já avisadas por esta instância (impede repetir o aviso se a rota for chamada duas vezes)
const notified = new Map<string, number>()
function alreadyNotified(id: string, now: number): boolean {
  for (const [k, t] of notified) if (now - t > MAX_AGE_MS) notified.delete(k)
  if (notified.has(id)) return true
  notified.set(id, now)
  return false
}

export async function POST(req: Request) {
  const cfg = getPushConfig()
  if (!cfg) return new NextResponse(null, { status: 204 })
  const ctx = await requireTeamUser(req)
  if (ctx instanceof NextResponse) return ctx

  const body = (await req.json().catch(() => null)) as { messageId?: unknown } | null
  const messageId = typeof body?.messageId === 'string' && UUID.test(body.messageId) ? body.messageId : null
  if (!messageId) return NextResponse.json({ error: 'Mensagem inválida.' }, { status: 400 })

  const admin = getAdminClient()
  const { data: msg } = await admin
    .from('team_messages')
    .select('id, channel_id, clinic_id, sender_clinic_user_id, body, has_attachment, created_at, deleted_at')
    .eq('id', messageId)
    .maybeSingle()
  const now = Date.now()
  if (!msg || msg.clinic_id !== ctx.clinicId || msg.sender_clinic_user_id !== ctx.clinicUserId || msg.deleted_at) {
    return NextResponse.json({ error: 'Mensagem não encontrada.' }, { status: 404 })
  }
  if (now - Date.parse(msg.created_at as string) > MAX_AGE_MS) return new NextResponse(null, { status: 204 })
  if (alreadyNotified(messageId, now)) return new NextResponse(null, { status: 204 })

  const [{ data: channel }, { data: members }, { data: sender }] = await Promise.all([
    admin.from('team_channels').select('id, kind, name').eq('id', msg.channel_id).eq('clinic_id', ctx.clinicId).maybeSingle(),
    admin.from('team_channel_members').select('clinic_user_id, muted').eq('channel_id', msg.channel_id),
    admin.from('clinic_users').select('display_name').eq('id', ctx.clinicUserId).maybeSingle(),
  ])
  if (!channel) return new NextResponse(null, { status: 204 })

  const targetIds = (members ?? []).filter(m => !m.muted && m.clinic_user_id !== ctx.clinicUserId).map(m => m.clinic_user_id as string)
  if (targetIds.length === 0) return new NextResponse(null, { status: 204 })
  const { data: users } = await admin.from('clinic_users').select('user_id').in('id', targetIds).eq('clinic_id', ctx.clinicId).eq('is_active', true)
  const userIds = (users ?? []).map(u => u.user_id as string).filter(Boolean)
  if (userIds.length === 0) return new NextResponse(null, { status: 204 })
  const { data: subs } = await admin.from('team_push_subscriptions').select('id, endpoint, p256dh, auth').in('user_id', userIds).eq('clinic_id', ctx.clinicId)
  if (!subs || subs.length === 0) return new NextResponse(null, { status: 204 })

  const payload = JSON.stringify(buildPushPayload({
    kind: channel.kind as TeamChannelKind,
    channelId: channel.id as string,
    channelName: (channel.name as string | null) ?? null,
    senderName: (sender?.display_name as string | null) ?? null,
    body: (msg.body as string) ?? '',
    hasAttachment: !!msg.has_attachment,
  }))

  const wp = applyVapid(cfg)
  const dead: string[] = []
  let sent = 0
  await Promise.all(subs.map(async s => {
    try {
      await wp.sendNotification({ endpoint: s.endpoint as string, keys: { p256dh: s.p256dh as string, auth: s.auth as string } }, payload, { TTL: 3600, urgency: 'normal' })
      sent++
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode
      // 404/410: o aparelho cancelou a inscrição; some da tabela. Outros erros ficam para a próxima mensagem.
      if (status === 404 || status === 410) dead.push(s.id as string)
      else console.error('[team-chat/push/notify]', status ?? (e instanceof Error ? e.message : 'erro'))
    }
  }))
  if (dead.length > 0) await admin.from('team_push_subscriptions').delete().in('id', dead)
  return NextResponse.json({ sent })
}
