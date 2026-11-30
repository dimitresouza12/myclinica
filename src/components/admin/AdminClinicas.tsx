'use client'
import { useState } from 'react'
import { supabase } from '@/lib/supabase'
import { formatDate } from '@/lib/utils'
import type { Clinic } from '@/types'
import { computeClinicStatus } from '@/lib/clinicStatus'
import { StatusBadge } from './StatusBadge'
import { ClinicEditModal } from './ClinicEditModal'
import { Modal } from '@/components/ui/Modal'
import f from '@/components/ui/modalForm.module.css'
import btn from '@/components/ui/button.module.css'
import { useScrollLock } from '@/hooks/useScrollLock'
import styles from './admin.module.css'
import { Icon } from '@/components/ui/Icon'
import { PhoneInput } from '@/components/ui/PhoneInput'
import { formatBrPhone, phoneInputError, waMeNumber } from '@/lib/phoneFormat'
import { showToast } from '@/components/ui/Toast'
import { CLINIC_TYPE_OPTIONS } from '@/lib/specialtyConfig'
import { PLAN_CATALOG } from '@/lib/planCatalog'
import { SelectMenu } from '@/components/ui/SelectMenu'
import { Badge } from '@/components/ui/Badge'

function waLink(phone: string, clinicName: string): string {
  const number = waMeNumber(phone)
  const msg = encodeURIComponent(`Olá! Aqui é do MyClinica, sobre o cadastro da clínica ${clinicName}. 😊`)
  return `https://wa.me/${number}?text=${msg}`
}

interface Props {
  clinics: Clinic[]
  onReload: () => void
}

