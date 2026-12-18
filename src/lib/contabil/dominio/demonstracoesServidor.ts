// O banco das demonstrações do balancete da Domínio (18/12/2026, FUN-1467): o balancete da competência
// e o anterior para a horizontal, a marca do escritório e o contador para o PDF, e o envio ao cliente.
// As contas e as somas são de `demonstracoes.ts`, puro; o desenho do PDF, de `pdfDasDemonstracoes.ts`.
//
// O envio ao cliente segue o caminho dos documentos que o escritório já manda pelo portal: o PDF fica
// na pasta Contábil da empresa nos Arquivos (como o DP faz com os holerites) e vira um ENVIO em
// rascunho (Solicitações › Envios) com o PDF anexo. A pessoa confere e publica lá: publicar é o que
// põe no portal, manda o e-mail e começa a prova de leitura (aberto, baixado, aceite) que o envio já
// registra. O Connect não publica sozinho — documento ao cliente sai com alguém olhando.

import { readFile } from "fs/promises";
import path from "path";
import { getPrisma } from "@/lib/prisma";
import type { AuthContext } from "@/lib/auth/context";
import { canWrite } from "@/lib/auth/context";
import { logAudit } from "@/lib/audit";
import { isModuleEnabled } from "@/lib/modules";
import { lerAparencia } from "@/lib/aparencia/leitura";
import { documentoDaEmpresa } from "@/lib/companyTaxId";
import { formatCnpj, formatCpf } from "@/lib/format";
import { guardarArquivo } from "@/lib/drive/servidor";
import { MODULO_ARQUIVOS } from "@/lib/drive/regras";
import { pastaDoModeloDaEmpresa } from "@/lib/serpro/situacaoFiscal";
import { saveClientDocumentBytes } from "@/lib/clientDocuments";
import { montarDemonstracoes, type Demonstracoes } from "./demonstracoes";
import { nomeDoPdf, pdfDasDemonstracoes, type CabecalhoDoPdf } from "./pdfDasDemonstracoes";
import { contasDoBalancete } from "./servidor";
import { competenciaBR } from "./regras";

export type DemonstracoesDaCompetencia = { demonstracoes: Demonstracoes; periodo: string | null; importacaoId: string };

/** O último balancete importado da empresa ANTES da competência (a base da análise horizontal). */
async function balanceteAnterior(tenantId: string, companyId: string, competencia: string) {
  const imp = await getPrisma().dominioImportacao.findFirst({
    where: { tenantId, companyId, tipo: "balancete", competencia: { lt: competencia } },
    orderBy: { competencia: "desc" },
    select: { id: true, competencia: true },
  });
  return imp ? { competencia: imp.competencia, contas: await contasDoBalancete(imp.id) } : null;
}

/** As demonstrações do balancete importado na competência; `null` sem balancete. */
export async function demonstracoesDaCompetencia(tenantId: string, companyId: string, competencia: string): Promise<DemonstracoesDaCompetencia | null> {
  const imp = await getPrisma().dominioImportacao.findFirst({
    where: { tenantId, companyId, competencia, tipo: "balancete" },
    select: { id: true, periodo: true },
  });
  if (!imp) return null;
  const [contas, anterior] = await Promise.all([contasDoBalancete(imp.id), balanceteAnterior(tenantId, companyId, competencia)]);
  return { demonstracoes: montarDemonstracoes(contas, anterior), periodo: imp.periodo, importacaoId: imp.id };
}

/** O logo do escritório em disco, se é da rota pública dos logos e é PNG ou JPG (o pdf-lib não lê WEBP). */
async function logoDoEscritorio(logoUrl: string | null): Promise<CabecalhoDoPdf["escritorio"]["logo"]> {
  const m = logoUrl && /^\/api\/workspace-logos\/([a-zA-Z0-9-]+\.(png|jpg))(\?.*)?$/.exec(logoUrl);
  if (!m) return null;
  try {
    const bytes = await readFile(path.join(process.cwd(), "public", "uploads", "workspaces", m[1]));
    return { bytes: new Uint8Array(bytes), tipo: m[2] as "png" | "jpg" };
  } catch {
    return null;
  }
}

/**
 * O cabeçalho do PDF: a marca do escritório, a empresa e o contador. O contador é o que assina pela
 * empresa no cadastro do SPED (nome e CRC); sem ele, o padrão do escritório; sem os dois, a linha da
 * assinatura sai em branco.
 */
