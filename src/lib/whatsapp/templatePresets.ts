// Modelos prontos das mensagens automáticas. A clínica escolhe um em vez de escrever o texto:
// o texto escolhido é gravado nas mesmas colunas de sempre (message_template, lembrete_template,
// aniversario_template), então a rotina de envio e a validação não mudam.

import {
  DEFAULT_MESSAGE_TEMPLATE, DEFAULT_LEMBRETE_TEMPLATE, DEFAULT_ANIVERSARIO_TEMPLATE,
} from './settings'

export interface TemplatePreset {
  id: 'simpatico' | 'formal' | 'curto'
  label: string
  text: string
}

export const CONFIRM_PRESETS: TemplatePreset[] = [
  { id: 'simpatico', label: 'Simpático', text: DEFAULT_MESSAGE_TEMPLATE },
  { id: 'formal', label: 'Formal', text: 'Prezado(a) {paciente}, a {clinica} informa que sua consulta está agendada para {data} às {hora}{com_profissional}.' },
  { id: 'curto', label: 'Curto', text: '{paciente}, sua consulta na {clinica} é {data} às {hora}.' },
]

export const LEMBRETE_PRESETS: TemplatePreset[] = [
  { id: 'simpatico', label: 'Simpático', text: DEFAULT_LEMBRETE_TEMPLATE },
  { id: 'formal', label: 'Formal', text: 'Prezado(a) {paciente}, lembramos que sua consulta na {clinica} acontece {data} às {hora}{com_profissional}.' },
  { id: 'curto', label: 'Curto', text: '{paciente}, lembrete: consulta {data} às {hora} na {clinica}.' },
]

export const ANIVERSARIO_PRESETS: TemplatePreset[] = [
  { id: 'simpatico', label: 'Simpático', text: DEFAULT_ANIVERSARIO_TEMPLATE },
  { id: 'formal', label: 'Formal', text: 'Prezado(a) {paciente}, a {clinica} lhe deseja um feliz aniversário, com saúde e muitas alegrias.' },
  { id: 'curto', label: 'Curto', text: 'Feliz aniversário, {paciente}! Um abraço da {clinica}.' },
]