export function AdminClinicas({ clinics, onReload }: Props) {
  const [search, setSearch] = useState('')
  const [filterStatus, setFilterStatus] = useState('')
  const [editTarget, setEditTarget] = useState<Clinic | null>(null)
  const [showNewModal, setShowNewModal] = useState(false)
  const [newForm, setNewForm] = useState({ name: '', slug: '', clinic_type: 'odonto', email: '', phone: '', address: '' })
  const [saving, setSaving] = useState(false)

  useScrollLock(!!editTarget || showNewModal)

  const filtered = clinics.filter((c) => {
    const matchSearch = !search || c.name.toLowerCase().includes(search.toLowerCase()) || c.slug.includes(search.toLowerCase())
    const matchStatus = !filterStatus || computeClinicStatus(c) === filterStatus
    return matchSearch && matchStatus
  })

  async function handleCreateClinic() {
    if (!newForm.name) { showToast('error', 'Informe o nome da clínica.'); return }
    if (!newForm.slug) { showToast('error', 'Informe o endereço (slug) da clínica.'); return }
    const phoneError = phoneInputError(newForm.phone)
    if (phoneError) { showToast('error', phoneError); return }
    setSaving(true)
    await supabase.from('clinics').insert([newForm])
    setSaving(false)
    setShowNewModal(false)
    setNewForm({ name: '', slug: '', clinic_type: 'odonto', email: '', phone: '', address: '' })
    onReload()
  }

  const PLAN_COLORS: Record<string, string> = {
    essencial:     PLAN_CATALOG.essencial.color,
    completo:      PLAN_CATALOG.completo.color,
    equipe:        PLAN_CATALOG.equipe.color,
    ilimitado:     PLAN_CATALOG.ilimitado.color,
    completo_plus: PLAN_CATALOG.completo_plus.color,
    // Legados — não vendidos mais, só pra clínica antiga que ainda não migrou.
    avancado:      'var(--st-info)',
    basico:        'var(--st-idle)',
    plus:          'var(--st-idle)',
  }
  return (
    <>
      <div className={styles.tableToolbar}>
        <div className={styles.toolbarLeft}>
          <input
            className={styles.searchInput}
            placeholder="Buscar por nome ou slug..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <SelectMenu ariaLabel="Filtrar por status" value={filterStatus} onChange={setFilterStatus}
            options={[
              { value: '', label: 'Todos os status' },
              { value: 'active', label: 'Ativa' },
              { value: 'trial', label: 'Trial' },
              { value: 'trial_expired', label: 'Trial expirado' },
              { value: 'awaiting_first_charge', label: 'Aguardando 1ª cobrança' },
              { value: 'suspended', label: 'Suspensa (atraso)' },
            ]} />
        </div>
        <button className={btn.primary} onClick={() => setShowNewModal(true)}>+ Nova Clínica</button>
      </div>

      <div className={`${styles.richTable} resp-table-wrap`}>
        <table className={`${styles.table} resp-table`}>
          <thead>
            <tr>
              <th>Clínica</th>
              <th>Tipo</th>
              <th>Plano</th>
              <th>Status</th>
              <th>Trial</th>
              <th>Pacientes</th>
              <th>Mensalidade</th>
              <th>Contato</th>
              <th>Criada</th>
              <th>Ações</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr><td colSpan={10} className={styles.empty}>Nenhuma clínica encontrada.</td></tr>
            ) : filtered.map((c) => (
              <tr key={c.id} className={styles.clinicRow}>
                <td>
                  <div className={styles.clinicCell}>
                    <div className={styles.clinicLogo}>
                      {c.logo_url
                        ? <img src={c.logo_url} alt={c.name} className={styles.logoThumb} />
                        : <div className={styles.logoInitials} style={c.primary_color ? { background: c.primary_color, color: '#FFFFFF' } : undefined}>{c.name[0]}</div>
                      }
                    </div>
                    <div>
                      <p className={styles.clinicName}>{c.name}</p>
                      <code className={styles.clinicSlug}>{c.slug}</code>
                    </div>
                  </div>
                </td>
                <td data-label="Tipo"><span className={styles.typeChip}>{c.clinic_type}</span></td>
                <td data-label="Plano">
                  <span className={styles.planPill} style={{ '--tone': PLAN_COLORS[c.plan ?? 'basico'] ?? 'var(--st-idle)' } as React.CSSProperties}>
                    {c.plan ?? 'basico'}
                  </span>
                </td>
                <td data-label="Status"><StatusBadge clinic={c} /></td>
                <td data-label="Trial">
                  {!c.trial_ends_at ? (
                    <span style={{ fontSize: '0.75rem', color: 'var(--st-ok)', fontWeight: 600 }}>Permanente</span>
                  ) : new Date() > new Date(c.trial_ends_at) ? (
                    <span style={{ fontSize: '0.75rem', color: 'var(--danger-text)', fontWeight: 600 }}>Expirado</span>
                  ) : (
                    <span style={{ fontSize: '0.75rem', color: 'var(--st-wait)', fontWeight: 600 }}>
                      até {new Date(c.trial_ends_at).toLocaleDateString('pt-BR')}
                    </span>
                  )}
                </td>
                <td data-label="Pacientes" className={styles.patientCount}>{c.max_patients ?? 200}</td>
                <td data-label="Mensalidade">
                  <Badge tone={c.billing_paid ? 'success' : 'warning'}>{c.billing_paid ? 'Pago' : 'Pendente'}</Badge>
                  {c.billing_due_day && (
                    <span style={{ display: 'block', fontSize: '0.7rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
                      vence dia {c.billing_due_day}
                    </span>
                  )}
                </td>
                <td data-label="Contato">
                  {c.phone ? (
                    <div className={styles.contactCell}>
                      <span className={styles.contactPhone}>{formatBrPhone(c.phone)}</span>
                      <a
                        href={waLink(c.phone, c.name)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={styles.contactWa}
                        title={`Falar com ${c.name} no WhatsApp`}
                      >
                        <Icon name="phone" size={12} /> WhatsApp
                      </a>
                    </div>
                  ) : (
                    <span className={styles.contactEmpty}>—</span>
                  )}
                </td>
                <td data-label="Criada" className={styles.dateCell}>{formatDate(c.created_at, true)}</td>
                <td data-label="Ações">
                  <div className={styles.rowActions}>
                    <button className={btn.secondary} onClick={() => setEditTarget(c)} title="Editar clínica">
                      Editar
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editTarget && (
        <ClinicEditModal
          clinic={editTarget}
          onClose={() => setEditTarget(null)}
          onSaved={() => { setEditTarget(null); onReload() }}
        />
      )}

      <Modal
        open={showNewModal}
        onClose={() => setShowNewModal(false)}
        size="sm"
        title="Nova clínica"
        footer={
          <>
            <button type="button" className={btn.secondary} onClick={() => setShowNewModal(false)}>Cancelar</button>
            <button type="button" className={btn.primary} onClick={handleCreateClinic} disabled={saving}>
              {saving ? 'Criando...' : 'Criar clínica'}
            </button>
          </>
        }
      >
        {([['name','Nome *','text'],['slug','Slug *','text'],['email','E-mail','email'],['phone','Telefone','tel'],['address','Endereço','text']] as [string,string,string][]).map(([k,l,t]) => (
          <div className={f.field} key={k}>
            <label>{l}</label>
            {k === 'phone'
              ? <PhoneInput value={newForm.phone} onChange={(v) => setNewForm((p) => ({ ...p, phone: v }))} />
              : <input type={t} value={(newForm as Record<string,string>)[k]} onChange={(e) => setNewForm((p) => ({ ...p, [k]: e.target.value }))} />}
          </div>
        ))}
        <div className={f.field}>
          <label>Tipo</label>
          <SelectMenu variant="field" ariaLabel="Tipo" value={newForm.clinic_type}
            onChange={v => setNewForm((p) => ({ ...p, clinic_type: v }))}
            options={CLINIC_TYPE_OPTIONS.map(o => ({ value: o.value, label: o.label }))} />
        </div>
      </Modal>
    </>
  )
}
