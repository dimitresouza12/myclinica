'use client'
// Eventos da equipe em tempo real (paciente chegou, chamado, finalizado, agenda mudou).
// Uma assinatura de team_events por clínica, montada UMA vez na barra lateral (como a do chat). A cada evento:
// a Agenda e o painel são marcados para recarregar e, se a ação foi de outra pessoa, sai aviso na tela com som curto.
import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useAuthStore } from '@/store/auth'
import { showToast } from '@/components/ui/Toast'
import { playChime } from '@/lib/teamChat/notify'
import { isAdminOrRecepcao } from '@/lib/professionalScope'
import { eventText, shouldNotify, type TeamEventRow } from '@/lib/equipe/events'

/** Recarrega o que o evento pode ter tornado velho. */
function refreshAgenda(qc: ReturnType<typeof useQueryClient>, clinicId: string) {
  qc.invalidateQueries({ queryKey: ['agenda', clinicId] })
  qc.invalidateQueries({ queryKey: ['dashboard', clinicId] })
  qc.invalidateQueries({ queryKey: ['pending-revenue', clinicId] })
  qc.invalidateQueries({ queryKey: ['payment-summary', clinicId] })
}

export function useTeamEvents(clinicId: string | undefined, enabled: boolean) {
  const qc = useQueryClient()
  const user = useAuthStore(s => s.user)
  const userId = user?.id
  const professionalId = user?.professionalId ?? null
  const wide = isAdminOrRecepcao(user)

  useEffect(() => {
    if (!clinicId || !enabled || !userId) return
    let subscribedBefore = false
    const seen = new Set<string>()
    const channel = supabase
      // sufixo único por montagem (mesmo motivo do chat): supabase.channel(topic) devolveria o canal antigo
      .channel(`team-events-${clinicId}-${crypto.randomUUID()}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'team_events', filter: `clinic_id=eq.${clinicId}` },
        payload => {
          const e = payload.new as TeamEventRow | undefined
          if (!e?.id || seen.has(e.id)) return
          seen.add(e.id)
          refreshAgenda(qc, clinicId)
          if (!shouldNotify(e, { userId, wide, professionalId })) return
          showToast('ok', eventText(e), { href: '/agenda', actionLabel: e.type === 'finalizado' ? 'Ver pagamentos' : 'Abrir agenda' })
          playChime()
        },
      )
      .subscribe(status => {
        if (status !== 'SUBSCRIBED') return
        // voltou a conectar depois de uma queda: o que aconteceu nesse meio tempo não passou pelo canal
        if (subscribedBefore) refreshAgenda(qc, clinicId)
        subscribedBefore = true
      })

    const onVisible = () => { if (document.visibilityState === 'visible') refreshAgenda(qc, clinicId) }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onVisible)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onVisible)
      supabase.removeChannel(channel)
    }
  }, [clinicId, enabled, userId, professionalId, wide, qc])
}
