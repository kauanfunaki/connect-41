// O PDF e o XML de uma nota das Notas emitidas (09/12/2026, MEL-1293). As
// regras de onde vem cada arquivo estão em `arquivosDaNota.ts`; aqui, a busca.

import { unzipSync } from "fflate";
import { getPrisma } from "@/lib/prisma";
import { credenciaisDoSped } from "@/lib/sped/credenciais";
import { ErroDoSped, obterPdf, obterXmls, type DocumentoParaXml } from "@/lib/sped/client";
import { raizesDoAlcance } from "@/lib/sped/raizes";
import { ErroDoOmie } from "@/lib/integracoes/omie/cliente";
import { chamarOmieNaFila } from "@/lib/integracoes/omie/fila";
import { contaDaEmpresa } from "@/lib/integracoes/omie/emissaoServidor";
import {
  TIPO_DO_CONTEUDO,
  conteudoDoCampo,
  fonteDoArquivo,
  lerObterNfe,
  linkDoOmie,
  nomeDoArquivo,
  type FonteDoArquivo,
  type FormatoDoArquivo,
  type NotaParaArquivo,
} from "./arquivosDaNota";

/** A nota como a rota a lê: a regra, a empresa (para o foco e a conta do Omie) e quem emitiu. */
export type NotaEmitidaParaArquivo = NotaParaArquivo & {
  id: string;
  companyId: string;
  /** A empresa é a emitente (o CNPJ dela é o do emitente): é o que a tela lista. */
  daEmpresa: boolean;
  empresaCnpj: string | null;
  matrizId: string | null;
};

/**
 * A nota pelo id, só deste escritório e só de NF-e, NFC-e e NFS-e que não
 * saiu da origem. Id de outro escritório, ou inexistente, é nulo (404).
 */
export async function notaEmitidaParaArquivo(tenantId: string, id: string): Promise<NotaEmitidaParaArquivo | null> {
  const d = await getPrisma().fiscalDocument.findFirst({
    where: { id, tenantId, removedAtOrigin: false, type: { in: ["NFE", "NFCE", "NFSE"] } },
    select: {
      id: true,
      companyId: true,
      type: true,
      number: true,
      series: true,
      accessKey: true,
      issuerDocument: true,
      renderizavel: true,
      spedTipo: true,
      spedIdentificador: true,
      omieIdNF: true,
      company: { select: { cnpj: true, parentCompanyId: true } },
      omieEmissao: { select: { nfseUrl: true } },
    },
  });
  if (!d) return null;
  const cnpj = (d.company.cnpj ?? "").replace(/\D/g, "") || null;
  return {
    id: d.id,
    companyId: d.companyId,
    tipo: d.type,
    numero: d.number,
    serie: d.series,
    chave: d.accessKey,
    renderizavel: d.renderizavel,
    spedTipo: d.spedTipo,
    spedIdentificador: d.spedIdentificador,
    omieIdNF: d.omieIdNF,
    nfseUrl: d.omieEmissao?.nfseUrl ?? null,
    daEmpresa: !!cnpj && d.issuerDocument === cnpj,
    empresaCnpj: cnpj,
    matrizId: d.company.parentCompanyId,
  };
}

export type ArquivoDaNota =
  | { ok: true; fonte: FonteDoArquivo; nome: string; bytes: Uint8Array; tipo: string }
  | { ok: true; fonte: FonteDoArquivo; nome: string; link: string }
  | { ok: false; status: number; erro: string };

const falha = (status: number, erro: string): ArquivoDaNota => ({ ok: false, status, erro });

/** Teto da espera pelo link do Omie, e do tamanho do arquivo trazido. */
const ESPERA_DO_LINK_MS = 30_000;
const TETO_DO_ARQUIVO = 20 * 1024 * 1024;

type Dependencias = { fetch?: typeof fetch };

/** Busca o arquivo da nota na fonte que a regra escolheu. */
export async function arquivoDaNotaEmitida(tenantId: string, nota: NotaEmitidaParaArquivo, formato: FormatoDoArquivo, deps: Dependencias = {}): Promise<ArquivoDaNota> {
  const fonte = fonteDoArquivo(nota, formato);
  const nome = nomeDoArquivo(nota, formato);
  if (!fonte) return falha(409, formato === "pdf" ? "Esta nota não tem PDF para baixar." : "Esta nota não tem XML para baixar.");
  if (fonte === "sped") return doMotor(tenantId, nota, formato, nome);
  if (fonte === "link_nfse") return doLink(nota.nfseUrl!, formato, nome, fonte, deps);
  return doOmie(tenantId, nota, formato, nome, deps);
}

