'use client'
import { useEffect, useRef } from 'react'
import { Icon } from '@/components/ui/Icon'
import { formatBytes } from '@/lib/whatsapp/media'
import { MAX_CAPTION } from '@/lib/teamChat/attachments'
import styles from './ChatEquipe.module.css'

export interface PdfPreviewState {
  file: File
  /** nome limpo para mostrar e enviar */
  name: string
}

interface Props {
  state: PdfPreviewState
  caption: string
  onCaption: (v: string) => void
  onCancel: () => void
  onSend: () => void
}

/** Confirmação do PDF antes de enviar: nome, tamanho e legenda opcional. Esc cancela. */
export function PdfPreview({ state, caption, onCaption, onCancel, onSend }: Props) {
  const panelRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  // no computador o foco vai para a legenda; no celular, para o painel (focar o campo abriria o teclado)
  useEffect(() => {
    const fine = window.matchMedia('(hover: hover) and (pointer: fine)').matches
    if (fine) inputRef.current?.focus()
    else panelRef.current?.focus()
  }, [])

  return (
    <div
      ref={panelRef}
      className={styles.imgPrev}
      role="group"
      aria-label="Enviar PDF"
      tabIndex={-1}
      onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); onCancel() } }}
    >
      <div className={styles.pdfPrevCard}>
        <span className={styles.pdfIcon} aria-hidden="true"><Icon name="file" size={22} /></span>
        <span className={styles.pdfMeta}>
          <b className={styles.pdfName}>{state.name}</b>
          <span>PDF · {formatBytes(state.file.size)}</span>
        </span>
      </div>
      <div className={styles.imgPrevRow}>
        <button type="button" className={styles.recCancel} onClick={onCancel} aria-label="Cancelar o envio do PDF" title="Cancelar">
          <Icon name="close" size={20} />
        </button>
        <input
          ref={inputRef}
          type="text"
          className={styles.imgPrevCaption}
          value={caption}
          maxLength={MAX_CAPTION}
          placeholder="Adicionar legenda (opcional)"
          aria-label="Legenda do PDF"
          onChange={e => onCaption(e.target.value)}
          onKeyDown={e => {
            if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return
            if (e.key === 'Enter') { e.preventDefault(); onSend() }
          }}
        />
        <button type="button" className={styles.send} onClick={onSend} aria-label="Enviar PDF" title="Enviar PDF">
          <Icon name="send" size={18} />
        </button>
      </div>
    </div>
  )
}
