'use client'
import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuthStore } from '@/store/auth'
import { useProfessionals } from '@/hooks/useClinicData'
import { usePatientPackages } from '@/hooks/usePatientPackages'
import { TEAM_SEARCH_MIN, useTeamPatientSearch } from '@/hooks/useTeamChat'
import { Modal } from '@/components/ui/Modal'
import { Spinner } from '@/components/ui/Spinner'
import { ErrorNotice } from '@/components/ui/ErrorNotice'
import { SearchInput } from '@/components/ui/SearchInput'
import { showToast } from '@/components/ui/Toast'
import btn from '@/components/ui/button.module.css'
import { supabase } from '@/lib/supabase'
import { formatBrPhone } from '@/lib/phoneFormat'
import { councilForProfessional, formatRegistration, formatRqe } from '@/lib/professionalCouncil'
import { fetchMedicalRecord } from '@/lib/prontuario/loadRecord'
import type { Patient } from '@/types'
import { listContracts, type ContractItem } from './contratosApi'
import { ContratoEditorModal, type EditorPackage, type EditorProfessional } from './ContratoEditorModal'
import { ContratoLinkModal } from './ContratoLinkModal'
import styles from './contratos.module.css'

interface Props {
  onClose: () => void
  /** Chamado depois de salvar (rascunho ou envio) para a lista da clínica recarregar. */
  onChanged: () => void
}

/**
 * Novo contrato a partir da tela Contratos da clínica: escolhe o paciente e abre o mesmo editor do prontuário,
 * com os dados do paciente, o orçamento da ficha e os pacotes ativos dele. A busca respeita a RLS de pacientes.
 */
export function NovoContratoClinica({ onClose, onChanged }: Props) {
  const clinic = useAuthStore(s => s.clinic)
  const user = useAuthStore(s => s.user)
  const queryClient = useQueryClient()
  const [query, setQuery] = useState('')
  const [patientId, setPatientId] = useState<string | null>(null)
  const [sendFor, setSendFor] = useState<{ contract: ContractItem; patient: Patient } | null>(null)

  const search = useTeamPatientSearch(clinic?.id, query, !patientId)
  const rows = search.data ?? []

  const { data: professionals = [] } = useProfessionals(clinic?.id)
  const { data: pkgData } = usePatientPackages(clinic?.id)

  // paciente completo e ficha só depois da escolha (a busca traz apenas nome e telefone)
  const loaded = useQuery({
    queryKey: ['contrato-novo-paciente', clinic?.id, patientId],
    enabled: !!clinic?.id && !!patientId,
    staleTime: 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('patients').select('*').eq('id', patientId!).eq('clinic_id', clinic!.id).eq('is_active', true).maybeSingle<Patient>()
      if (error) throw error
      if (!data) throw new Error('Paciente não encontrado.')
      const record = await fetchMedicalRecord(clinic!.id, data.id)
      return { patient: data, record }
    },
  })

  const editorProfessionals: EditorProfessional[] = useMemo(() => professionals.map(p => {
    const council = councilForProfessional({ specialtyType: p.specialty_type, specialty: p.specialty, clinicType: clinic?.type })
    const registration = [formatRegistration(council, p.registration_number), formatRqe(p.rqe)].filter(Boolean).join(', ')
    return { id: p.id, name: p.name, registration }
  }), [professionals, clinic?.type])

  const defaultProfessionalId = (user?.professionalId && professionals.some(p => p.id === user.professionalId))
    ? user.professionalId
    : professionals.length === 1 ? professionals[0].id : null

  const editorPackages: EditorPackage[] = useMemo(() => (pkgData?.packages ?? [])
    .filter(k => k.patient_id === patientId && k.status === 'ativo')
    .map(k => ({ id: k.id, name: k.name, sessions: k.total_sessions, price: Number(k.total_price) || 0 })), [pkgData, patientId])

  if (sendFor && clinic) {
    return (
      <ContratoLinkModal
        contractId={sendFor.contract.id} contractTitle={sendFor.contract.title} patientName={sendFor.patient.name} patientPhone={sendFor.patient.phone} clinicName={clinic.name}
        resend={sendFor.contract.status === 'enviado'} onDone={onChanged} onClose={onClose}
      />
    )
  }

  if (patientId && loaded.data && clinic) {
    const { patient, record } = loaded.data
    return (
      <ContratoEditorModal
        patient={{ id: patient.id, name: patient.name, cpf: patient.cpf, address: patient.address, guardian_name: patient.guardian_name, guardian_cpf: patient.guardian_cpf }}
        clinicName={clinic.name} clinicAddress={clinic.address}
        professionals={editorProfessionals} defaultProfessionalId={defaultProfessionalId}
        planItems={record?.treatment_plan_items ?? []} packages={editorPackages} legacyText={record?.contract_text ?? ''}
        onClose={onClose}
        onSaved={async (id, send) => {
          onChanged()
          void queryClient.invalidateQueries({ queryKey: ['contratos', patient.id] })
          void queryClient.invalidateQueries({ queryKey: ['contrato', id] })
          if (!send) { showToast('ok', 'Rascunho salvo.'); onClose(); return }
          const list = await listContracts(patient.id).catch(() => [] as ContractItem[])
          const fresh = list.find(x => x.id === id)
          if (fresh) setSendFor({ contract: fresh, patient })
          else onClose()
        }}
      />
    )
  }

  const loadingPatient = !!patientId && loaded.isLoading
  return (
    <Modal open onClose={onClose} size="sm" title="Novo contrato" subtitle="Escolha o paciente para começar.">
      <div className={styles.stack}>
        {!patientId && <SearchInput placeholder="Buscar paciente pelo nome" value={query} onChange={setQuery} autoFocus />}

        {patientId ? (
          loaded.isError ? (
            <>
              <ErrorNotice message={loaded.error instanceof Error ? loaded.error.message : 'Não foi possível abrir o paciente.'} onRetry={() => { void loaded.refetch() }} />
              <div className={styles.actions}>
                <button type="button" className={btn.secondary} onClick={() => setPatientId(null)}>Escolher outro paciente</button>
              </div>
            </>
          ) : loadingPatient ? (
            <div aria-busy="true"><Spinner label="Abrindo o paciente" /></div>
          ) : null
        ) : !search.active ? (
          <p className={styles.meta}>Digite pelo menos {TEAM_SEARCH_MIN} letras do nome.</p>
        ) : search.isError ? (
          <ErrorNotice message="Não foi possível buscar os pacientes." onRetry={() => { void search.refetch() }} />
        ) : search.isLoading || search.waiting || !search.data ? (
          <div aria-busy="true"><Spinner label="Buscando pacientes" /></div>
        ) : rows.length === 0 ? (
          <p className={styles.meta}>Nenhum paciente encontrado.</p>
        ) : (
          <ul className={styles.pickList} aria-label="Pacientes">
            {rows.map(r => (
              <li key={r.id}>
                <button type="button" className={styles.pickRow} onClick={() => setPatientId(r.id)}>
                  <b>{r.name}</b>
                  {(r.pet_name || r.phone) && <span className={styles.meta}>{[r.pet_name, r.phone ? formatBrPhone(r.phone) : null].filter(Boolean).join(' · ')}</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  )
}
