'use client'
import { useQuery } from '@tanstack/react-query'
import { fetchAppointmentProcedures } from '@/lib/agenda/procedureItemsApi'

/** Procedimentos de um agendamento com vários (lista vazia para o agendamento comum). */
export function useAppointmentProcedures(clinicId: string | undefined, appointmentId: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ['appointment-procedures', clinicId, appointmentId],
    queryFn: () => (clinicId && appointmentId ? fetchAppointmentProcedures(clinicId, appointmentId) : Promise.resolve([])),
    enabled: enabled && !!clinicId && !!appointmentId,
    staleTime: 60 * 1000,
  })
}
