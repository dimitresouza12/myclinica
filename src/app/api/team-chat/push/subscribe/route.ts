import { NextResponse } from 'next/server'
import { getAdminClient } from '@/lib/supabaseAdmin'
import { getPushConfig, parseSubscription, requireTeamUser } from '@/lib/teamChat/pushServer'

// POST: guarda a inscrição de push deste aparelho para o login. DELETE: remove (o aparelho deixa de receber avisos).
export async function POST(req: Request) {
  const ctx = await requireTeamUser(req)
  if (ctx instanceof NextResponse) return ctx
  if (!getPushConfig()) return NextResponse.json({ error: 'Os avisos com o sistema fechado não estão ligados.' }, { status: 503 })

  const body = await req.json().catch(() => null)
  const sub = parseSubscription(body)
  if (!sub) return NextResponse.json({ error: 'Inscrição inválida.' }, { status: 400 })

  const ua = (req.headers.get('user-agent') ?? '').slice(0, 300) || null
  const { error } = await getAdminClient()
    .from('team_push_subscriptions')
    .upsert(
      { clinic_id: ctx.clinicId, user_id: ctx.userId, endpoint: sub.endpoint, p256dh: sub.p256dh, auth: sub.auth, user_agent: ua, last_seen_at: new Date().toISOString() },
      { onConflict: 'endpoint' },
    )
  if (error) {
    console.error('[team-chat/push/subscribe]', error.message)
    return NextResponse.json({ error: 'Não foi possível ativar os avisos.' }, { status: 500 })
  }
  return NextResponse.json({ ok: true })
}

export async function DELETE(req: Request) {
  const ctx = await requireTeamUser(req)
  if (ctx instanceof NextResponse) return ctx
  const body = (await req.json().catch(() => null)) as { endpoint?: unknown } | null
  const endpoint = typeof body?.endpoint === 'string' ? body.endpoint : ''
  if (!endpoint) return NextResponse.json({ error: 'Inscrição inválida.' }, { status: 400 })
  // só apaga a própria inscrição
  const { error } = await getAdminClient().from('team_push_subscriptions').delete().eq('endpoint', endpoint).eq('user_id', ctx.userId)
  if (error) {
    console.error('[team-chat/push/unsubscribe]', error.message)
    return NextResponse.json({ error: 'Não foi possível desativar os avisos.' }, { status: 500 })
  }
  return NextResponse.json({ ok: true })
}
