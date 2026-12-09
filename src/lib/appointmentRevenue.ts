import { supabase } from '@/lib/supabase'
import { showToast } from '@/components/ui/Toast'
import { confirmDialog, choiceDialog } from '@/components/ui/ConfirmDialog'
import { formatCurrency } from '@/lib/utils'
import { lowBalanceMessage } from '@/lib/agenda/packages'
import { resolveSessionPackage, unlinkAppointmentFromPackage } from '@/lib/agenda/packagesApi'
import { revenueParts } from '@/lib/agenda/procedureItems'
import { fetchAppointmentProcedures } from '@/lib/agenda/procedureItemsApi'
import type { Appointment } from '@/types'

export type EnsureRevenueResult =
  // recordIds: todos os lançamentos (agendamento com vários procedimentos lança um por procedimento); recordId é o primeiro
  | { status: 'created'; recordId: string; recordIds?: string[]; partialCredit?: { consumedAmount: number; remainingBalance: number } }
  | { status: 'existing'; recordId: string }
  | { status: 'covered_by_credit'; consumedAmount: number; remainingBalance: number }
  // a consulta consumiu 1 sessão de um pacote de sessões: a receita foi lançada na venda do pacote, não há nova cobrança
  | { status: 'covered_by_package'; packageName: string; used: number; total: number; remaining: number }
  | { status: 'no_price' }
  | { status: 'error'; errorMessage: string }

export interface CreditUsage { useCredit: boolean; availableBalance: number }

// Soma o saldo de crédito do paciente e, se houver, pergunta na hora se este
// atendimento deve descontar dele — nem todo atendimento de um paciente com
// saldo é necessariamente parte do pacote, então a escolha é sempre manual.
// Sem saldo, não interrompe nada (retorna direto, sem diálogo).
// Consulta que consome sessão de pacote não pergunta nada: já está paga pelo pacote.
export async function promptCreditUsage(clinicId: string, patientId: string | null, appt?: { id: string; package_id?: string | null }): Promise<CreditUsage> {
  if (!patientId) return { useCredit: false, availableBalance: 0 }
  if (appt) {
    const pkg = await resolveSessionPackage(clinicId, appt)
    if (pkg?.consumable) return { useCredit: false, availableBalance: 0 }
  }
  const { data } = await supabase.from('patient_credits').select('amount').eq('clinic_id', clinicId).eq('patient_id', patientId)
  const availableBalance = (data ?? []).reduce((sum, r) => sum + Number(r.amount), 0)
  if (availableBalance <= 0) return { useCredit: false, availableBalance: 0 }
  const useCredit = await confirmDialog({
    title: 'Saldo de pacote disponível',
    message: `Este paciente tem ${formatCurrency(availableBalance)} de saldo. Descontar este atendimento do saldo do pacote?`,
    confirmText: 'Sim, descontar do saldo',
    cancelText: 'Não, cobrar normal',
  })
  return { useCredit, availableBalance }
}

