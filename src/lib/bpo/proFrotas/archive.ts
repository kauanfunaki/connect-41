// Porte do Conciliador BPO (concilia-bpo, commit 41c51b6, 17/12/2026, FUN-1437): os XMLs de um ZIP, inclusive de ZIP dentro de ZIP.
// Mudou só o que está dito aqui; a regra é a de lá, e os testes vieram junto.

import { unzipSync } from 'fflate'

/** Arquivo XML solto ou tirado de um ZIP */
export interface XmlFile {
  name: string
  bytes: Uint8Array
}

function baseName(path: string): string {
  return path.split(/[\\/]/).pop() ?? path
}

/**
 * XMLs de um arquivo enviado: o próprio .xml ou todos os .xml de um .zip,
 * inclusive de ZIPs dentro do ZIP (o app antigo também descompactava em cascata).
 */
export function extractXmlFiles(bytes: Uint8Array, fileName: string): XmlFile[] {
  const lower = fileName.toLowerCase()
  if (lower.endsWith('.xml')) return [{ name: baseName(fileName), bytes }]
  if (/\.(rar|7z|tar|gz)$/.test(lower)) {
    throw new Error('Formato não suportado no navegador. Envie o ZIP que o portal da Receita gera ou os XMLs soltos.')
  }
  if (!lower.endsWith('.zip')) throw new Error('Formato inválido. Envie .zip ou .xml.')

  let entries: Record<string, Uint8Array>
  try {
    entries = unzipSync(bytes, { filter: (f) => /\.(xml|zip)$/i.test(f.name) })
  } catch {
    throw new Error('Não foi possível abrir o ZIP. Verifique se o arquivo está corrompido.')
  }

  const files: XmlFile[] = []
  for (const [path, content] of Object.entries(entries)) {
    if (path.toLowerCase().endsWith('.zip')) files.push(...extractXmlFiles(content, baseName(path)))
    else files.push({ name: baseName(path), bytes: content })
  }
  return files
}
