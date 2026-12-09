import { NextResponse } from 'next/server'
import { getAdminClient } from '@/lib/supabaseAdmin'
import { requireSession } from '@/lib/sessionAuth'
import { hojeBrasil } from '@/lib/brasilDate'
import { validarPagoPorFora } from '@/lib/validarAdminCobranca'
import { clientIp } from '@/lib/asaasRota'
import { motivoDoErro } from '@/lib/nutri/erros'

export const dynamic = 'force-dynamic'

// Superadmin registra que a clínica pagou por fora (Black, Pix direto, dinheiro) até uma data. Marca a mensalidade como
// paga, limpa o atraso e guarda a data em next_billing_date. NADA expira sozinho nessa data: é um lembrete para o
// superadmin cobrar de novo (ou criar a assinatura Pix/boleto), como já era com a caixa "Mensalidade paga".

const TAG = '[admin/cobranca/pago-por-fora]'

export async function POST(req: Request) {
  const session = await requireSession(req)
  if (session instanceof NextResponse) return session
  if (!session.isSuperadmin) return NextResponse.json({ error: 'Sem permissão' }, { status: 403 })

  const parsed = validarPagoPorFora(await req.json().catch(() => null), hojeBrasil())
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 })
  const { clinicId, paidUntil, note } = parsed.value

  const db = getAdminClient()
  const { data: clinic, error } = await db.from('clinics').select('id, asaas_subscription_id').eq('id', clinicId).maybeSingle()
  if (error) {
    console.error(TAG, 'clinics', clinicId, error.code ?? '', motivoDoErro(error))
    return NextResponse.json({ error: 'Não foi possível carregar a clínica.' }, { status: 500 })
  }
  if (!clinic) return NextResponse.json({ error: 'Clínica não encontrada' }, { status: 404 })

  const { error: upErr } = await db
    .from('clinics')
    .update({ billing_paid: true, billing_overdue_since: null, next_billing_date: paidUntil, status: 'active', is_active: true })
    .eq('id', clinicId)
  if (upErr) {
    console.error(TAG, 'update', clinicId, upErr.code ?? '', motivoDoErro(upErr))
    return NextResponse.json({ error: 'Não foi possível registrar o pagamento.' }, { status: 500 })
  }

  const { error: logErr } = await db.from('audit_logs').insert({
    clinic_id: clinicId,
    user_id: session.userId,
    action: 'billing.paid_outside',
    module: 'billing',
    resource_id: clinicId,
    ip_address: clientIp(req),
    user_agent: req.headers.get('user-agent')?.slice(0, 300) ?? null,
    details: { paid_until: paidUntil, note, had_subscription: !!clinic.asaas_subscription_id },
  })
  if (logErr) console.error(TAG, 'ATENCAO auditoria nao gravada', clinicId, logErr.code ?? '')

  return NextResponse.json({ ok: true, paidUntil, hasSubscription: !!clinic.asaas_subscription_id })
}
