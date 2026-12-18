// Extrato tirado dos Arquivos (18/12/2026, FUN-1462): o "Importar dos Arquivos" e o extrato que o
// cliente mandou pelo portal, que aparece nas Importações como "para importar". Regra pura (sem
// banco): a tela e o servidor (`servidor/extratoDosArquivos.ts`) leem daqui.
//
// O critério do extrato do cliente: o portal guarda o envio do cliente como arquivo comum dos Arquivos
// (`DriveFile` com `uploadedByPortalUserId`, na pasta "Enviados pelo cliente" ou onde a regra da pasta
// o levou) e não tem tipo nem categoria "extrato". Então:
// - OFX é sempre extrato (nenhum outro documento sai do banco nesse formato);
// - PDF e planilha (.xlsx, .xlsm, .xls, .csv) só quando o nome do arquivo ou o de uma das pastas do
//   caminho tem "extrato" (sem acento nem caixa: "EXTRATO março.pdf", "Extratos/2026/itau.pdf").
//   Nota, guia e contrato também chegam em PDF; sem a palavra, ficam de fora — a pessoa ainda acha o
//   arquivo pelo "Importar dos Arquivos".
// - Só o que chegou nos últimos `DIAS_DO_PORTAL` dias e ainda não foi importado.

/** As extensões que o envio do extrato lê: OFX, PDF e as planilhas de `extrato/planilha.ts`. */
export const EXTENSOES_DO_EXTRATO = ["ofx", "pdf", "xlsx", "xlsm", "xls", "csv"] as const;

/** Até quantos dias atrás o envio do cliente aparece como "para importar". */
export const DIAS_DO_PORTAL = 90;

/** A lista "para importar" é curta: o resto se acha pelo "Importar dos Arquivos". */
export const MAX_PARA_IMPORTAR = 10;

/** Quantos arquivos a janela do "Importar dos Arquivos" mostra de uma vez (a busca acha o resto). */
export const MAX_NA_ESCOLHA = 200;

/** Quantos arquivos se importam de uma vez. Cada um passa pela mesma importação do envio manual. */
export const MAX_POR_VEZ = 20;

/** A extensão, sem o ponto e em minúsculas ("" quando não há). */
export function extensaoDoNome(nome: string): string {
  const i = nome.lastIndexOf(".");
  return i < 0 || i === nome.length - 1 ? "" : nome.slice(i + 1).toLowerCase();
}

/** O arquivo tem a extensão de um extrato que o Contábil Core lê. */
export function ehArquivoDeExtrato(nome: string): boolean {
  return (EXTENSOES_DO_EXTRATO as readonly string[]).includes(extensaoDoNome(nome));
}

/** Minúsculas e sem acento, para achar a palavra. */
export function semAcento(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

/**
 * O arquivo que o cliente mandou é um extrato? `pastas` são os nomes das pastas do caminho, da raiz
 * até a do arquivo. Critério no começo do arquivo.
 */
export function pareceExtratoDoCliente(nome: string, pastas: readonly string[] = []): boolean {
  const ext = extensaoDoNome(nome);
  if (ext === "ofx") return true;
  if (!ehArquivoDeExtrato(nome)) return false;
  return [nome, ...pastas].some((t) => semAcento(t).includes("extrato"));
}

/** Enviado dentro da janela do portal (`DIAS_DO_PORTAL` dias até `agora`). */
export function dentroDaJanelaDoPortal(enviadoEm: Date, agora: Date = new Date()): boolean {
  return agora.getTime() - enviadoEm.getTime() <= DIAS_DO_PORTAL * 86_400_000;
}

/** O começo da janela do portal, para a consulta. */
export function inicioDaJanelaDoPortal(agora: Date = new Date()): Date {
  return new Date(agora.getTime() - DIAS_DO_PORTAL * 86_400_000);
}

/** O que a lista mostra de cada arquivo (escolha e "para importar"). */
export type ExtratoNosArquivos = {
  id: string;
  nome: string;
  /** O caminho da pasta: "Contábil › Extratos 2026". */
  pasta: string;
  tamanho: number;
  /** ISO do envio. */
  enviadoEm: string;
  /** Mandado pelo cliente no portal. */
  peloCliente: boolean;
  /** Já tem importação viva no Contábil Core (a deste arquivo). */
  jaImportado: boolean;
};

/** Separa os que ainda faltam importar: a lista do portal só mostra estes. */
export function faltamImportar<T extends { id: string }>(itens: readonly T[], importados: ReadonlySet<string>): T[] {
  return itens.filter((i) => !importados.has(i.id));
}

/** "3 arquivos importados, 1 já estava, 1 recusado." — o resumo depois de importar vários. */
export function resumoDaImportacao(r: { importados: number; jaEstavam: number; recusados: number; aConfirmar: number }): string {
  const partes: string[] = [];
  if (r.importados) partes.push(r.importados === 1 ? "1 arquivo importado" : `${r.importados} arquivos importados`);
  if (r.jaEstavam) partes.push(r.jaEstavam === 1 ? "1 já estava importado" : `${r.jaEstavam} já estavam importados`);
  if (r.aConfirmar) partes.push(r.aConfirmar === 1 ? "1 espera a confirmação da conta" : `${r.aConfirmar} esperam a confirmação da conta`);
  if (r.recusados) partes.push(r.recusados === 1 ? "1 recusado" : `${r.recusados} recusados`);
  return partes.length ? `${partes.join(", ")}.` : "Nada foi importado.";
}
