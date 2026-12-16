// O lado do banco das guias estaduais e municipais (30/11/2026,
// funcionalidade-901): ler o PDF que veio do portal, registrar a guia (o PDF
// na pasta Guias da empresa e a linha em `Guia`, origem "PORTAL"), listar as
// da empresa e excluir a registrada por engano. As regras estão em ./doPortal.ts.

import "server-only";
import { getPrisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { isModuleEnabled } from "@/lib/modules";
import { nomeExibicao } from "@/lib/companyName";
import { guardarArquivo } from "@/lib/drive/servidor";
import { MODULO_ARQUIVOS } from "@/lib/drive/regras";
import { pastaDoModeloDaEmpresa } from "@/lib/serpro/situacaoFiscal";
import { paginasDoPdf } from "@/lib/contabil/textoDoPdf";
import { centavosDeDecimal } from "@/lib/financeiro/contas";
import { decimalDeCentavos } from "@/lib/financeiro/manual";
import { situacaoDaGuia, type SituacaoDaGuia } from "./situacao";
import { descricaoDaGuiaDoPortal, lerTextoDaGuia, nomeDoArquivoDaGuia, TIPOS_DO_PORTAL, type LeituraDoPdf, type PedidoDaGuiaDoPortal } from "./doPortal";

export const ORIGEM_DO_PORTAL = "PORTAL";
export const TAMANHO_MAXIMO_DO_PDF = 5 * 1024 * 1024;

/** O que o PDF traz; nulo quando não é um PDF legível. A guia escaneada (sem texto) volta tudo nulo. */
export async function lerPdfDaGuia(bytes: Uint8Array): Promise<LeituraDoPdf | null> {
  try {
    const paginas = await paginasDoPdf(bytes);
    return lerTextoDaGuia(paginas.join("\n"));
  } catch {
    return null;
  }
}

export type ResultadoDoRegistro = { ok: true; guiaId: string; descricao: string } | { ok: false; erro: string };

export async function registrarGuiaDoPortal(p: {
  tenantId: string;
  userId: string;
  companyId: string;
  pedido: PedidoDaGuiaDoPortal;
  pdf: File;
}): Promise<ResultadoDoRegistro> {
  const prisma = getPrisma();
  const empresa = await prisma.company.findFirst({
    where: { id: p.companyId, tenantId: p.tenantId },
    select: { id: true, name: true, displayName: true, stateCode: true },
  });
  if (!empresa) return { ok: false, erro: "Empresa não encontrada." };
  if (p.pdf.size === 0) return { ok: false, erro: "Anexe o PDF da guia." };
  if (p.pdf.size > TAMANHO_MAXIMO_DO_PDF) return { ok: false, erro: "O PDF passa de 5 MB." };

  // A mesma guia duas vezes (dois cliques, duas pessoas) não entra.
  if (p.pedido.linha) {
    const ja = await prisma.guia.findFirst({
      where: { tenantId: p.tenantId, companyId: empresa.id, linhaDigitavel: p.pedido.linha.digitos },
      select: { descricao: true },
    });
    if (ja) return { ok: false, erro: `Esta guia já está registrada: ${ja.descricao}.` };
  }

  if (!(await isModuleEnabled(p.tenantId, MODULO_ARQUIVOS))) return { ok: false, erro: "A guia vai para a pasta Guias da empresa, e os Arquivos estão desligados." };
  const pasta = await pastaDoModeloDaEmpresa(p.tenantId, empresa.id, "guias");
  if (!pasta) return { ok: false, erro: "A empresa não tem a pasta Guias nos Arquivos (ela vem do modelo de pastas do escritório)." };

  const uf = empresa.stateCode;
  const nome = nomeDoArquivoDaGuia(p.pedido, uf, nomeExibicao(empresa));
  const guardado = await guardarArquivo({
    tenantId: p.tenantId,
    folderId: pasta,
    arquivo: new File([await p.pdf.arrayBuffer()], nome, { type: "application/pdf" }),
    uploadedByUserId: p.userId,
  });
  if (!guardado.ok) return { ok: false, erro: `Não deu para guardar o PDF: ${guardado.erro}` };

  const descricao = descricaoDaGuiaDoPortal(p.pedido, uf);
  const guia = await prisma.guia.create({
    data: {
      tenantId: p.tenantId,
      companyId: empresa.id,
      tipo: p.pedido.tipo,
      descricao,
      competencia: p.pedido.competencia,
      vencimento: p.pedido.vencimento,
      valor: decimalDeCentavos(p.pedido.valorCentavos),
      linhaDigitavel: p.pedido.linha?.digitos ?? null,
      origem: ORIGEM_DO_PORTAL,
      driveFileId: guardado.arquivoId,
      emitidaPorId: p.userId,
    },
    select: { id: true },
  });
  return { ok: true, guiaId: guia.id, descricao };
}

export type GuiaDoPortalNaTela = {
  id: string;
  tipo: string;
  descricao: string;
  competencia: string | null;
  vencimento: string | null;
  valorCentavos: number | null;
  linhaDigitavel: string | null;
  situacao: SituacaoDaGuia;
  arquivoId: string | null;
  envioId: string | null;
  registradaPor: string | null;
  registradaEm: Date;
};

/** Quantas guias a tela da empresa mostra: as mais recentes por competência. */
export const LIMITE_DA_LISTA = 60;

/** As guias estaduais e municipais da empresa, da competência mais nova para a mais velha. */
export async function guiasDoPortalDaEmpresa(tenantId: string, companyId: string, hoje: string): Promise<{ guias: GuiaDoPortalNaTela[]; total: number }> {
  const prisma = getPrisma();
  const where = { tenantId, companyId, origem: ORIGEM_DO_PORTAL, tipo: { in: [...TIPOS_DO_PORTAL] } };
  const [linhas, total] = await Promise.all([
    prisma.guia.findMany({
      where,
      select: {
        id: true,
        tipo: true,
        descricao: true,
        competencia: true,
        vencimento: true,
        validoAte: true,
        valor: true,
        linhaDigitavel: true,
        pagaEm: true,
        enviadaPorEmailEm: true,
        driveFileId: true,
        clientDocumentId: true,
        emitidaPorId: true,
        createdAt: true,
        clientDocument: { select: { status: true, recipients: { where: { firstViewedAt: { not: null } }, select: { id: true }, take: 1 } } },
      },
      orderBy: [{ competencia: "desc" }, { vencimento: "desc" }, { createdAt: "desc" }],
      take: LIMITE_DA_LISTA,
    }),
    prisma.guia.count({ where }),
  ]);
  const ids = [...new Set(linhas.map((g) => g.emitidaPorId).filter((v): v is string => !!v))];
  const pessoas = ids.length ? await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }) : [];
  const nomeDe = new Map(pessoas.map((u) => [u.id, u.name]));
  return {
    total,
    guias: linhas.map((g) => ({
      id: g.id,
      tipo: g.tipo,
      descricao: g.descricao,
      competencia: g.competencia,
      vencimento: g.vencimento,
      valorCentavos: g.valor === null ? null : centavosDeDecimal(g.valor),
      linhaDigitavel: g.linhaDigitavel,
      situacao: situacaoDaGuia(
        {
          vencimento: g.vencimento,
          validoAte: g.validoAte,
          pagaEm: g.pagaEm,
          envio: g.clientDocument ? { publicado: g.clientDocument.status === "PUBLISHED", abertoPeloCliente: g.clientDocument.recipients.length > 0 } : null,
          porEmail: !!g.enviadaPorEmailEm,
        },
        hoje
      ),
      arquivoId: g.driveFileId,
      envioId: g.clientDocumentId,
      registradaPor: g.emitidaPorId ? (nomeDe.get(g.emitidaPorId) ?? null) : null,
      registradaEm: g.createdAt,
    })),
  };
}

