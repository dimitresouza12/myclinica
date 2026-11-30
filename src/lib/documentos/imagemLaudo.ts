// Imagens do exame dentro do laudo: reduz a foto no navegador e devolve data URI JPEG, que o editor de
// documentos aceita (sanitizeRichHtml libera data:image). O arquivo original não sai do computador.

export const LAUDO_IMG_MAX_LADO = 900
export const LAUDO_IMG_MAX_QTD = 6

/** Largura/altura finais mantendo a proporção, sem ampliar. */
export function dimensoesReduzidas(w: number, h: number, max = LAUDO_IMG_MAX_LADO): { w: number; h: number } {
  if (!(w > 0 && h > 0)) return { w: 0, h: 0 }
  const f = Math.min(1, max / Math.max(w, h))
  return { w: Math.max(1, Math.round(w * f)), h: Math.max(1, Math.round(h * f)) }
}

export function ehImagemSuportada(file: { type: string }): boolean {
  return /^image\/(jpeg|png|webp)$/i.test(file.type)
}

export async function arquivoParaDataUri(file: File): Promise<string> {
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((ok, erro) => {
      const el = new Image()
      el.onload = () => ok(el)
      el.onerror = () => erro(new Error('Não foi possível abrir a imagem.'))
      el.src = url
    })
    const { w, h } = dimensoesReduzidas(img.naturalWidth, img.naturalHeight)
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Não foi possível processar a imagem.')
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, w, h)
    ctx.drawImage(img, 0, 0, w, h)
    return canvas.toDataURL('image/jpeg', 0.82)
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** HTML de uma imagem de exame (largura de metade da página, centralizada por linha). */
export function htmlImagemExame(dataUri: string, legenda: string): string {
  const alt = legenda.replace(/[<>"&]/g, '')
  return `<img src="${dataUri}" alt="${alt}" width="260">`
}
