// O download e a leitura dos arquivos da Receita do PR (16/12/2026, MEL-1371).
//
// Os endereços são fixos, e o redirecionamento é recusado: não há como o
// conteúdo mandar o servidor buscar outra coisa. O ZIP (7,2 MB e 1,9 MB) fica na
// memória; o texto de dentro (27 MB e 7 MB) passa em fluxo, linha a linha, e só
// as linhas das empresas da carteira são guardadas.

import { createInflateRaw, crc32 } from "node:zlib";
import { ARQUIVOS, lerLinha, type Achados, type Arquivo, type Contagem, type LinhaDoArquivo } from "./regras";

const ENDERECOS: Record<Arquivo, string> = {
  ativos: "http://processos.fazenda.pr.gov.br/arquivos/ativos",
  cancelados: "http://processos.fazenda.pr.gov.br/arquivos/cancelados",
};

/** O ZIP baixado e o texto de dentro: umas quatro vezes o tamanho de hoje. */
export const MAXIMO_BAIXADO = 30 * 1024 * 1024;
export const MAXIMO_DESCOMPACTADO = 120 * 1024 * 1024;
const TAMANHO_MAXIMO_DA_LINHA = 200;
const PRAZO_DO_DOWNLOAD_MS = 90_000;

/** O arquivo não presta ou não veio; a mensagem vai para a tela da coordenação. */
export class ErroDoArquivo extends Error {
  constructor(message: string, public tipo: "rede" | "conteudo") {
    super(message);
  }
}

const recusar = (motivo: string): never => {
  throw new ErroDoArquivo(motivo, "conteudo");
};

export async function baixarArquivo(arquivo: Arquivo, buscar: typeof fetch = fetch): Promise<Buffer> {
  let resposta: Response;
  try {
    resposta = await buscar(ENDERECOS[arquivo], {
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(PRAZO_DO_DOWNLOAD_MS),
      headers: { "User-Agent": "cadastro-icms/1.0", Accept: "application/zip" },
    });
  } catch {
    throw new ErroDoArquivo(`A Receita do PR não respondeu ao pedido do arquivo de ${arquivo}.`, "rede");
  }
  if (resposta.status !== 200 || !resposta.body) {
    throw new ErroDoArquivo(`A Receita do PR respondeu com erro (${resposta.status}) ao pedido do arquivo de ${arquivo}.`, "rede");
  }
  if (Number(resposta.headers.get("content-length") ?? 0) > MAXIMO_BAIXADO) recusar(`O arquivo de ${arquivo} veio grande demais.`);

  const partes: Uint8Array[] = [];
  let total = 0;
  const leitor = resposta.body.getReader();
  try {
    for (;;) {
      const { done, value } = await leitor.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAXIMO_BAIXADO) recusar(`O arquivo de ${arquivo} veio grande demais.`);
      partes.push(value);
    }
  } catch (err) {
    await leitor.cancel().catch(() => undefined);
    if (err instanceof ErroDoArquivo) throw err;
    throw new ErroDoArquivo(`O download do arquivo de ${arquivo} parou no meio.`, "rede");
  }
  return Buffer.concat(partes, total);
}

type Entrada = { dados: Buffer; crc: number; tamanho: number; data: Date };

/**
 * O único arquivo de dentro do ZIP. Lido pelo índice do fim, que traz o tamanho,
 * a soma de verificação e a data. ZIP de mais de um arquivo, cifrado ou de outro
 * método não é o da Receita.
 */
export function entradaDoZip(zip: Buffer, arquivo: Arquivo): Entrada {
  const invalido = `O arquivo de ${arquivo} não é o ZIP esperado.`;
  const fim = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (zip.length < 22 || zip.readUInt32LE(0) !== 0x04034b50 || fim < 0 || fim + 22 > zip.length) return recusar(invalido);
  const indice = zip.readUInt32LE(fim + 16);
  if (zip.readUInt16LE(fim + 10) !== 1 || indice + 46 > fim || zip.readUInt32LE(indice) !== 0x02014b50) return recusar(invalido);
  const marcas = zip.readUInt16LE(indice + 8);
  const metodo = zip.readUInt16LE(indice + 10);
  if (marcas & 1 || metodo !== 8) return recusar(invalido);
  const comprimido = zip.readUInt32LE(indice + 20);
  const tamanho = zip.readUInt32LE(indice + 24);
  const local = zip.readUInt32LE(indice + 42);
  if (tamanho > MAXIMO_DESCOMPACTADO) return recusar(`O arquivo de ${arquivo} veio grande demais.`);
  if (local + 30 > indice || zip.readUInt32LE(local) !== 0x04034b50) return recusar(invalido);
  const inicio = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
  if (inicio + comprimido > indice) return recusar(invalido);
  return {
    dados: zip.subarray(inicio, inicio + comprimido),
    crc: zip.readUInt32LE(indice + 16),
    tamanho,
    data: dataDoZip(zip.readUInt16LE(indice + 14), zip.readUInt16LE(indice + 12)) ?? recusar(`O arquivo de ${arquivo} veio sem data.`),
  };
}

