'use client'
import { formatBrPhone } from '@/lib/phoneFormat'
import { useState, useEffect, useRef, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { useAuthStore } from '@/store/auth'
import { usePermissions } from '@/hooks/usePermissions'
import { Portal } from '@/components/ui/Portal'
import { patientSearchOr } from '@/lib/patientSearchFilter'
import { patientHref } from '@/lib/prontuario/navigation'
import { canLeave } from '@/lib/prontuario/leaveGuard'
import type { Patient } from '@/types'
import styles from './GlobalSearch.module.css'

export function GlobalSearch({ size = 'default', placeholder = 'Buscar paciente' }: { size?: 'default' | 'bar'; placeholder?: string }) {
  const { clinic } = useAuthStore()
  // Só consulta pacientes quem tem Ver em Pacientes, Agenda ou Prontuário (admin sempre)
  const pacientesPerm = usePermissions('pacientes')
  const agendaPerm = usePermissions('agenda')
  const prontuarioPerm = usePermissions('prontuario')
  const canSearchPatients = pacientesPerm.canView || agendaPerm.canView || prontuarioPerm.canView
  const router = useRouter()
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<Patient[]>([])
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [dropPos, setDropPos] = useState({ top: 0, left: 0, width: 0 })
  const wrapRef = useRef<HTMLDivElement>(null)
  // a lista é desenhada num Portal (fora do wrapRef): clicar nela não pode contar como "clique fora"
  const dropRef = useRef<HTMLDivElement>(null)

  const updatePos = useCallback(() => {
    if (wrapRef.current) {
      const r = wrapRef.current.getBoundingClientRect()
      setDropPos({ top: r.bottom + 6, left: r.left, width: r.width })
    }
  }, [])

  useEffect(() => {
    if (open) updatePos()
  }, [open, updatePos])

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      const target = e.target as Node
      if (wrapRef.current?.contains(target) || dropRef.current?.contains(target)) return
      setOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  useEffect(() => {
    if (!canSearchPatients || !query.trim() || !clinic?.id) { setResults([]); setOpen(false); return }
    const t = setTimeout(async () => {
      setLoading(true)
      const term = query.trim().toLowerCase()
      const { data } = await supabase
        .from('patients')
        .select('id, name, phone, pet_name')
        .eq('clinic_id', clinic.id)
        .eq('is_active', true)
        .or(patientSearchOr(term))
        .limit(6)
      setResults((data ?? []) as Patient[])
      setOpen(true)
      setLoading(false)
    }, 250)
    return () => clearTimeout(t)
  }, [query, clinic?.id, canSearchPatients])

  async function handleSelect(p: Patient) {
    setOpen(false)
    // dentro de um prontuário com alterações não salvas, pergunta antes de trocar de paciente
    if (!(await canLeave())) return
    setQuery('')
    router.push(patientHref(p.id))
  }

  if (!canSearchPatients) return null

  const showDropdown = open && (results.length > 0 || (!loading && query.trim().length > 0))

  return (
    <div className={`${styles.wrap} ${size === 'bar' ? styles.wrapBar : ''}`} ref={wrapRef}>
      <div className={styles.inputWrap}>
        <span className={styles.icon}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
          </svg>
        </span>
        <input
          className={styles.input}
          placeholder={placeholder}
          aria-label={placeholder}
          value={query}
          onChange={e => setQuery(e.target.value)}
          onFocus={() => results.length > 0 && setOpen(true)}
          onKeyDown={e => {
            if (e.key === 'Escape') setOpen(false)
            else if (e.key === 'Enter' && results.length > 0) { e.preventDefault(); void handleSelect(results[0]) }
          }}
        />
        {loading && <span className={styles.spinner}>⟳</span>}
      </div>

      {showDropdown && (
        <Portal>
          <div
            ref={dropRef}
            className={styles.dropdown}
            style={{ top: dropPos.top, left: dropPos.left, width: dropPos.width }}
          >
            {results.length > 0 ? results.map(p => (
              <button key={p.id} className={styles.item} onClick={() => handleSelect(p)}>
                <span className={styles.itemName}>{p.name}{p.pet_name ? ` · ${p.pet_name}` : ''}</span>
                {p.phone && <span className={styles.itemPhone}>{formatBrPhone(p.phone)}</span>}
              </button>
            )) : (
              <p className={styles.empty}>Nenhum paciente encontrado.</p>
            )}
          </div>
        </Portal>
      )}
    </div>
  )
}
