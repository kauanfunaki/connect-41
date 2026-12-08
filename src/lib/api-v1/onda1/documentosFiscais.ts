import { unzipSync } from "fflate";
import type { z } from "zod";
import { getPrisma } from "@/lib/prisma";
import type { AtorDaChave } from "@/lib/chaves-api/servidor";
import type { Prisma } from "@/generated/prisma/client";
import { credenciaisDoSped } from "@/lib/sped/credenciais";
import { ErroDoSped, obterXmls } from "@/lib/sped/client";
import { raizesDoAlcance } from "@/lib/sped/raizes";
import { identificadorDoMotor } from "@/lib/fiscal/sped/local/acervo";
import { ErroApi } from "../erros";
import { naoEncontrado, type SaidaDaRota } from "../comChave";
import { TIPOS_DE_DOCUMENTO as TIPOS, consultaDeDocumentosFiscais, saidaDoDocumentoFiscal, type TipoDeDocumentoNaApi } from "./contrato";
import { ORDEM_DA_PAGINA, lerConsulta, lerPaginacao, montarPagina, ondeDaPagina } from "../paginacao";

// `GET /api/v1/documentos-fiscais`, `/{id}` e `/{id}/xml` (07/12/2026,
// FUN-1161, leitura da onda 1): o acervo de Documentos fiscais do escritório da
// chave. A nota que saiu da origem (a lápide do SPED) continua na lista, com
// `removed: true`, para a sincronização apagar do lado de lá. O XML não mora no
// Connect: vem do motor do SPED, como no "Baixar os XML" da tela.

const TIPO_NA_API = Object.fromEntries(Object.entries(TIPOS).map(([k, v]) => [v, k])) as Record<(typeof TIPOS)[TipoDeDocumentoNaApi], TipoDeDocumentoNaApi>;

const campos = {
  id: true, companyId: true, type: true, accessKey: true, number: true, series: true, issuerName: true, issuerDocument: true,
  recipientName: true, recipientDocument: true, amount: true, netAmount: true, retentionsTotal: true, issuedAt: true, competence: true,
  origin: true, situation: true, destination: true, cfops: true, finalidade: true, removedAtOrigin: true, renderizavel: true,
  spedTipo: true, spedIdentificador: true, createdAt: true, updatedAt: true,
  company: { select: { cnpj: true, cpf: true, kind: true } },
} as const satisfies Prisma.FiscalDocumentSelect;
type Linha = Prisma.FiscalDocumentGetPayload<{ select: typeof campos }>;

const soDigitos = (s: string | null) => (s ?? "").replace(/\D/g, "");
const temXml = (d: Pick<Linha, "origin" | "renderizavel" | "spedTipo" | "spedIdentificador">) => d.origin === "SPED" && d.renderizavel && identificadorDoMotor(d) !== null;

export function documentoNaApi(d: Linha): z.infer<typeof saidaDoDocumentoFiscal> {
  const daEmpresa = soDigitos(d.company.kind === "PESSOA_FISICA" ? d.company.cpf : d.company.cnpj);
  const direcao = !daEmpresa ? null : d.issuerDocument === daEmpresa ? "saida" : d.recipientDocument === daEmpresa ? "entrada" : null;
  return {
    id: d.id, companyId: d.companyId, type: TIPO_NA_API[d.type], accessKey: d.accessKey, number: d.number, series: d.series,
    issuer: { name: d.issuerName, document: d.issuerDocument }, recipient: { name: d.recipientName, document: d.recipientDocument },
    direction: direcao, amount: d.amount?.toFixed(2) ?? null, netAmount: d.netAmount?.toFixed(2) ?? null, retentionsTotal: d.retentionsTotal?.toFixed(2) ?? null,
    issuedAt: d.issuedAt.toISOString(), competence: d.competence, origin: d.origin, situation: d.situation, destination: d.destination,
    cfops: d.cfops ? d.cfops.split(",").filter(Boolean) : [], purpose: d.finalidade,
    removed: d.removedAtOrigin, hasXml: temXml(d), createdAt: d.createdAt.toISOString(), updatedAt: d.updatedAt.toISOString(),
  };
}

