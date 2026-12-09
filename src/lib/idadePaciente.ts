import { hojeBrasil } from '@/lib/brasilDate'

/**
 * Idade do paciente para exibir ao lado do nome: "42 anos", "1 ano", "8 meses", "12 dias".
 * Calculada a partir de "AAAA-MM-DD" (ou ISO com hora) e do dia de hoje no Brasil; vazio sem data válida
 * ou com nascimento no futuro. Bebê de menos de 1 ano aparece em meses (laudo e triagem pedem a idade exata).
 */
export function idadePaciente(birth: string | null | undefined, hoje: string = hojeBrasil()): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(birth ?? '')
  const h = /^(\d{4})-(\d{2})-(\d{2})/.exec(hoje)
  if (!m || !h) return ''
  const by = +m[1], bm = +m[2], bd = +m[3]
  const hy = +h[1], hm = +h[2], hd = +h[3]
  if (bm < 1 || bm > 12 || bd < 1 || bd > 31) return ''
  if ((hy * 10000 + hm * 100 + hd) < (by * 10000 + bm * 100 + bd)) return ''
  let meses = (hy - by) * 12 + (hm - bm)
  if (hd < bd) meses -= 1
  if (meses >= 12) {
    const anos = Math.floor(meses / 12)
    return anos > 130 ? '' : `${anos} ${anos === 1 ? 'ano' : 'anos'}`
  }
  if (meses >= 1) return `${meses} ${meses === 1 ? 'mês' : 'meses'}`
  const dias = Math.round((Date.UTC(hy, hm - 1, hd) - Date.UTC(by, bm - 1, bd)) / 86_400_000)
  return `${dias} ${dias === 1 ? 'dia' : 'dias'}`
}
