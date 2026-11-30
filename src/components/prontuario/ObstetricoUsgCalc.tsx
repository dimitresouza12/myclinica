'use client'

import { useState } from 'react'
import styles from './TabFicha.module.css'
import btn from '@/components/ui/button.module.css'
import { hojeBrasil } from '@/lib/brasilDate'
import { igPorCcn, igPorBiometria, pesoFetalHadlock, dppPorIg, dataBR } from '@/lib/medico/obstetricoUsg'

/** Calcula idade gestacional (CCN ou biometria), DPP ultrassonográfica e peso fetal estimado; devolve o texto para a conclusão. */
export function ObstetricoUsgCalc({ onInsert }: { onInsert: (text: string) => void }) {
  const [ccn, setCcn] = useState('')
  const [dbp, setDbp] = useState('')
  const [cc, setCc] = useState('')
  const [ca, setCa] = useState('')
  const [cf, setCf] = useState('')

  const igCcn = igPorCcn(ccn)
  const igBio = igPorBiometria(dbp, cc, ca, cf)
  const peso = pesoFetalHadlock(dbp, cc, ca, cf)
  const ig = igCcn ?? igBio
  const dpp = ig ? dppPorIg(ig.days, hojeBrasil()) : null

  const linhas: string[] = []
  if (igCcn) linhas.push(`IG por CCN (${ccn} mm): ${igCcn.label.replace('s', ' semanas e ').replace('d', ' dias')}.`)
  if (igBio) linhas.push(`IG por biometria: ${igBio.label.replace('s', ' semanas e ').replace('d', ' dias')}.`)
  if (peso) linhas.push(`Peso fetal estimado (Hadlock): ${peso} g.`)
  if (dpp) linhas.push(`DPP ultrassonográfica: ${dataBR(dpp)}.`)

  const num = (v: string, set: (s: string) => void, label: string) => (
    <div className={styles.field}>
      <label>{label}</label>
      <input inputMode="decimal" value={v} placeholder="mm" onChange={e => set(e.target.value.replace(/[^\d.,]/g, ''))} />
    </div>
  )

  return (
    <div className={styles.field} style={{ marginBottom: '0.75rem' }}>
      <label>Calculadora obstétrica</label>
      <div className={styles.grid2}>
        {num(ccn, setCcn, 'CCN (1º trimestre)')}
        {num(dbp, setDbp, 'DBP')}
        {num(cc, setCc, 'CC')}
        {num(ca, setCa, 'CA')}
        {num(cf, setCf, 'CF')}
      </div>
      {linhas.length > 0
        ? <>
            {linhas.map(l => <p key={l} className={styles.calcResult}>{l}</p>)}
            <button type="button" className={btn.secondary} onClick={() => onInsert(linhas.join(' '))}>Inserir na conclusão</button>
          </>
        : <p className={styles.calcHint}>Informe o CCN, ou DBP, CC, CA e CF em milímetros. Percentil de peso não é calculado: confira na tabela de referência da clínica.</p>}
    </div>
  )
}