export async function listarDocumentosFiscais(ator: AtorDaChave, params: Record<string, string>): Promise<SaidaDaRota> {
  const c = lerConsulta(consultaDeDocumentosFiscais, params);
  const pagina = lerPaginacao(c);
  const db = getPrisma();
  let sentido: Prisma.FiscalDocumentWhereInput | null = null;
  if (c.sentido) {
    if (!c.empresa) throw new ErroApi("validation_error", "O sentido só vale com a empresa: informe `empresa`.", [{ path: ["sentido"], message: "Informe a empresa." }]);
    const empresa = await db.company.findFirst({ where: { id: c.empresa, tenantId: ator.tenantId }, select: { cnpj: true, cpf: true, kind: true } });
    const doc = soDigitos(empresa ? (empresa.kind === "PESSOA_FISICA" ? empresa.cpf : empresa.cnpj) : null);
    // Empresa de outro escritório ou sem documento: nenhuma nota tem esse sentido.
    sentido = !doc ? { id: "" } : c.sentido === "saida" ? { issuerDocument: doc } : { recipientDocument: doc };
  }
  const onde: Prisma.FiscalDocumentWhereInput = {
    AND: [
      { tenantId: ator.tenantId },
      ...(c.empresa ? [{ companyId: c.empresa }] : []),
      ...(c.competencia ? [{ competence: c.competencia }] : []),
      ...(c.tipo ? [{ type: TIPOS[c.tipo] }] : []),
      ...(sentido ? [sentido] : []),
      ...(ondeDaPagina(pagina) as Prisma.FiscalDocumentWhereInput[]),
    ],
  };
  const linhas = await db.fiscalDocument.findMany({ where: onde, select: campos, orderBy: [...ORDEM_DA_PAGINA], take: pagina.limite + 1 });
  const corpo = montarPagina(linhas, pagina.limite, documentoNaApi);
  return { corpo, registros: corpo.data.length };
}

async function documentoDoEscritorio(ator: AtorDaChave, id: string) {
  const d = await getPrisma().fiscalDocument.findFirst({ where: { id, tenantId: ator.tenantId }, select: campos });
  if (!d) naoEncontrado("Documento fiscal não encontrado.");
  return d;
}

export async function verDocumentoFiscal(ator: AtorDaChave, id: string): Promise<SaidaDaRota> {
  return { corpo: documentoNaApi(await documentoDoEscritorio(ator, id)), registros: 1 };
}

/**
 * O XML de uma nota, pelo motor do SPED. Só a nota que veio do motor com o XML
 * guardado; a raiz do CNPJ da empresa precisa estar entre as que o escritório
 * sincroniza, como no ZIP da tela — o motor não conhece escritório.
 */
export async function xmlDoDocumentoFiscal(ator: AtorDaChave, id: string): Promise<SaidaDaRota> {
  const d = await documentoDoEscritorio(ator, id);
  const motor = identificadorDoMotor(d);
  if (d.origin !== "SPED" || !d.renderizavel || !motor) {
    throw new ErroApi("not_found", d.origin === "UPLOAD" ? "Esta nota entrou por XML na tela: o Connect lê o XML e não guarda o arquivo." : d.origin === "OMIE" ? "Esta nota veio do Omie, sem XML." : "O SPED só tem o índice desta nota, sem o XML.");
  }
  const creds = await credenciaisDoSped(ator.tenantId);
  if (!creds) throw new ErroApi("unavailable", "A integração do SPED não está ligada neste escritório. O XML fica no motor do SPED.");
  const raiz = soDigitos(d.company.cnpj).slice(0, 8);
  if (raiz.length !== 8 || !(await raizesDoAlcance({ tipo: "TENANT", tenantId: ator.tenantId })).has(raiz)) {
    throw new ErroApi("not_found", "A raiz de CNPJ desta empresa não está ligada ao SPED.");
  }
  let zip: Uint8Array;
  try {
    zip = (await obterXmls(creds, raiz, [motor])).bytes;
  } catch (err) {
    if (err instanceof ErroDoSped) throw new ErroApi("unavailable", "O motor do SPED não respondeu. Tente de novo em instantes.");
    throw err;
  }
  const arquivos = Object.entries(unzipSync(zip)).filter(([nome]) => !nome.endsWith("/"));
  if (arquivos.length === 0) throw new ErroApi("not_found", "O SPED não devolveu o XML desta nota.");
  const nome = `${d.accessKey ?? `${TIPO_NA_API[d.type]}-${d.number}`}.xml`;
  return { arquivo: { bytes: arquivos[0][1], tipo: "application/xml; charset=utf-8", nome } };
}
