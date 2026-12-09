import { NextResponse } from 'next/server'
import { getAdminClient } from '@/lib/supabaseAdmin'
import { requireSession } from '@/lib/sessionAuth'
import { realAsaas, asaasPut, nextOccurrenceOfDay } from '@/lib/asaas'
import { ambienteAsaasPermitido } from '@/lib/asaasRota'
import { openInvoiceOf, switchSubscriptionToPixBoleto } from '@/lib/asaasPixBoleto'
import { motivoDoErro } from '@/lib/nutri/erros'

const TAG = '[asaas/billing-action]'

interface AsaasSubscription { id: string; nextDueDate: string; cycle: string; value: number }

// Ações de cobrança da própria clínica (antecipar, mudar o dia, passar para Pix/boleto). A clínica vem da sessão
// (cookie ou Bearer); só o superadmin pode agir sobre outra, informando clinicId. Recepção e demais papéis não mexem
// em cobrança: só o admin da clínica.
export async function POST(req: Request) {
  try {
    const session = await requireSession(req)
    if (session instanceof NextResponse) return session

    const body = await req.json().catch(() => ({})) as { clinicId?: unknown; action?: unknown; day?: unknown }
    const action = typeof body.action === 'string' ? body.action : ''
    if (!action) return NextResponse.json({ error: 'action obrigatória' }, { status: 400 })

    const bodyClinic = typeof body.clinicId === 'string' && body.clinicId ? body.clinicId : null
    if (bodyClinic && bodyClinic !== session.clinicId && !session.isSuperadmin) {
      return NextResponse.json({ error: 'Não autorizado' }, { status: 403 })
    }
    if (session.role !== 'admin' && !session.isSuperadmin) {
      return NextResponse.json({ error: 'Somente o administrador da clínica pode fazer isto.' }, { status: 403 })
    }
    const clinicId = session.isSuperadmin && bodyClinic ? bodyClinic : session.clinicId

    const db = getAdminClient()
    const { data: clinic, error } = await db
      .from('clinics')
      .select('asaas_subscription_id')
      .eq('id', clinicId)
      .maybeSingle()
    if (error) {
      console.error(TAG, 'clinics', clinicId, error.code ?? '', motivoDoErro(error))
      return NextResponse.json({ error: 'Não foi possível carregar a clínica.' }, { status: 500 })
    }
    if (!clinic) return NextResponse.json({ error: 'Clínica não encontrada' }, { status: 404 })
    const subscriptionId = (clinic.asaas_subscription_id as string | null) ?? null

    // ── Antecipar pagamento: devolve o link da fatura em aberto (vencida primeiro, senão a próxima) ────
    if (action === 'anticipate') {
      if (!subscriptionId) return NextResponse.json({ error: 'Assinatura não encontrada. Entre em contato com o suporte.' }, { status: 404 })
      if (!ambienteAsaasPermitido()) return NextResponse.json({ error: 'Cobrança indisponível neste ambiente.' }, { status: 503 })
      const invoice = await openInvoiceOf(realAsaas, subscriptionId)
      if (!invoice) return NextResponse.json({ error: 'Não há fatura em aberto para pagar agora. A próxima é gerada perto do vencimento.' }, { status: 404 })
      return NextResponse.json({ url: invoice.url })
    }

    // ── Mudar dia do vencimento ──────────────────────────────────────────
    if (action === 'change_due_day') {
      const day = body.day
      if (typeof day !== 'number' || !Number.isInteger(day) || day < 1 || day > 28) {
        return NextResponse.json({ error: 'Dia inválido. Escolha entre 1 e 28.' }, { status: 400 })
      }

      // Salva o dia preferido no banco (útil mesmo sem subscription ID)
      const { error: upErr } = await db.from('clinics').update({ billing_due_day: day }).eq('id', clinicId)
      if (upErr) {
        console.error(TAG, 'billing_due_day', clinicId, upErr.code ?? '', motivoDoErro(upErr))
        return NextResponse.json({ error: 'Não foi possível salvar o dia.' }, { status: 500 })
      }

      if (!subscriptionId) {
        return NextResponse.json({ ok: true, message: 'Dia de preferência salvo. Será aplicado na próxima cobrança.' })
      }

      // Próxima ocorrência do dia escolhido — usa este mês se ainda não passou, em vez de sempre pular pro mês seguinte
      const nextDueDate = nextOccurrenceOfDay(day)
      await asaasPut<AsaasSubscription>(`/subscriptions/${subscriptionId}`, { nextDueDate })
      return NextResponse.json({ ok: true, nextDueDate })
    }

    // ── Passar a assinatura para Pix/boleto (a fatura passa a chegar com Pix, boleto e cartão) ────
    if (action === 'switch_to_pix_boleto') {
      if (!subscriptionId) return NextResponse.json({ error: 'Assinatura não encontrada. Entre em contato com o suporte.' }, { status: 404 })
      if (!ambienteAsaasPermitido()) return NextResponse.json({ error: 'Cobrança indisponível neste ambiente.' }, { status: 503 })
      try {
        await switchSubscriptionToPixBoleto(realAsaas, subscriptionId)
      } catch {
        // Sem corpo no log: a resposta do Asaas pode citar dados da assinatura.
        console.error(TAG, 'switch_to_pix_boleto falhou', clinicId)
        return NextResponse.json({ error: 'Não foi possível trocar a forma de pagamento agora. Tente novamente em instantes.' }, { status: 502 })
      }
      const invoice = await openInvoiceOf(realAsaas, subscriptionId)
      return NextResponse.json({ ok: true, invoiceUrl: invoice?.url ?? null })
    }

    return NextResponse.json({ error: 'Ação inválida.' }, { status: 400 })
  } catch (err) {
    console.error(TAG, err instanceof Error ? err.name : 'erro')
    return NextResponse.json({ error: 'Erro ao processar ação de cobrança.' }, { status: 500 })
  }
}