// Lança a receita de um agendamento concluído — compartilhado entre Agenda e
// Dashboard pra evitar que os dois fluxos de "concluir" divirjam. Nunca
// pergunta forma de pagamento aqui (quem concluiu o agendamento pode não ser
// quem recebeu), por isso payment_method sempre entra null.
export async function ensureRevenueForAppointment(clinicId: string, original: Appointment, creditUsage?: CreditUsage): Promise<EnsureRevenueResult> {
  let appt = original
  // Consulta de pacote de sessões: consome 1 sessão (derivada do status concluído, nada a gravar aqui) e NÃO gera
  // receita nem desconta o saldo em R$, senão a venda do pacote seria cobrada de novo a cada sessão.
  const sessionPackage = await resolveSessionPackage(clinicId, appt)
  if (sessionPackage) {
    if (sessionPackage.consumable) {
      return { status: 'covered_by_package', packageName: sessionPackage.pkg.name, used: sessionPackage.used, total: sessionPackage.total, remaining: sessionPackage.remaining }
    }
    // pacote esgotado ou cancelado: a consulta sai do pacote e é cobrada normalmente
    const unlinkErr = await unlinkAppointmentFromPackage(clinicId, appt.id)
    if (unlinkErr) return { status: 'error', errorMessage: unlinkErr }
    let price = appt.procedure_price
    if (!(price && price > 0) && appt.procedure_id) {
      const { data: proc } = await supabase.from('procedures').select('price').eq('id', appt.procedure_id).eq('clinic_id', clinicId).maybeSingle()
      price = (proc as { price: number } | null)?.price ?? price
      if (price && price > 0) await supabase.from('appointments').update({ procedure_price: price }).eq('id', appt.id).eq('clinic_id', clinicId)
    }
    appt = { ...appt, package_id: null, procedure_price: price ?? null }
    showToast('error', sessionPackage.reason === 'cancelado'
      ? 'O pacote desta consulta foi cancelado: ela foi cobrada como consulta avulsa.'
      : 'O pacote desta consulta já usou todas as sessões: ela foi cobrada como consulta avulsa.')
  }
  // procedure_id pode ser null (procedimento "Outro (digitar)" não tem
  // cadastro na tabela procedures), mas ainda assim tem um valor cobrado que
  // precisa aparecer no Financeiro.
  if (!appt.procedure_price || appt.procedure_price <= 0) return { status: 'no_price' }
  const { data: existing, error: selErr } = await supabase
    .from('financial_records')
    .select('id')
    .eq('clinic_id', clinicId)
    .eq('appointment_id', appt.id)
    .limit(1)
    .maybeSingle()
  // Erro na leitura (ex: usuário sem financeiro.can_view via RLS) não pode
  // virar "existing" nem "created" por omissão — precisa avisar em vez de
  // mentir que a receita foi lançada.
  if (selErr) return { status: 'error', errorMessage: selErr.message }
  if (existing) return { status: 'existing', recordId: existing.id }

  let remainingPrice = appt.procedure_price
  let consumedAmount = 0
  let remainingBalance = 0
  if (creditUsage?.useCredit && appt.patient_id) {
    consumedAmount = Math.min(creditUsage.availableBalance, appt.procedure_price)
    remainingBalance = creditUsage.availableBalance - consumedAmount
    remainingPrice = appt.procedure_price - consumedAmount
    const { error: creditErr } = await supabase.from('patient_credits').insert([{
      clinic_id: clinicId,
      patient_id: appt.patient_id,
      amount: -consumedAmount,
      type: 'consumo',
      appointment_id: appt.id,
      notes: appt.procedure_name,
    }])
    if (creditErr) return { status: 'error', errorMessage: creditErr.message }
    if (remainingPrice <= 0) return { status: 'covered_by_credit', consumedAmount, remainingBalance }
  }

  // um lançamento por procedimento (cada exame tem a sua comissão); agendamento comum lança um só, como sempre
  const items = await fetchAppointmentProcedures(clinicId, appt.id)
  let parts = revenueParts(appt, items)
  if (parts.length === 0) parts = [{ procedure_id: appt.procedure_id ?? null, name: appt.procedure_name ?? '', price: remainingPrice, position: null }]
  else if (consumedAmount > 0) {
    // o saldo abate os procedimentos na ordem; o que sobra de cada um vira receita
    let credit = consumedAmount
    parts = parts.map(p => {
      const used = Math.min(credit, p.price)
      credit -= used
      return { ...p, price: Math.round((p.price - used) * 100) / 100 }
    }).filter(p => p.price > 0)
  }
  const records = parts.map(p => ({
    clinic_id: clinicId,
    patient_id: appt.patient_id ?? null,
    appointment_id: appt.id,
    procedure_id: p.procedure_id,
    professional_id: appt.professional_id ?? null,
    total_amount: p.price,
    category: 'Procedimento',
    type: 'receita',
    payment_method: null,
    notes: p.name || null,
    // só nos lançamentos de um agendamento com vários procedimentos (migration 20261160); o comum segue sem a coluna
    ...(p.position != null ? { appointment_item_position: p.position } : {}),
  }))
  const { data: inserted, error: insErr } = await supabase.from('financial_records').insert(records).select('id')
  let recordIds: string[]
  if (insErr?.code === '42501' || (insErr && /row-level security/i.test(insErr.message))) {
    // Quem conclui sem permissão no Financeiro (recepção): o banco lança pela função
    // create_appointment_revenue (migration 20261161), sem abrir o módulo para essa pessoa.
    const { data: rpc, error: rpcErr } = await supabase.rpc('create_appointment_revenue', {
      p_appointment_id: appt.id,
      p_parts: parts.map(p => ({ procedure_id: p.procedure_id, name: p.name, price: p.price, position: p.position })),
    })
    if (rpcErr) return { status: 'error', errorMessage: rpcErr.message }
    const res = rpc as { created?: string[]; all?: string[] } | null
    if (!res?.created || res.created.length === 0) {
      return res?.all && res.all.length > 0 ? { status: 'existing', recordId: res.all[0] } : { status: 'error', errorMessage: 'Falha ao criar a receita.' }
    }
    recordIds = res.created
  } else {
    if (insErr || !inserted || inserted.length === 0) return { status: 'error', errorMessage: insErr?.message ?? 'Falha ao criar a receita.' }
    recordIds = inserted.map(r => r.id as string)
  }
  return consumedAmount > 0
    ? { status: 'created', recordId: recordIds[0], recordIds, partialCredit: { consumedAmount, remainingBalance } }
    : { status: 'created', recordId: recordIds[0], recordIds }
}

