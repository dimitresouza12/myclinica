'use client'
import Link from 'next/link'
import { Icon } from '@/components/ui/Icon'
import { useNextAppointment } from '@/hooks/useContactContext'
import { shortAppointmentLabel } from '@/lib/whatsapp/bubble'
import type { WaConversation } from '@/hooks/useWhatsAppInbox'
import styles from './Inbox.module.css'

/**
 * Contexto do contato no cabeçalho da conversa: a próxima consulta do paciente (abre a agenda).
 * Contato que ainda não é paciente não mostra nada.
 */
export function ContextChip({ conversation, timezone, className }: { conversation: WaConversation; timezone: string; className?: string }) {
  const isPatient = !!conversation.patient_id
  const { data: next, isLoading } = useNextAppointment(conversation.patient_id ?? null)

  if (isPatient) {
    if (isLoading) return null
    const text = next
      ? `Próxima consulta: ${shortAppointmentLabel(new Date(next.scheduled_at), timezone)}${next.professional_name ? ` com ${next.professional_name}` : ''}`
      : 'Sem consulta marcada'
    return (
      <Link className={`${styles.ctxChip} ${className ?? ''}`} href="/agenda" title={text}>
        <Icon name="calendar" size={14} /><span>{text}</span>
      </Link>
    )
  }

  return null
}