/**
 * Exclui a guia registrada por engano. Só a do portal, e só enquanto não foi
 * ao cliente nem foi paga: depois disso ela é histórico. O PDF vai para a
 * lixeira dos Arquivos (dá para recuperar de lá).
 */
export async function excluirGuiaDoPortal(tenantId: string, userId: string, guiaId: string, escopoDaEmpresa: Prisma.CompanyWhereInput = {}): Promise<{ ok: true; companyId: string; descricao: string } | { ok: false; erro: string }> {
  const prisma = getPrisma();
  const guia = await prisma.guia.findFirst({
    where: { id: guiaId, tenantId, origem: ORIGEM_DO_PORTAL, company: escopoDaEmpresa },
    select: {
      id: true,
      companyId: true,
      descricao: true,
      driveFileId: true,
      clientDocumentId: true,
      pagaEm: true,
      enviadaPorEmailEm: true,
      // A tentativa em curso ou sem resposta pode ter chegado ao cliente.
      enviosPorEmail: { where: { situacao: { in: ["ENVIANDO", "CONFERIR"] } }, select: { id: true }, take: 1 },
    },
  });
  if (!guia) return { ok: false, erro: "Guia não encontrada." };
  if (guia.enviosPorEmail.length > 0) return { ok: false, erro: "Esta guia tem um envio por e-mail em aberto: confira em Guias do mês › Envio por e-mail." };
  if (guia.clientDocumentId || guia.enviadaPorEmailEm) return { ok: false, erro: "Esta guia já foi enviada ao cliente: ela fica no histórico." };
  if (guia.pagaEm) return { ok: false, erro: "Esta guia está marcada como paga: desmarque antes de excluir." };
  await prisma.$transaction([
    prisma.guia.delete({ where: { id: guia.id } }),
    ...(guia.driveFileId ? [prisma.driveFile.updateMany({ where: { id: guia.driveFileId, tenantId, deletedAt: null }, data: { deletedAt: new Date(), deletedById: userId } })] : []),
  ]);
  return { ok: true, companyId: guia.companyId, descricao: guia.descricao };
}
