import { describe, it, expect, vi } from 'vitest'

vi.mock('@/lib/supabase', () => ({ supabase: {} }))

import { scaleParts, recordPaymentParts, paymentMethodSummary, formatPaymentParts } from './pagamento'

describe('pagamento', () => {
  it('scaleParts mantém a proporção e fecha no total', () => {
    const out = scaleParts([{ method: 'pix', amount: 100 }, { method: 'dinheiro', amount: 50 }], 300)
    expect(out).toEqual([{ method: 'pix', amount: 200 }, { method: 'dinheiro', amount: 100 }])
  })
  it('scaleParts fecha centavos na última parte', () => {
    const out = scaleParts([{ method: 'pix', amount: 1 }, { method: 'dinheiro', amount: 1 }, { method: 'cartao_debito', amount: 1 }], 100)!
    expect(out.reduce((s, p) => s + p.amount, 0)).toBeCloseTo(100, 2)
  })
  it('scaleParts sem partes devolve null', () => {
    expect(scaleParts(null, 10)).toBeNull()
  })
  it('recordPaymentParts: simples, misto e sem forma', () => {
    expect(recordPaymentParts({ total_amount: 80, payment_method: 'pix' })).toEqual([{ method: 'pix', amount: 80 }])
    expect(recordPaymentParts({ total_amount: 150, payment_method: 'misto', payment_parts: [{ method: 'pix', amount: 100 }, { method: 'dinheiro', amount: 50 }] })).toHaveLength(2)
    expect(recordPaymentParts({ total_amount: 80, payment_method: null })).toEqual([])
  })
  it('rótulos', () => {
    expect(paymentMethodSummary('misto', [{ method: 'pix', amount: 1 }, { method: 'dinheiro', amount: 2 }])).toBe('Misto (PIX + Dinheiro)')
    expect(formatPaymentParts([{ method: 'pix', amount: 100 }])).toBe('PIX')
  })
})
