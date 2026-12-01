import { describe, it, expect } from 'vitest'
import { CONFIRM_PRESETS, LEMBRETE_PRESETS, ANIVERSARIO_PRESETS } from './templatePresets'
import { DEFAULT_SETTINGS, DEFAULT_MESSAGE_TEMPLATE, DEFAULT_LEMBRETE_TEMPLATE, DEFAULT_ANIVERSARIO_TEMPLATE, validateSettings } from './settings'

describe('modelos prontos das mensagens', () => {
  it('o primeiro modelo de cada envio é o texto padrão', () => {
    expect(CONFIRM_PRESETS[0].text).toBe(DEFAULT_MESSAGE_TEMPLATE)
    expect(LEMBRETE_PRESETS[0].text).toBe(DEFAULT_LEMBRETE_TEMPLATE)
    expect(ANIVERSARIO_PRESETS[0].text).toBe(DEFAULT_ANIVERSARIO_TEMPLATE)
  })

  it.each(CONFIRM_PRESETS)('confirmação "$label" passa na validação', p => {
    expect(validateSettings({ ...DEFAULT_SETTINGS, messageTemplate: p.text }).ok).toBe(true)
  })
  it.each(LEMBRETE_PRESETS)('lembrete "$label" passa na validação', p => {
    expect(validateSettings({ ...DEFAULT_SETTINGS, lembreteTemplate: p.text }).ok).toBe(true)
  })
  it.each(ANIVERSARIO_PRESETS)('aniversário "$label" passa na validação (só paciente e clínica)', p => {
    expect(validateSettings({ ...DEFAULT_SETTINGS, aniversarioTemplate: p.text }).ok).toBe(true)
  })
})