async function doMotor(tenantId: string, nota: NotaEmitidaParaArquivo, formato: FormatoDoArquivo, nome: string): Promise<ArquivoDaNota> {
  const creds = await credenciaisDoSped(tenantId);
  if (!creds) return falha(503, "A integração do SPED não está ligada neste escritório: é lá que o arquivo desta nota está.");
  const raiz = (nota.empresaCnpj ?? "").slice(0, 8);
  if (raiz.length !== 8 || !(await raizesDoAlcance({ tipo: "TENANT", tenantId })).has(raiz)) {
    return falha(404, "A raiz de CNPJ desta empresa não está ligada ao SPED.");
  }
  const motor: DocumentoParaXml = { tipo: nota.spedTipo as DocumentoParaXml["tipo"], identificador: nota.spedIdentificador! };
  try {
    if (formato === "pdf") {
      const bytes = new Uint8Array(await obterPdf(creds, raiz, motor.tipo, motor.identificador));
      return { ok: true, fonte: "sped", nome, bytes, tipo: TIPO_DO_CONTEUDO.pdf };
    }
    const arquivos = Object.entries(unzipSync((await obterXmls(creds, raiz, [motor])).bytes)).filter(([n]) => !n.endsWith("/"));
    if (arquivos.length === 0) return falha(404, "O SPED não devolveu o XML desta nota.");
    return { ok: true, fonte: "sped", nome, bytes: arquivos[0]![1], tipo: TIPO_DO_CONTEUDO.xml };
  } catch (err) {
    if (err instanceof ErroDoSped) {
      if (err.semXml) return falha(409, "O SPED tem só o índice desta nota, sem o arquivo.");
      if (err.status === 404) return falha(404, "O SPED não achou esta nota.");
      return falha(502, "O motor do SPED não respondeu. Tente de novo em instantes.");
    }
    throw err;
  }
}

async function doOmie(tenantId: string, nota: NotaEmitidaParaArquivo, formato: FormatoDoArquivo, nome: string, deps: Dependencias): Promise<ArquivoDaNota> {
  // A nota da filial vem da conta da matriz: matriz e filiais dividem a base do Omie.
  let conta = await contaDaEmpresa(tenantId, nota.companyId);
  if (!conta.ok && nota.matrizId) conta = await contaDaEmpresa(tenantId, nota.matrizId);
  if (!conta.ok) return falha(503, `O arquivo desta nota está no Omie, mas: ${conta.erro}`);
  let corpo: unknown;
  try {
    corpo = await chamarOmieNaFila(conta.conta.cred, "produtos/dfedocs", "ObterNfe", { nIdNfe: Number(nota.omieIdNF) }, { fetch: deps.fetch });
  } catch (err) {
    if (err instanceof ErroDoOmie) return falha(502, `O Omie não devolveu o arquivo: ${err.message}`);
    throw err;
  }
  const lido = lerObterNfe(corpo);
  const conteudo = conteudoDoCampo(formato === "pdf" ? lido.pdf : lido.xml);
  if (!conteudo) return falha(404, formato === "pdf" ? "O Omie não devolveu o PDF desta nota." : "O Omie não devolveu o XML desta nota.");
  if (conteudo.tipo === "bytes") return { ok: true, fonte: "omie_nfe", nome, bytes: conteudo.bytes, tipo: TIPO_DO_CONTEUDO[formato] };
  return doLink(conteudo.url, formato, nome, "omie_nfe", deps);
}

/** O link do Omie: os bytes, quando o endereço é do Omie; senão, o redirecionamento. */
async function doLink(url: string, formato: FormatoDoArquivo, nome: string, fonte: FonteDoArquivo, deps: Dependencias): Promise<ArquivoDaNota> {
  const link = conteudoDoCampo(url);
  if (link?.tipo === "bytes") return { ok: true, fonte, nome, bytes: link.bytes, tipo: TIPO_DO_CONTEUDO[formato] };
  if (!link) return falha(404, "O link do arquivo desta nota não é válido.");
  if (!linkDoOmie(link.url)) return { ok: true, fonte, nome, link: link.url };
  try {
    const r = await (deps.fetch ?? fetch)(link.url, { redirect: "error", signal: AbortSignal.timeout(ESPERA_DO_LINK_MS), cache: "no-store" });
    if (!r.ok) return falha(502, `O Omie respondeu HTTP ${r.status} ao link do arquivo. O link é temporário: tente de novo.`);
    const bytes = new Uint8Array(await r.arrayBuffer());
    if (bytes.length === 0 || bytes.length > TETO_DO_ARQUIVO) return falha(502, "O arquivo que o Omie devolveu veio vazio ou grande demais.");
    return { ok: true, fonte, nome, bytes, tipo: TIPO_DO_CONTEUDO[formato] };
  } catch {
    // Sem resposta, o navegador tenta o link direto.
    return { ok: true, fonte, nome, link: link.url };
  }
}
