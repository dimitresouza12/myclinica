import { describe, expect, it } from 'vitest'
import { parseChannelParam, urlBase64ToUint8Array } from './push'

describe('push (navegador)', () => {
  it('converte a chave base64url em bytes', () => {
    expect(Array.from(urlBase64ToUint8Array('AQID'))).toEqual([1, 2, 3])
    expect(Array.from(urlBase64ToUint8Array('-_8'))).toEqual([251, 255])
  })
  it('só aceita uuid como id de conversa', () => {
    expect(parseChannelParam('452b80c8-0f1a-4a05-89ee-d001e44543d3')).toBe('452b80c8-0f1a-4a05-89ee-d001e44543d3')
    expect(parseChannelParam('../x')).toBeNull()
    expect(parseChannelParam(null)).toBeNull()
  })
})
