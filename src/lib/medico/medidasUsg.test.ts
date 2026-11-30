import { describe, it, expect } from 'vitest'
import { volumeElipsoide, lerMedida, textoMedida } from './medidasUsg'

describe('medidasUsg', () => {
  it('volume do elipsoide', () => { expect(volumeElipsoide(10, 5, 4)).toBe(104.6) })
  it('texto com três medidas traz o volume', () => {
    expect(textoMedida(lerMedida('Rim direito', '10,2', '4,5', '4,1')!)).toBe('Rim direito: 10,2 x 4,5 x 4,1 cm (volume 98,4 cm³).')
  })
  it('duas medidas não calculam volume; vazio ou absurdo é null', () => {
    expect(textoMedida(lerMedida('Útero', '7', '4', '')!)).toBe('Útero: 7,0 x 4,0 cm.')
    expect(lerMedida('Útero', '', '', '')).toBeNull()
    expect(lerMedida('Útero', '900', '', '')).toBeNull()
  })
})
