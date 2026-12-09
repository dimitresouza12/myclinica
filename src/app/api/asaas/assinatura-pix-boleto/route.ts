import { NextResponse } from 'next/server'
import { getAdminClient } from '@/lib/supabaseAdmin'
import { requireSession } from '@/lib/sessionAuth'
import { realAsaas } from '@/lib/asaas'
import { ensureAsaasCustomer } from '@/lib/asaasContrato'
import { createUndefinedSubscription, openInvoiceOf } from '@/lib/asaasPixBoleto'
import { campanhaAtiva, firstDueDateFor } from '@/lib/campanha'
import { elegivelPromoPrimeiraCobranca, valorPrimeiraCobranca } from '@/lib/promoPrimeiraCobranca'
import { getPlanEntry, isPublicPlan } from '@/lib/planCatalog'
import { validarAssinaturaPixBoleto } from '@/lib/validarPixBoleto'
import { motivoDoErro } from '@/lib/nutri/erros'
import { montarTermoPixBoleto } from '@/lib/termoAssinatura'
import { formatDiaBr } from '@/lib/cartaoCheckout'
import { ambienteAsaasPermitido, clientIp, registrarAceite, round2 } from '@/lib/asaasRota'

export const dynamic = 'force-dynamic'

// Assinatura mensal por Pix/boleto (Asaas billingType UNDEFINED) para quem ainda não assinou. Mesma regra do cartão:
// valor, data da 1ª cobrança e desconto são decididos AQUI no servidor. O corpo traz só plano e dados do titular.
// O acesso é liberado pelo mesmo critério do cartão (primeiraCobrancaCombinada: billing_first_due definido).
//
// LOG: nunca registra dados do titular. Só clinicId, etapa e códigos de erro.

const TAG = '[asaas/assinatura-pix-boleto]'

interface AsaasSubscriptionRow { id?: string; status?: string; billingType?: string; deleted?: boolean; externalReference?: string | null; value?: number }

