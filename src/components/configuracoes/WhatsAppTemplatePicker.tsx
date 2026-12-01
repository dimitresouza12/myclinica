'use client'
import type { TemplatePreset } from '@/lib/whatsapp/templatePresets'
import styles from './WhatsAppSettingsForm.module.css'

/** No WhatsApp, *texto* aparece em negrito: a prévia mostra do mesmo jeito. */
function WhatsAppText({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\*[^*\n]+\*)/g).map((part, i) =>
        /^\*[^*\n]+\*$/.test(part) ? <strong key={i}>{part.slice(1, -1)}</strong> : <span key={i}>{part}</span>,
      )}
    </>
  )
}

interface Props {
  /** Nome do grupo de opções (também liga as opções entre si). */
  name: string
  legend: string
  presets: TemplatePreset[]
  /** Texto hoje salvo. Se não for igual a nenhum modelo (texto antigo da clínica), ele aparece como opção extra. */
  value: string
  onChange: (text: string) => void
  /** Texto com dados de exemplo, como o paciente receberia. */
  render: (text: string) => string
}

/** Escolha do modelo da mensagem: cada opção mostra como o paciente vai receber. */
export function WhatsAppTemplatePicker({ name, legend, presets, value, onChange, render }: Props) {
  const custom = presets.some(p => p.text === value) ? null : value
  const options: { key: string; label: string; text: string }[] = [
    ...presets.map(p => ({ key: p.id, label: p.label, text: p.text })),
    ...(custom ? [{ key: 'atual', label: 'Texto atual da clínica', text: custom }] : []),
  ]

  return (
    <fieldset className={styles.pickerSet}>
      <legend className={styles.label}>{legend}</legend>
      {options.map(o => (
        <label key={o.key} className={`${styles.option} ${o.text === value ? styles.optionOn : ''}`}>
          <input type="radio" name={name} checked={o.text === value} onChange={() => onChange(o.text)} />
          <span className={styles.optionBody}>
            <strong>{o.label}</strong>
            <span className={styles.bubble}><WhatsAppText text={render(o.text)} /></span>
          </span>
        </label>
      ))}
    </fieldset>
  )
}