export function notifyRevenuePending(result: EnsureRevenueResult, appt: Appointment) {
  if (result.status === 'covered_by_package') {
    const tail = result.remaining === 0 ? 'pacote concluído.' : (lowBalanceMessage(result.remaining) ?? `restam ${result.remaining} sessões.`)
    showToast('ok', `Agendamento concluído! Sessão ${result.used}/${result.total} do pacote ${result.packageName}, sem nova cobrança. ${tail.charAt(0).toUpperCase()}${tail.slice(1)}`)
  } else if (result.status === 'covered_by_credit') {
    showToast('ok', `Agendamento concluído! ${formatCurrency(result.consumedAmount)} descontados do saldo do pacote — saldo restante: ${formatCurrency(result.remainingBalance)}.`)
  } else if (result.status === 'created' && result.partialCredit) {
    showToast('ok', `Agendamento concluído! ${formatCurrency(result.partialCredit.consumedAmount)} descontados do saldo do pacote (saldo zerado) — ${formatCurrency((appt.procedure_price ?? 0) - result.partialCredit.consumedAmount)} ainda precisam de forma de pagamento.`, {
      href: `/financeiro?record=${result.recordId}`,
      actionLabel: 'Definir pagamento',
    })
  } else if (result.status === 'created') {
    showToast('ok', 'Agendamento concluído! Receita lançada. A forma de pagamento fica para a recepção, em Pagamentos a receber na Agenda.', {
      href: '/agenda',
      actionLabel: 'Ver agenda',
    })
  } else if (result.status === 'no_price') {
    const params = new URLSearchParams({ new: 'receita' })
    if (appt.patient_id) params.set('patient', appt.patient_id)
    if (appt.procedure_name) params.set('notes', appt.procedure_name)
    showToast('ok', 'Agendamento concluído! Lembre-se de lançar a receita manualmente em Financeiro.', {
      href: `/financeiro?${params.toString()}`,
      actionLabel: 'Lançar receita',
    })
  } else if (result.status === 'error') {
    showToast('error', 'Agendamento concluído, mas a receita não pôde ser lançada automaticamente. Lance manualmente em Financeiro.', {
      href: '/financeiro',
      actionLabel: 'Ir para Financeiro',
    })
  }
}

export async function removeRevenueForAppointment(clinicId: string, apptId: string) {
  const { error } = await supabase.from('financial_records').delete().eq('clinic_id', clinicId).eq('appointment_id', apptId)
  // Sem checar isso, quem não tem financeiro.can_edit via RLS teria a
  // exclusão silenciosamente ignorada (0 linhas afetadas) e a receita
  // ficaria órfã no Financeiro sem ninguém saber.
  if (error) {
    showToast('error', 'Não foi possível remover a receita vinculada a este agendamento. Confira em Financeiro.', {
      href: '/financeiro',
      actionLabel: 'Ir para Financeiro',
    })
  }
  // Se esse agendamento tinha consumido saldo do pacote, desfazer a
  // conclusão precisa devolver o saldo — senão fica descontado pra sempre.
  const { error: creditErr } = await supabase.from('patient_credits').delete().eq('clinic_id', clinicId).eq('appointment_id', apptId)
  if (creditErr) {
    showToast('error', 'Não foi possível devolver o saldo do pacote deste agendamento. Confira em Pacientes.', {
      href: '/pacientes',
      actionLabel: 'Ir para Pacientes',
    })
  }
}

// Grava a forma de pagamento nos lançamentos. Devolve a mensagem de erro, se houver.
export async function setRevenuePayment(clinicId: string, ids: string[], method: string): Promise<string | null> {
  const { data: updated, error: updErr } = await supabase.from('financial_records').update({ payment_method: method }).in('id', ids).eq('clinic_id', clinicId).select('id')
  if (updErr) return updErr.message
  if (!updated || updated.length === 0) {
    // sem permissão de editar o Financeiro o update passa em branco (0 linhas): grava pela função do banco
    const { error: rpcErr } = await supabase.rpc('set_appointment_revenue_payment', { p_record_ids: ids, p_method: method })
    return rpcErr ? rpcErr.message : null
  }
  return null
}

// Logo depois de concluir, pergunta como o paciente pagou e grava na receita recém-lançada,
// para a recepção não depender de achar o lançamento no Financeiro. "A recepção recebe" deixa sem forma
// de pagamento: o atendimento entra em "Pagamentos a receber" na Agenda. Devolve true quando o pagamento foi gravado.
export async function askPaymentForRevenue(clinicId: string, result: EnsureRevenueResult, appt: Appointment): Promise<boolean> {
  if (result.status !== 'created') return false
  const value = result.partialCredit ? (appt.procedure_price ?? 0) - result.partialCredit.consumedAmount : (appt.procedure_price ?? 0)
  const method = await choiceDialog({
    title: 'Como o paciente pagou?',
    message: `${appt.procedure_name ?? 'Atendimento'}: ${formatCurrency(value)}`,
    cancelText: 'A recepção recebe',
    choices: [
      { value: 'pix', label: 'PIX' },
      { value: 'dinheiro', label: 'Dinheiro' },
      { value: 'cartao_credito', label: 'Cartão de crédito' },
      { value: 'cartao_debito', label: 'Cartão de débito' },
    ],
  })
  if (!method) return false
  const ids = result.recordIds ?? [result.recordId]
  const error = await setRevenuePayment(clinicId, ids, method)
  if (error) {
    showToast('error', 'Não foi possível gravar a forma de pagamento. Defina em Financeiro.', { href: `/financeiro?record=${result.recordId}`, actionLabel: 'Definir pagamento' })
    return false
  }
  showToast('ok', 'Agendamento concluído e pagamento registrado.')
  return true
}
