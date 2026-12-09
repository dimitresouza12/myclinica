import { NextResponse } from 'next/server'
import { getAdminClient } from '@/lib/supabaseAdmin'
import { requireSession } from '@/lib/sessionAuth'
import { hojeBrasil } from '@/lib/brasilDate'
import { realAsaas } from '@/lib/asaas'
import { ensureAsaasCustomer } from '@/lib/asaasContrato'
import { createUndefinedSubscription, openInvoiceOf } from '@/lib/asaasPixBoleto'
import { validarAssinaturaAdmin } from '@/lib/validarAdminCobranca'
import { getPlanEntry } from '@/lib/planCatalog'
import { ambienteAsaasPermitido, clientIp, round2 } from '@/lib/asaasRota'
import { motivoDoErro } from '@/lib/nutri/erros'

export const dynamic = 'force-dynamic'

// Superadmin cria a assinatura Pix/boleto de uma clínica que não tem assinatura (ex.: pagou na Black ou por fora), com a
// data da primeira cobrança que ele escolher (ex.: a da renovação). Não mexe em billing_paid: se a clínica está paga,
// continua paga até a cobrança vencer. Sem termo de aceite do cliente: a auditoria registra quem criou.

const TAG = '[admin/cobranca/assinatura-pix-boleto]'

export async function POST(req: Request) {
  const session = await requireSession(req)
  if (session instanceof NextResponse) return session
  if (!session.isSuperadmin) return NextResponse.json({ error: 'Sem permissão' }, { status: 403 })
  if (!ambienteAsaasPermitido()) return NextResponse.json({ error: 'Cobrança indisponível neste ambiente.' }, { status: 503 })

  const parsed = validarAssinaturaAdmin(await req.json().catch(() => null), hojeBrasil())
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 })
  const { clinicId, firstDueDate, holder } = parsed.value

  const db = getAdminClient()
  const { data: clinic, error } = await db
    .from('clinics')
    .select('id, name, plan, custom_monthly_price, asaas_subscription_id, asaas_customer_real_id')
    .eq('id', clinicId)
    .maybeSingle()
  if (error) {
    console.error(TAG, 'clinics', clinicId, error.code ?? '', motivoDoErro(error))
    return NextResponse.json({ error: 'Não foi possível carregar a clínica.' }, { status: 500 })
  }
  if (!clinic) return NextResponse.json({ error: 'Clínica não encontrada' }, { status: 404 })
  if (clinic.asaas_subscription_id) return NextResponse.json({ error: 'Esta clínica já tem assinatura.' }, { status: 409 })
  const existingCustomer = (clinic.asaas_customer_real_id as string | null) ?? null
  if (!holder && !existingCustomer) return NextResponse.json({ error: 'Informe os dados do titular (nome, e-mail, CPF ou CNPJ e telefone).' }, { status: 400 })

  const planKey = (clinic.plan as string | null) ?? 'essencial'
  const custom = clinic.custom_monthly_price != null ? Number(clinic.custom_monthly_price) : null
  const value = round2(parsed.value.value
    ?? (custom != null && Number.isFinite(custom) && custom > 0 ? custom : getPlanEntry(planKey).priceValue))

  let customerId: string
  try {
    customerId = await ensureAsaasCustomer(realAsaas, {
      existingId: existingCustomer,
      clinicId,
      name: holder?.name ?? (clinic.name as string),
      cpfCnpj: holder?.cpfCnpj ?? '',
      email: holder?.email ?? null,
      phone: holder?.phone ?? null,
    })
  } catch (e) {
    console.error(TAG, 'cliente nao criado', clinicId, e instanceof Error ? e.message.slice(0, 200) : '')
    return NextResponse.json({ error: 'Não foi possível cadastrar o titular no Asaas. Confira o CPF ou CNPJ.' }, { status: 502 })
  }

  let subscriptionId: string
  try {
    subscriptionId = (await createUndefinedSubscription(realAsaas, {
      customerId, clinicId, value, firstDueDate, description: `MyClinica - Plano ${getPlanEntry(planKey).label}`,
    })).id
  } catch (e) {
    console.error(TAG, 'assinatura nao criada', clinicId, e instanceof Error ? e.message.slice(0, 200) : '')
    return NextResponse.json({ error: 'O Asaas não aceitou a assinatura agora. Tente de novo em instantes.' }, { status: 502 })
  }

  const patch: Record<string, unknown> = {
    asaas_subscription_id: subscriptionId, asaas_customer_real_id: customerId,
    billing_first_due: firstDueDate, billing_promo_full_value: null, next_billing_date: firstDueDate,
  }
  if (parsed.value.value != null && parsed.value.value !== getPlanEntry(planKey).priceValue) patch.custom_monthly_price = value
  const { data: saved, error: upErr } = await db
    .from('clinics').update(patch).eq('id', clinicId).is('asaas_subscription_id', null).select('id')
  if (upErr || !saved || saved.length === 0) {
    console.error(TAG, 'clinics update falhou apos criar assinatura', clinicId, upErr?.code ?? 'duplicada')
    try { await realAsaas.delete(`/subscriptions/${encodeURIComponent(subscriptionId)}`) } catch {
      console.error(TAG, 'ATENCAO assinatura criada no Asaas e nao cancelada', clinicId, subscriptionId)
    }
    return NextResponse.json({ error: 'Não foi possível concluir. Nenhuma cobrança foi agendada; tente de novo.' }, { status: upErr ? 500 : 409 })
  }

  const { error: logErr } = await db.from('audit_logs').insert({
    clinic_id: clinicId,
    user_id: session.userId,
    action: 'billing.admin_subscription_created',
    module: 'billing',
    resource_id: clinicId,
    ip_address: clientIp(req),
    user_agent: req.headers.get('user-agent')?.slice(0, 300) ?? null,
    details: { subscription_id: subscriptionId, first_due: firstDueDate, value, payment_method: 'pix_boleto' },
  })
  if (logErr) console.error(TAG, 'ATENCAO auditoria nao gravada', clinicId, logErr.code ?? '')

  const invoice = await openInvoiceOf(realAsaas, subscriptionId)
  return NextResponse.json({ ok: true, firstDueDate, value, invoiceUrl: invoice?.url ?? null })
}
