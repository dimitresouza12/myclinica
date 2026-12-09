'use client'
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { formatCurrency } from '@/lib/utils'
import { fetchPaymentSummary, formatPaymentParts } from '@/lib/pagamento'
import type { Appointment } from '@/types'
import { ReceberPagamentoModal } from './ReceberPagamentoModal'
import styles from './pagamentoAtendimento.module.css'

interface Props {
  clinicId: string
  appt: Appointment
  /** quem só visualiza a agenda vê a situação, mas não recebe */
  canEdit: boolean
}

/**
 * Situação do pagamento de um atendimento concluído, no detalhe da agenda: "Pagamento pendente" com o botão
 * "Receber pagamento", ou o que foi recebido ("PIX R$ 100,00 + Dinheiro R$ 50,00") com opção de corrigir.
 * A recepção não lê o Financeiro; a situação vem de get_appointment_payment_summary.
 */
export function PagamentoAtendimento({ clinicId, appt, canEdit }: Props) {
  const qc = useQueryClient()
  const [open, setOpen] = useState(false)
  const covered = !!appt.package_id
  const { data: summary, isLoading } = useQuery({
    queryKey: ['payment-summary', clinicId, appt.id],
    enabled: appt.status === 'concluido' && !covered,
    staleTime: 30_000,
    retry: false,
    queryFn: async () => (await fetchPaymentSummary([appt.id]))[appt.id] ?? null,
  })

  if (appt.status !== 'concluido' || covered || isLoading) return null

  const hasRevenue = !!summary
  const paid = !!summary?.paid
  const defaultTotal = summary?.total && summary.total > 0 ? summary.total : (appt.procedure_price ?? 0)
  if (!hasRevenue && !(appt.procedure_price && appt.procedure_price > 0) && !canEdit) return null

  function refresh() {
    void qc.invalidateQueries({ queryKey: ['payment-summary', clinicId] })
    void qc.invalidateQueries({ queryKey: ['pending-revenue', clinicId] })
    void qc.invalidateQueries({ queryKey: ['dashboard', clinicId] })
  }

  return (
    <>
      <div className={`${styles.card} ${paid ? styles.paid : styles.pending}`}>
        <div className={styles.text}>
          <span className={styles.label}>Pagamento</span>
          <span className={styles.value}>
            {paid
              ? `${formatPaymentParts(summary?.parts ?? [])}${summary && summary.parts.length === 1 ? ` · ${formatCurrency(summary.total)}` : ''}`
              : 'Pendente: forma de pagamento não definida'}
          </span>
        </div>
        {canEdit && (
          <button type="button" className={styles.btn} onClick={() => setOpen(true)}>
            {paid ? 'Corrigir' : 'Receber pagamento'}
          </button>
        )}
      </div>
      <ReceberPagamentoModal
        open={open}
        onClose={() => setOpen(false)}
        clinicId={clinicId}
        appt={appt}
        hasRevenue={hasRevenue}
        defaultTotal={defaultTotal}
        initialParts={paid ? summary?.parts : undefined}
        onDone={refresh}
      />
    </>
  )
}
