// Calculadora obstétrica do laudo de ultrassom. Funções puras; datas "AAAA-MM-DD", "hoje" vem de quem chama.
// Fórmulas publicadas: CCN (Robinson e Fleming, 1975), IG por biometria (Hadlock, 1984) e peso fetal (Hadlock, 4 medidas, 1985).
// Percentil de peso NÃO é calculado aqui: depende de tabela de referência que a clínica escolhe (Hadlock, Intergrowth).

import { parseDecimal } from './clinicalCalc'

const DAY = 86_400_000

export interface IgUsg { days: number; label: string }

function igLabel(days: number): string {
  return `${Math.floor(days / 7)}s${days % 7}d`
}

/** Idade gestacional (dias) pelo comprimento cabeça-nádega em mm (válido de 5 a 84 mm). */
export function igPorCcn(ccnMm: string | number): IgUsg | null {
  const c = parseDecimal(ccnMm)
  if (!(c >= 5 && c <= 84)) return null
  const days = Math.round(8.052 * Math.sqrt(c) + 23.73)
  return { days, label: igLabel(days) }
}

/** Idade gestacional (dias) por DBP, CC e CA em mm e CF em mm (Hadlock 1984). Faixa plausível: 14 a 42 semanas. */
export function igPorBiometria(dbpMm: string, ccMm: string, caMm: string, cfMm: string): IgUsg | null {
  const [bpd, hc, ac, fl] = [dbpMm, ccMm, caMm, cfMm].map(v => parseDecimal(v) / 10)
  if (![bpd, hc, ac, fl].every(n => Number.isFinite(n) && n > 0)) return null
  const weeks = 10.85 + 0.06 * hc * fl + 0.67 * bpd + 0.168 * ac
  const days = Math.round(weeks * 7)
  if (days < 14 * 7 || days > 42 * 7) return null
  return { days, label: igLabel(days) }
}

/** Peso fetal estimado em gramas (Hadlock 4 medidas), entradas em mm. */
export function pesoFetalHadlock(dbpMm: string, ccMm: string, caMm: string, cfMm: string): number | null {
  const [bpd, hc, ac, fl] = [dbpMm, ccMm, caMm, cfMm].map(v => parseDecimal(v) / 10)
  if (![bpd, hc, ac, fl].every(n => Number.isFinite(n) && n > 0)) return null
  const log10 = 1.3596 - 0.00386 * ac * fl + 0.0064 * hc + 0.00061 * bpd * ac + 0.0424 * ac + 0.174 * fl
  const g = Math.round(10 ** log10)
  return g >= 50 && g <= 6000 ? g : null
}

/** DPP ultrassonográfica ("AAAA-MM-DD"): data do exame + (280 dias - IG do exame). */
export function dppPorIg(igDays: number, exameKey: string): string | null {
  const t = Date.parse(`${exameKey}T00:00:00Z`)
  if (!Number.isFinite(t) || igDays < 0 || igDays > 300) return null
  return new Date(t + (280 - igDays) * DAY).toISOString().slice(0, 10)
}

export function dataBR(key: string): string {
  return `${key.slice(8, 10)}/${key.slice(5, 7)}/${key.slice(0, 4)}`
}