async function cabecalhoDoPdf(tenantId: string, companyId: string, competencia: string, periodo: string | null): Promise<CabecalhoDoPdf | null> {
  const prisma = getPrisma();
  const [empresa, padrao, aparencia] = await Promise.all([
    prisma.company.findFirst({
      where: { id: companyId, tenantId },
      select: { name: true, displayName: true, kind: true, cnpj: true, cpf: true, contabilistaNome: true, contabilistaCrc: true },
    }),
    prisma.tenantSpedConfig.findUnique({ where: { tenantId }, select: { contabilistaNome: true, contabilistaCrc: true } }).catch(() => null),
    lerAparencia(tenantId),
  ]);
  if (!empresa) return null;
  const doc = documentoDaEmpresa(empresa);
  const contadorDaEmpresa = empresa.contabilistaNome?.trim() ? { nome: empresa.contabilistaNome.trim(), crc: empresa.contabilistaCrc?.trim() || null } : null;
  const contadorPadrao = padrao?.contabilistaNome?.trim() ? { nome: padrao.contabilistaNome.trim(), crc: padrao.contabilistaCrc?.trim() || null } : null;
  return {
    escritorio: { nome: aparencia.escritorio.nome, logo: await logoDoEscritorio(aparencia.escritorio.logoUrl), cor: aparencia.aparencia.corPrincipal },
    empresa: {
      nome: empresa.displayName || empresa.name,
      documento: doc ? `${doc.tipo} ${doc.tipo === "CNPJ" ? formatCnpj(doc.digitos) : formatCpf(doc.digitos)}` : null,
    },
    competencia,
    periodo,
    contador: contadorDaEmpresa ?? contadorPadrao ?? { nome: null, crc: null },
    geradoEm: new Date(),
  };
}

export type PdfGerado = { bytes: Uint8Array; nome: string; nomeDaEmpresa: string };

/** O PDF das demonstrações da competência, ou o motivo de não sair. */
export async function gerarPdfDasDemonstracoes(tenantId: string, companyId: string, competencia: string): Promise<{ ok: true; pdf: PdfGerado } | { ok: false; erro: string }> {
  const d = await demonstracoesDaCompetencia(tenantId, companyId, competencia);
  if (!d) return { ok: false, erro: `Sem balancete importado em ${competenciaBR(competencia)}.` };
  const cab = await cabecalhoDoPdf(tenantId, companyId, competencia, d.periodo);
  if (!cab) return { ok: false, erro: "Empresa não encontrada." };
  const bytes = await pdfDasDemonstracoes(d.demonstracoes, cab);
  return { ok: true, pdf: { bytes, nome: nomeDoPdf(cab.empresa.nome, competencia), nomeDaEmpresa: cab.empresa.nome } };
}

/** O texto do envio, em HTML que o sanitizador do envio aceita. */
function corpoDoEnvio(competencia: string): string {
  return `<p>Seguem as demonstrações contábeis de ${competenciaBR(competencia)}: Balanço patrimonial, DRE, DFC, DLPA e o balancete de verificação, no PDF anexo.</p><p>Qualquer dúvida, responda por aqui.</p>`;
}

/**
 * Gera o PDF, guarda na pasta Contábil da empresa nos Arquivos (se houver a pasta e os Arquivos
 * estiverem ligados) e cria o envio ao cliente em rascunho, com o PDF anexo. Volta o id do envio,
 * para a tela abrir o rascunho e a pessoa publicar.
 */
export async function prepararEnvioDasDemonstracoes(
  ctx: AuthContext,
  companyId: string,
  competencia: string,
): Promise<{ ok: true; envioId: string; guardadoNosArquivos: boolean } | { ok: false; erro: string }> {
  if (!ctx.tenantId || !ctx.userId) return { ok: false, erro: "Não autenticado." };
  if (!canWrite(ctx.role)) return { ok: false, erro: "Sem permissão para criar envios ao cliente." };
  if (!(await isModuleEnabled(ctx.tenantId, "portal_solicitacoes"))) return { ok: false, erro: "Os envios ao cliente (Solicitações) estão desligados neste escritório." };
  const gerado = await gerarPdfDasDemonstracoes(ctx.tenantId, companyId, competencia);
  if (!gerado.ok) return gerado;
  const { pdf } = gerado;

  let guardadoNosArquivos = false;
  if (await isModuleEnabled(ctx.tenantId, MODULO_ARQUIVOS)) {
    const pasta = await pastaDoModeloDaEmpresa(ctx.tenantId, companyId, "contabil");
    if (pasta) {
      const g = await guardarArquivo({ tenantId: ctx.tenantId, folderId: pasta, arquivo: { name: pdf.nome, bytes: pdf.bytes }, uploadedByUserId: ctx.userId });
      guardadoNosArquivos = g.ok;
    }
  }

  let anexo;
  try {
    anexo = await saveClientDocumentBytes(ctx.tenantId, { nome: pdf.nome, mime: "application/pdf", bytes: Buffer.from(pdf.bytes) });
  } catch (err) {
    return { ok: false, erro: err instanceof Error ? err.message : "Não deu para anexar o PDF ao envio." };
  }
  const titulo = `Demonstrações contábeis de ${competenciaBR(competencia)}`;
  const envio = await getPrisma().clientDocument.create({
    data: {
      tenantId: ctx.tenantId,
      companyId,
      title: titulo,
      bodyHtml: corpoDoEnvio(competencia),
      fileName: anexo.fileName,
      fileUrl: anexo.fileUrl,
      mimeType: anexo.mimeType,
      fileSize: anexo.fileSize,
      createdById: ctx.userId,
    },
    select: { id: true },
  });
  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "contabil.dominio.demonstracoes",
    entityType: "ClientDocument",
    entityId: envio.id,
    metadata: { nome: `${titulo} · ${pdf.nomeDaEmpresa}`, companyId, competencia, guardadoNosArquivos },
  });
  return { ok: true, envioId: envio.id, guardadoNosArquivos };
}
