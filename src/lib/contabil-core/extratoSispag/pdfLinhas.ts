// As linhas de texto de um PDF (porte de `groupTextLines`, em `bankReconciliation/statementPdf.ts` do Concilia BPO,
// commit 41c51b6): só o agrupamento por altura, que os leitores do extrato do Itaú usam.

export interface PdfTextItem {
  page: number
  x: number
  y: number
  width: number
  height: number
  text: string
}

export interface PdfLine {
  page: number
  y: number
  height: number
  text: string
  // Trecho do texto ocupado por cada pedaço, com a posição horizontal dele na página
  spans: { start: number; end: number; x: number; width: number }[]
}

/** Agrupa os pedaços de texto em linhas: mesma página, mesma altura, da esquerda para a direita */
export function groupTextLines(items: PdfTextItem[]): PdfLine[] {
  const pages = [...new Set(items.map((i) => i.page))].sort((a, b) => a - b)
  const lines: PdfLine[] = []

  for (const page of pages) {
    // y cresce para cima no PDF: topo da página primeiro
    const sorted = items.filter((i) => i.page === page && i.text.trim()).sort((a, b) => b.y - a.y || a.x - b.x)
    let current: PdfTextItem[] = []
    let currentY = 0

    const flush = () => {
      if (current.length === 0) return
      current.sort((a, b) => a.x - b.x)
      let text = ''
      const spans: PdfLine['spans'] = []
      let previousEnd: number | null = null
      for (const item of current) {
        const piece = item.text.replace(/\s+/g, ' ')
        const gap = previousEnd === null ? 0 : item.x - previousEnd
        if (text && gap > Math.max(1, item.height * 0.15) && !text.endsWith(' ') && !piece.startsWith(' ')) text += ' '
        const start = text.length
        text += piece
        spans.push({ start, end: text.length, x: item.x, width: item.width })
        previousEnd = item.x + item.width
      }
      const height = Math.max(...current.map((i) => i.height || 0))
      lines.push({ page, y: currentY, height, text: text.trim(), spans })
      current = []
    }

    for (const item of sorted) {
      const tolerance = Math.max(2, (item.height || 8) * 0.45)
      if (current.length > 0 && Math.abs(item.y - currentY) <= tolerance) {
        current.push(item)
      } else {
        flush()
        current = [item]
        currentY = item.y
      }
    }
    flush()
  }
  return lines
}