/** A data do ZIP vem sem fuso: é a hora do servidor da Receita, a de Brasília. */
function dataDoZip(dia: number, hora: number): Date | null {
  const dois = (n: number) => String(n).padStart(2, "0");
  const texto = `${1980 + (dia >> 9)}-${dois((dia >> 5) & 15)}-${dois(dia & 31)}T${dois(hora >> 11)}:${dois((hora >> 5) & 63)}:${dois((hora & 31) * 2)}-03:00`;
  const d = new Date(texto);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** O que interessa no arquivo: as inscrições e os CNPJs das empresas. */
export type Procurados = { ies: ReadonlySet<string>; cnpjs: ReadonlySet<string> };

export class Coletor implements Achados {
  readonly porIE = new Map<string, LinhaDoArquivo | "CONFLITO">();
  readonly porCnpj = new Map<string, LinhaDoArquivo[]>();

  constructor(private readonly procurados: Procurados) {}

  receber(l: LinhaDoArquivo) {
    if (this.procurados.ies.has(l.ie)) this.porIE.set(l.ie, this.porIE.has(l.ie) ? "CONFLITO" : l);
    if (this.procurados.cnpjs.has(l.cnpj)) {
      const lista = this.porCnpj.get(l.cnpj);
      if (lista) lista.push(l);
      else this.porCnpj.set(l.cnpj, [l]);
    }
  }
}

/** Passa o texto de um ZIP pelo coletor e devolve quantas linhas ele tinha. */
export async function lerArquivo(zip: Buffer, arquivo: Arquivo, coletor: Coletor): Promise<Contagem> {
  const entrada = entradaDoZip(zip, arquivo);
  let linhas = 0;
  let estranhas = 0;
  let total = 0;
  let crc = 0;
  let resto = "";
  const receber = (texto: string) => {
    const limpa = texto.endsWith("\r") ? texto.slice(0, -1) : texto;
    if (!limpa) return;
    const l = lerLinha(limpa, arquivo);
    if (!l) {
      estranhas++;
      return;
    }
    linhas++;
    coletor.receber(l);
  };

  const inflar = createInflateRaw();
  inflar.end(entrada.dados);
  try {
    for await (const parte of inflar as AsyncIterable<Buffer>) {
      total += parte.length;
      if (total > MAXIMO_DESCOMPACTADO || total > entrada.tamanho) recusar(`O arquivo de ${arquivo} veio grande demais.`);
      crc = crc32(parte, crc);
      const pedacos = (resto + parte.toString("latin1")).split("\n");
      resto = pedacos.pop()!;
      if (resto.length > TAMANHO_MAXIMO_DA_LINHA) recusar(`O arquivo de ${arquivo} não tem o formato esperado.`);
      for (const p of pedacos) receber(p);
    }
  } catch (err) {
    if (err instanceof ErroDoArquivo) throw err;
    recusar(`O arquivo de ${arquivo} veio corrompido.`);
  }
  receber(resto);
  if (total !== entrada.tamanho || crc !== entrada.crc) recusar(`O arquivo de ${arquivo} veio corrompido.`);
  return { linhas, estranhas, arquivoDe: entrada.data };
}

export type Pacotes = Record<Arquivo, Buffer>;

export async function baixarOsDois(buscar: typeof fetch = fetch): Promise<Pacotes> {
  const ativos = await baixarArquivo("ativos", buscar);
  const cancelados = await baixarArquivo("cancelados", buscar);
  return { ativos, cancelados };
}

export async function lerOsDois(pacotes: Pacotes, procurados: Procurados): Promise<{ achados: Coletor; contagem: Record<Arquivo, Contagem> }> {
  const achados = new Coletor(procurados);
  const contagem = {} as Record<Arquivo, Contagem>;
  for (const a of ARQUIVOS) contagem[a] = await lerArquivo(pacotes[a], a, achados);
  return { achados, contagem };
}
