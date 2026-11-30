// "Adicionar vários procedimentos": lê uma lista colada (uma linha por procedimento) e separa o que pode ser
// cadastrado do que precisa de atenção. Funções puras: quem grava é a página de Procedimentos.
// Formato por linha: nome; valor; categoria (valor e categoria são opcionais). Colar de planilha (tab) também vale.

export interface LoteLinha {
  /** número da linha na lista colada (1 = primeira), para apontar o erro */
  line: number
  name: string
  price: number
  category: string | null
}

export type LoteProblema = 'sem_nome' | 'valor_invalido' | 'repetido_na_lista' | 'ja_cadastrado'

export interface LoteProblemaLinha { line: number; raw: string; problem: LoteProblema }

export interface LoteResultado {
  valid: LoteLinha[]
  problems: LoteProblemaLinha[]
}

export const LOTE_MAX = 200

export const LOTE_PROBLEMA_LABEL: Record<LoteProblema, string> = {
  sem_nome: 'Sem nome',
  valor_invalido: 'Valor inválido',
  repetido_na_lista: 'Repetido na lista',
  ja_cadastrado: 'Já cadastrado',
}

/** Chave de comparação de nome: sem acento, sem diferença de maiúscula ou espaço sobrando. */
export function nameKey(name: string): string {
  return name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim().toLowerCase()
}

/** "250", "250,50", "1.250,50", "R$ 1.250,50", "250.5": devolve o número ou null se não der para entender. */
export function parsePrice(raw: string): number | null {
  let s = raw.replace(/R\$/gi, '').replace(/\s/g, '')
  if (s === '') return null
  if (!/^\d+([.,]\d+)*$/.test(s)) return null
  const lastComma = s.lastIndexOf(',')
  const lastDot = s.lastIndexOf('.')
  if (lastComma >= 0 && lastDot >= 0) {
    // o último separador é o decimal; o outro é milhar
    const dec = Math.max(lastComma, lastDot)
    s = s.slice(0, dec).replace(/[.,]/g, '') + '.' + s.slice(dec + 1)
  } else if (lastComma >= 0 || lastDot >= 0) {
    const sep = lastComma >= 0 ? ',' : '.'
    const parts = s.split(sep)
    const last = parts[parts.length - 1]
    // vários separadores iguais ou "1.250" (ponto com 3 dígitos depois) = milhar; o resto = decimal
    const milhar = parts.length > 2 || (sep === '.' && last.length === 3)
    s = milhar ? parts.join('') : `${parts[0]}.${last}`
  }
  const n = Number(s)
  if (!Number.isFinite(n) || n < 0 || n > 1_000_000) return null
  return Math.round(n * 100) / 100
}

export function parseLote(text: string, existingNames: string[]): LoteResultado {
  const taken = new Set(existingNames.map(nameKey))
  const seen = new Set<string>()
  const valid: LoteLinha[] = []
  const problems: LoteProblemaLinha[] = []

  text.split(/\r?\n/).forEach((rawLine, i) => {
    const raw = rawLine.trim()
    if (raw === '') return
    const line = i + 1
    const cols = raw.split(/\t|;/).map(c => c.trim())
    const name = cols[0] ?? ''
    if (name === '') { problems.push({ line, raw, problem: 'sem_nome' }); return }

    let price = 0
    if ((cols[1] ?? '') !== '') {
      const p = parsePrice(cols[1])
      if (p == null) { problems.push({ line, raw, problem: 'valor_invalido' }); return }
      price = p
    }
    const key = nameKey(name)
    if (taken.has(key)) { problems.push({ line, raw, problem: 'ja_cadastrado' }); return }
    if (seen.has(key)) { problems.push({ line, raw, problem: 'repetido_na_lista' }); return }
    seen.add(key)
    valid.push({ line, name, price, category: (cols[2] ?? '') !== '' ? cols[2] : null })
  })

  return { valid, problems }
}
