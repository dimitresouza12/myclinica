// Medidas por órgão do laudo de ultrassom: três dimensões em cm e volume pelo elipsoide (0,523 x A x B x C).
import { parseDecimal } from './clinicalCalc'

export const ORGAOS_USG = [
  'Rim direito', 'Rim esquerdo', 'Fígado (lobo direito)', 'Baço', 'Tireoide, lobo direito', 'Tireoide, lobo esquerdo',
  'Próstata', 'Útero', 'Ovário direito', 'Ovário esquerdo', 'Testículo direito', 'Testículo esquerdo', 'Bexiga',
] as const

export interface Medida { orgao: string; a: number; b?: number; c?: number }

const fmt = (n: number) => n.toFixed(1).replace('.', ',')

/** Volume em cm³ pelo elipsoide; precisa das três medidas. */
export function volumeElipsoide(a: number, b: number, c: number): number {
  return Math.round(0.523 * a * b * c * 10) / 10
}

/** Lê as medidas digitadas (cm). Devolve null se a primeira não for um número entre 0,1 e 60. */
export function lerMedida(orgao: string, a: string, b: string, c: string): Medida | null {
  const [x, y, z] = [a, b, c].map(v => parseDecimal(v))
  if (!(x >= 0.1 && x <= 60)) return null
  const ok = (n: number) => Number.isFinite(n) && n >= 0.1 && n <= 60
  return { orgao, a: x, b: ok(y) ? y : undefined, c: ok(y) && ok(z) ? z : undefined }
}

/** "Rim direito: 10,2 x 4,5 x 4,1 cm (volume 98,2 cm³)." */
export function textoMedida(m: Medida): string {
  const dims = [m.a, m.b, m.c].filter((n): n is number => n !== undefined).map(fmt).join(' x ')
  const vol = m.b !== undefined && m.c !== undefined ? ` (volume ${fmt(volumeElipsoide(m.a, m.b, m.c))} cm³)` : ''
  return `${m.orgao}: ${dims} cm${vol}.`
}
