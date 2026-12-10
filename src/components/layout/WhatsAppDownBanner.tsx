'use client'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { useAuthStore } from '@/store/auth'
import { useWhatsAppState } from '@/hooks/useClinicData'
import { whatsappApi } from '@/components/configuracoes/whatsappApi'
import { Icon } from '@/components/ui/Icon'
import styles from './WhatsAppDownBanner.module.css'

const ROLES = ['admin', 'superadmin', 'recepcao']

/**
 * Aviso fixo quando o WhatsApp da clínica caiu. O status gravado no banco pode ficar "conectado" com a
 * sessão já morta, então a verdade vem de /api/whatsapp/status (que confere com o Evolution), a cada minuto.
 */
export function WhatsAppDownBanner() {
  const clinicId = useAuthStore(s => s.clinic?.id)
  const role = useAuthStore(s => s.user?.role)
  const allowed = !!role && ROLES.includes(role)
  const { data: state } = useWhatsAppState(allowed ? clinicId : undefined)
  // só quem usa o WhatsApp: já conectou ou tem envio automático ligado
  const uses = !!state && (state.confirmEnabled || state.status === 'conectado')

  const { data: live } = useQuery({
    queryKey: ['whatsapp-live', clinicId],
    queryFn: () => whatsappApi<{ status: string }>('/api/whatsapp/status'),
    enabled: allowed && uses,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
    staleTime: 30_000,
    retry: false,
  })

  if (!allowed || !uses || !live || live.status === 'conectado') return null

  return (
    <div className={styles.banner} role="alert">
      <span className={styles.icon}><Icon name="alert" size={15} /></span>
      <span className={styles.msg}>
        O WhatsApp da clínica está desconectado. Confirmações, lembretes e mensagens não estão sendo enviados.
      </span>
      <Link href="/configuracoes?tab=whatsapp" className={styles.action}>Reconectar</Link>
    </div>
  )
}