export async function POST(req: Request) {
  const session = await requireSession(req)
  if (session instanceof NextResponse) return session
  if (session.role !== 'admin' && !session.isSuperadmin) {
    return NextResponse.json({ error: 'Somente o administrador da clínica pode fazer isto.' }, { status: 403 })
  }

  if (!ambienteAsaasPermitido()) {
    return NextResponse.json({ error: 'Asaas sandbox não configurado' }, { status: 503 })
  }

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Corpo inválido.' }, { status: 400 })
  }

  const bodyClinicId = (body as { clinicId?: unknown } | null)?.clinicId
  if (typeof bodyClinicId === 'string' && bodyClinicId !== session.clinicId && !session.isSuperadmin) {
    return NextResponse.json({ error: 'Clínica não autorizada' }, { status: 403 })
  }

  const parsed = validarAssinaturaPixBoleto(body)
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 })
  const { clinicId, plan, holder, expectedFullValue } = parsed.value

  const ip = clientIp(req)
  if (!ip) return NextResponse.json({ error: 'Não foi possível identificar a sua conexão. Tente de novo.' }, { status: 400 })

  const db = getAdminClient()
  const { data: clinic, error: clinicErr } = await db
    .from('clinics')
    .select('id, name, plan, created_at, trial_ends_at, billing_paid, asaas_subscription_id, billing_first_due, custom_monthly_price')
    .eq('id', clinicId)
    .maybeSingle()
  if (clinicErr) {
    console.error(TAG, 'clinics', clinicId, clinicErr.code ?? '', motivoDoErro(clinicErr))
    return NextResponse.json({ error: 'Não foi possível carregar a clínica.' }, { status: 500 })
  }
  if (!clinic) return NextResponse.json({ error: 'Clínica não encontrada' }, { status: 404 })

  if (clinic.billing_paid === true) {
    return NextResponse.json({ error: 'A assinatura desta clínica já está paga.' }, { status: 409 })
  }
  if (clinic.asaas_subscription_id) {
    return NextResponse.json({ error: 'Esta clínica já tem uma assinatura cadastrada. Para trocar a forma de pagamento, use a aba Plano e faturamento.' }, { status: 409 })
  }
  if (!isPublicPlan(plan) && plan !== clinic.plan) {
    return NextResponse.json({ error: 'Plano indisponível para contratação online.' }, { status: 400 })
  }

  const custom = clinic.custom_monthly_price != null ? Number(clinic.custom_monthly_price) : null
  const valorCheio = round2(plan === clinic.plan && custom != null && Number.isFinite(custom) && custom > 0
    ? custom
    : getPlanEntry(plan).priceValue)
  const firstDueDate = firstDueDateFor(clinic.trial_ends_at as string | null)
  const promo = elegivelPromoPrimeiraCobranca(clinic.created_at as string | null) && campanhaAtiva()
  const firstValue = valorPrimeiraCobranca(valorCheio, promo)

  if (round2(expectedFullValue) !== valorCheio) {
    return NextResponse.json({
      error: 'O valor da assinatura mudou. Confira o novo valor antes de confirmar.',
      code: 'valor_diferente',
      fullValue: valorCheio,
      firstValue,
      promo,
    }, { status: 409 })
  }

  const termo = montarTermoPixBoleto({ planoLabel: getPlanEntry(plan).label, valorCheio, valorPrimeira: firstValue, dataPrimeira: formatDiaBr(firstDueDate), promo })
  const aceite = (subscriptionId: string, due: string, first: number, full: number, promoAplicada: boolean) =>
    registrarAceite(TAG, db, {
      clinicId, userId: session.userId, ip, userAgent: req.headers.get('user-agent'), metodo: 'pix_boleto',
      termo, planoLabel: getPlanEntry(plan).label, valorCheio: full, firstValue: first, firstDueDate: due, promo: promoAplicada, subscriptionId,
    })

  // Reserva presa: uma tentativa anterior gravou billing_first_due e caiu antes de guardar a assinatura. Procura no
  // Asaas se ela chegou a ser criada; se sim, adota; se não, retoma a reserva.
  const previousClaim = (clinic.billing_first_due as string | null) ?? null
  if (previousClaim) {
    let existing: AsaasSubscriptionRow | undefined
    try {
      const found = await realAsaas.get<{ data?: AsaasSubscriptionRow[] }>(`/subscriptions?externalReference=${encodeURIComponent(clinicId)}&limit=20`)
      existing = (found?.data ?? []).find(x =>
        x?.id && !x.deleted && x.status === 'ACTIVE' && x.billingType === 'UNDEFINED' && (x.externalReference == null || x.externalReference === clinicId))
    } catch {
      console.error(TAG, 'consulta de assinaturas existentes falhou', clinicId)
      return NextResponse.json({ error: 'Não foi possível falar com o operador de cobrança agora. Tente de novo em instantes.' }, { status: 502 })
    }
    if (existing?.id) {
      const { data: adopted, error: adoptErr } = await db
        .from('clinics')
        .update({ asaas_subscription_id: existing.id, plan })
        .eq('id', clinicId)
        .is('asaas_subscription_id', null)
        .select('id, billing_promo_full_value')
      if (adoptErr) {
        console.error(TAG, 'adocao da assinatura existente falhou', clinicId, adoptErr.code ?? '', motivoDoErro(adoptErr))
        return NextResponse.json({ error: 'Não foi possível concluir a assinatura. Tente de novo.' }, { status: 500 })
      }
      if (!adopted || adopted.length === 0) {
        return NextResponse.json({ error: 'Já existe uma assinatura em andamento para esta clínica.' }, { status: 409 })
      }
      const storedFull = Number(adopted[0].billing_promo_full_value)
      const adoptedPromo = Number.isFinite(storedFull) && storedFull > 0
      const full = adoptedPromo ? round2(storedFull) : valorCheio
      const first = typeof existing.value === 'number' && Number.isFinite(existing.value) ? round2(existing.value) : valorPrimeiraCobranca(full, adoptedPromo)
      console.log(TAG, 'assinatura existente adotada', clinicId)
      await aceite(existing.id, previousClaim, first, full, adoptedPromo)
      const invoice = await openInvoiceOf(realAsaas, existing.id)
      return NextResponse.json({ ok: true, firstDueDate: previousClaim, firstValue: first, fullValue: full, promo: adoptedPromo, invoiceUrl: invoice?.url ?? null, subscriptionId: existing.id })
    }
  }

  // Reivindica a criação: dois pedidos paralelos não podem gerar duas assinaturas no Asaas.
  const claimPatch = { billing_first_due: firstDueDate, billing_promo_full_value: promo ? valorCheio : null }
  let claimQuery = db.from('clinics').update(claimPatch).eq('id', clinicId).is('asaas_subscription_id', null)
  claimQuery = previousClaim ? claimQuery.eq('billing_first_due', previousClaim) : claimQuery.is('billing_first_due', null)
  const { data: claimed, error: claimErr } = await claimQuery.select('id')
  if (claimErr) {
    console.error(TAG, 'claim', clinicId, claimErr.code ?? '', motivoDoErro(claimErr))
    return NextResponse.json({ error: 'Não foi possível iniciar a assinatura agora. Tente de novo.' }, { status: 500 })
  }
  if (!claimed || claimed.length === 0) {
    return NextResponse.json({ error: 'Já existe uma assinatura em andamento para esta clínica.' }, { status: 409 })
  }

  const releaseClaim = async () => {
    const { error } = await db
      .from('clinics')
      .update({ billing_first_due: null, billing_promo_full_value: null })
      .eq('id', clinicId)
      .is('asaas_subscription_id', null)
    if (error) console.error(TAG, 'ATENCAO nao liberou a reserva', clinicId, error.code ?? '')
  }

  let customerId: string
  try {
    customerId = await ensureAsaasCustomer(realAsaas, {
      clinicId, name: holder.name, cpfCnpj: holder.cpfCnpj, email: holder.email, phone: holder.phone,
    })
  } catch (e) {
    console.error(TAG, 'cliente nao criado', clinicId, e instanceof Error ? e.message.slice(0, 200) : '')
    await releaseClaim()
    return NextResponse.json({ error: 'Não foi possível cadastrar o titular no operador de cobrança. Confira o CPF ou CNPJ e tente de novo.' }, { status: 502 })
  }

  let subscriptionId: string
  try {
    const sub = await createUndefinedSubscription(realAsaas, {
      customerId, clinicId, value: firstValue, firstDueDate,
      description: `MyClinica - Plano ${getPlanEntry(plan).label}`,
    })
    subscriptionId = sub.id
  } catch (e) {
    console.error(TAG, 'assinatura nao criada', clinicId, e instanceof Error ? e.message.slice(0, 200) : '')
    await releaseClaim()
    return NextResponse.json({ error: 'Não foi possível falar com o operador de cobrança agora. Tente de novo em instantes.' }, { status: 502 })
  }

  const { data: saved, error: updErr } = await db
    .from('clinics')
    .update({ asaas_subscription_id: subscriptionId, plan })
    .eq('id', clinicId)
    .is('asaas_subscription_id', null)
    .select('id')
  const cancelarAssinatura = async (): Promise<boolean> => {
    try {
      await realAsaas.delete(`/subscriptions/${encodeURIComponent(subscriptionId)}`)
      return true
    } catch {
      console.error(TAG, 'ATENCAO assinatura criada no Asaas e nao cancelada', clinicId, subscriptionId)
      return false
    }
  }
  if (updErr) {
    console.error(TAG, 'clinics update falhou apos criar assinatura', clinicId, updErr.code ?? '', motivoDoErro(updErr))
    if (await cancelarAssinatura()) await releaseClaim()
    return NextResponse.json({ error: 'Não foi possível concluir a assinatura. Nenhuma cobrança foi agendada; tente de novo.' }, { status: 500 })
  }
  if (!saved || saved.length === 0) {
    console.error(TAG, 'assinatura duplicada detectada', clinicId)
    await cancelarAssinatura()
    return NextResponse.json({ error: 'Já existe uma assinatura em andamento para esta clínica.' }, { status: 409 })
  }

  await aceite(subscriptionId, firstDueDate, firstValue, valorCheio, promo)
  const invoice = await openInvoiceOf(realAsaas, subscriptionId)
  return NextResponse.json({ ok: true, firstDueDate, firstValue, fullValue: valorCheio, promo, invoiceUrl: invoice?.url ?? null, subscriptionId })
}
