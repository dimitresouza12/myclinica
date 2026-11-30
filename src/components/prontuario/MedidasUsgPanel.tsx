'use client'

import { useState } from 'react'
import styles from './TabFicha.module.css'
import btn from '@/components/ui/button.module.css'
import { ORGAOS_USG, lerMedida, textoMedida } from '@/lib/medico/medidasUsg'
import { USG_MODELOS, USG_PREPARO } from '@/lib/medico/usgModelos'
import { SelectMenu } from '@/components/ui/SelectMenu'
import { showToast } from '@/components/ui/Toast'

/** Medidas por órgão (com volume) para os Achados e orientações de preparo para o paciente. */
export function MedidasUsgPanel({ onInsert }: { onInsert: (text: string) => void }) {
  const [orgao, setOrgao] = useState<string>(ORGAOS_USG[0])
  const [a, setA] = useState('')
  const [b, setB] = useState('')
  const [c, setC] = useState('')
  const [exame, setExame] = useState('')

  const medida = lerMedida(orgao, a, b, c)
  const preparo = exame ? USG_PREPARO[exame] : null

  function inserir() {
    if (!medida) { showToast('error', 'Informe ao menos a primeira medida do órgão, em centímetros.'); return }
    onInsert(textoMedida(medida))
    setA(''); setB(''); setC('')
  }
  async function copiar() {
    if (!preparo) return
    try { await navigator.clipboard.writeText(preparo); showToast('ok', 'Orientações copiadas.') } catch { showToast('error', 'Não foi possível copiar. Selecione o texto e copie.') }
  }
  const dim = (v: string, set: (s: string) => void, label: string) => (
    <div className={styles.field}>
      <label>{label}</label>
      <input inputMode="decimal" value={v} placeholder="cm" onChange={e => set(e.target.value.replace(/[^\d.,]/g, ''))} />
    </div>
  )

  return (
    <>
      <div className={styles.field} style={{ marginBottom: '0.75rem' }}>
        <label>Medidas por órgão</label>
        <SelectMenu variant="field" ariaLabel="Órgão medido" value={orgao} onChange={setOrgao}
          options={ORGAOS_USG.map(o => ({ value: o, label: o }))} />
        <div className={styles.grid2}>
          {dim(a, setA, 'Comprimento')}
          {dim(b, setB, 'Largura')}
          {dim(c, setC, 'Espessura')}
        </div>
        {medida
          ? <p className={styles.calcResult}>{textoMedida(medida)}</p>
          : <p className={styles.calcHint}>Informe as medidas em cm. Com as três, o volume é calculado (elipsoide). O texto entra nos Achados.</p>}
        <button type="button" className={btn.secondary} onClick={inserir}>Inserir nos achados</button>
      </div>
      <div className={styles.field} style={{ marginBottom: '0.75rem' }}>
        <label>Preparo do paciente</label>
        <SelectMenu variant="field" ariaLabel="Exame para orientações de preparo" value={exame} placeholder="Escolher o exame"
          onChange={setExame} options={USG_MODELOS.map(m => ({ value: m.id, label: m.label }))} />
        {preparo && (
          <>
            <p className={styles.calcResult} style={{ fontWeight: 400 }}>{preparo}</p>
            <button type="button" className={btn.secondary} onClick={copiar}>Copiar orientações</button>
          </>
        )}
      </div>
    </>
  )
}
