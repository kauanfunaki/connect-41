// A resposta de um arquivo do Drive, igual nas rotas da equipe e do portal.
//
// Baixar é sempre anexo. Abrir no navegador (`inline`) só vale para PDF e
// imagem — o resto (Word, planilha, XML, texto) baixa mesmo quando pedem para
// abrir, porque o navegador não mostra direito e um XML aberto inline é o
// primeiro passo para alguém tratar arquivo de cliente como página.
// `nosniff` em todos: o tipo é o conferido pelos bytes na entrada.
//
// Em fluxo (12/12/2026, MIG-1120): a rota passa o arquivo aberto
// (`abrirAnexo`), e os bytes vão para quem baixa aos pedaços, sem juntar o
// arquivo inteiro na memória do servidor. Quem já tem os bytes (o anexo do
// Tech interno) passa o Buffer, como antes.
//
// Sem `Accept-Ranges` (o navegador baixa inteiro, como sempre baixou): ver
// docs/ARQUIVOS-NO-R2.md, "Download em fluxo".

import type { AnexoAberto } from "@/lib/financeiro/pendencias/armazenamento";
import { temPrevia } from "./servidor";

export function respostaDoArquivoDoDrive(
  conteudo: Buffer | AnexoAberto,
  arquivo: { name: string; mimeType: string },
  pediuParaAbrir: boolean
): Response {
  const inline = pediuParaAbrir && temPrevia(arquivo.mimeType, arquivo.name);
  const headers: Record<string, string> = {
    "Content-Type": arquivo.mimeType,
    "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(arquivo.name)}`,
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "private, max-age=0, must-revalidate",
  };
  if (Buffer.isBuffer(conteudo)) return new Response(new Uint8Array(conteudo), { headers });
  // Com o tamanho, o navegador mostra o progresso e percebe o download cortado no meio.
  if (conteudo.tamanho !== null) headers["Content-Length"] = String(conteudo.tamanho);
  return new Response(conteudo.stream, { headers });
}
