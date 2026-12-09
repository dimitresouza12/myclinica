import { describe, expect, it } from 'vitest'
import { validarAssinaturaPixBoleto } from './validarPixBoleto'
import { TERMO_VERSAO_PIX_BOLETO, montarTermoPixBoleto } from './termoAssinatura'

const base = () => ({
  clinicId: '11111111-1111-4111-8111-111111111111',
  plan: 'completo',
  expectedFullValue: 129.9,
  termsAccepted: true,
  termsVersion: TERMO_VERSAO_PIX_BOLETO,
  holder: { name: 'Fulano de Tal', email: 'f@x.com', cpfCnpj: '529.982.247-25', phone: '(85) 99999-8888' },
})

describe('validarAssinaturaPixBoleto', () => {
  it('aceita um corpo válido e normaliza CPF e telefone', () => {
    const r = validarAssinaturaPixBoleto(base())
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.value.holder.cpfCnpj).toBe('52998224725')
      expect(r.value.holder.phone).toBe('85999998888')
      expect(r.value.plan).toBe('completo')
    }
  })

  it('recusa sem aceite ou com versão de termo diferente', () => {
    expect(validarAssinaturaPixBoleto({ ...base(), termsAccepted: false }).ok).toBe(false)
    expect(validarAssinaturaPixBoleto({ ...base(), termsVersion: 'outra' }).ok).toBe(false)
  })

  it('recusa CPF inválido, e-mail inválido, plano inválido e valor ausente', () => {
    expect(validarAssinaturaPixBoleto({ ...base(), holder: { ...base().holder, cpfCnpj: '11111111111' } }).ok).toBe(false)
    expect(validarAssinaturaPixBoleto({ ...base(), holder: { ...base().holder, email: 'x' } }).ok).toBe(false)
    expect(validarAssinaturaPixBoleto({ ...base(), plan: 'inexistente' }).ok).toBe(false)
    expect(validarAssinaturaPixBoleto({ ...base(), expectedFullValue: 0 }).ok).toBe(false)
    expect(validarAssinaturaPixBoleto(null).ok).toBe(false)
  })

  it('a mensagem de erro não devolve o valor digitado', () => {
    const r = validarAssinaturaPixBoleto({ ...base(), holder: { ...base().holder, cpfCnpj: '12345678900' } })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).not.toContain('12345678900')
  })
})

describe('montarTermoPixBoleto', () => {
  const i = { planoLabel: 'Completo', valorCheio: 129.9, valorPrimeira: 64.95, dataPrimeira: '15/01/2027', promo: true }
  it('menciona Pix/boleto, a data e o bloqueio; parágrafo promocional só com promo', () => {
    const t = montarTermoPixBoleto(i)
    const txt = JSON.stringify(t)
    expect(txt).toContain('15/01/2027')
    expect(txt.toLowerCase()).toContain('pix')
    expect(txt.toLowerCase()).toContain('boleto')
    expect(txt.length).toBeGreaterThan(JSON.stringify(montarTermoPixBoleto({ ...i, promo: false })).length)
  })
  it('é determinístico (mesma entrada, mesmo texto)', () => {
    expect(JSON.stringify(montarTermoPixBoleto(i))).toBe(JSON.stringify(montarTermoPixBoleto(i)))
  })
})
