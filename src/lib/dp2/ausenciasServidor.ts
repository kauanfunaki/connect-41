// Atestados e faltas do DP com o banco (08/12/2026, MIG-1173). As regras e o
// porquê estão em ./ausencias.ts.
//
// A falta injustificada vai para a folha como a hora extra aprovada (etapa 3
// do DP único, src/lib/dp/horasExtrasServidor.ts): 1 dia na rubrica de faltas
// da competência mensal do mês, com o id da falta em `Dp2Evento.origemId`, por
// dois caminhos — o lançamento da falta (se a competência já estiver aberta) e
// a abertura da competência (as que esperavam por ela). Nenhum dos dois lança
// duas vezes. Excluir a falta tira o lançamento, se a competência não estiver
// fechada.

import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";
import { getPrisma } from "@/lib/prisma";
import { garantirRubricas } from "@/lib/dp2/servidor";
import { PASTA_DOS_DOCUMENTOS } from "@/lib/documents";
import { descontaNaFolha, mesDaFalta, ORIGEM_DA_AUSENCIA, periodoDaAusenciaDoDp, TETO_DO_ARQUIVO_DO_ATESTADO_MB } from "./ausencias";

export type LancamentoDaFalta =
  | { lancada: true; competenciaId: string }
  | { lancada: false; motivo: "NAO_DESCONTA" | "SEM_CONTRATO" | "SEM_COMPETENCIA" | "COMPETENCIA_FECHADA" | "JA_LANCADA" | "SEM_RUBRICA" };

const ddmm = (d: Date) => `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}`;

/** Lança a falta injustificada na competência mensal do mês, se der. */
export async function lancarFaltaNaFolha(tenantId: string, ausenciaId: string, userId: string | null): Promise<LancamentoDaFalta> {
  const prisma = getPrisma();
  const f = await prisma.dp2Ausencia.findFirst({
    where: { id: ausenciaId, tenantId },
    select: { id: true, tipo: true, abonada: true, inicio: true, companyId: true, personId: true, person: { select: { dp2Vinculo: { select: { id: true } } } } },
  });
  if (!f || !descontaNaFolha(f)) return { lancada: false, motivo: "NAO_DESCONTA" };
  if (!f.person.dp2Vinculo) return { lancada: false, motivo: "SEM_CONTRATO" };
  const { ano, mes } = mesDaFalta(f.inicio);
  const comp = await prisma.dp2Competencia.findFirst({ where: { tenantId, companyId: f.companyId, ano, mes, tipo: "MENSAL" }, select: { id: true, situacao: true } });
  if (!comp) return { lancada: false, motivo: "SEM_COMPETENCIA" };
  if (comp.situacao === "FECHADA") return { lancada: false, motivo: "COMPETENCIA_FECHADA" };
  if (await prisma.dp2Evento.findFirst({ where: { tenantId, origem: ORIGEM_DA_AUSENCIA, origemId: f.id }, select: { id: true } })) {
    return { lancada: false, motivo: "JA_LANCADA" };
  }
  await garantirRubricas(tenantId);
  const rubrica = await prisma.dp2Rubrica.findFirst({ where: { tenantId, papel: "FALTA", ativa: true }, select: { id: true }, orderBy: { codigo: "asc" } });
  if (!rubrica) return { lancada: false, motivo: "SEM_RUBRICA" };
  await prisma.$transaction([
    prisma.dp2Evento.create({
      data: {
        tenantId,
        competenciaId: comp.id,
        personId: f.personId,
        rubricaId: rubrica.id,
        quantidade: 1,
        origem: ORIGEM_DA_AUSENCIA,
        origemId: f.id,
        observacao: `Falta injustificada de ${ddmm(f.inicio)} lançada em DP › Colaboradores`,
        criadoPorId: userId,
      },
    }),
    // A folha já calculada volta a aberta, como na hora extra e na rescisão.
    ...(comp.situacao === "CALCULADA" ? [prisma.dp2Competencia.update({ where: { id: comp.id }, data: { situacao: "ABERTA" } })] : []),
  ]);
  return { lancada: true, competenciaId: comp.id };
}

/** As faltas injustificadas do mês da competência que esperavam por ela (aberta agora). Devolve quantas entraram. */
export async function lancarFaltasDaCompetencia(tenantId: string, competenciaId: string, userId: string | null): Promise<number> {
  const prisma = getPrisma();
  const comp = await prisma.dp2Competencia.findFirst({ where: { id: competenciaId, tenantId, tipo: "MENSAL" }, select: { companyId: true, ano: true, mes: true } });
  if (!comp) return 0;
  let faltas: { id: string }[];
  try {
    faltas = await prisma.dp2Ausencia.findMany({
      where: { tenantId, companyId: comp.companyId, tipo: "FALTA", abonada: false, inicio: { gte: new Date(Date.UTC(comp.ano, comp.mes - 1, 1)), lt: new Date(Date.UTC(comp.ano, comp.mes, 1)) } },
      select: { id: true },
      take: 2000,
    });
  } catch (err) {
    // Sem a tabela (deploy antes da migration): a competência abre sem as faltas.
    console.error("[dp2] faltas da competência", err);
    return 0;
  }
  let n = 0;
  for (const f of faltas) if ((await lancarFaltaNaFolha(tenantId, f.id, userId)).lancada) n++;
  return n;
}

/**
 * Tira da folha o lançamento da falta (ao excluir a falta). A competência
 * fechada fica como está: devolve `true` quando o lançamento ficou lá.
 */
export async function tirarFaltaDaFolha(tenantId: string, ausenciaId: string): Promise<{ ficouNaFechada: boolean }> {
  const prisma = getPrisma();
  const eventos = await prisma.dp2Evento.findMany({
    where: { tenantId, origem: ORIGEM_DA_AUSENCIA, origemId: ausenciaId },
    select: { id: true, competenciaId: true, competencia: { select: { situacao: true } } },
  });
  let ficouNaFechada = false;
  for (const e of eventos) {
    if (e.competencia.situacao === "FECHADA") {
      ficouNaFechada = true;
      continue;
    }
    await prisma.$transaction([
      prisma.dp2Evento.delete({ where: { id: e.id } }),
      ...(e.competencia.situacao === "CALCULADA" ? [prisma.dp2Competencia.update({ where: { id: e.competenciaId }, data: { situacao: "ABERTA" } })] : []),
    ]);
  }
  return { ficouNaFechada };
}

const TIPOS_DO_ANEXO: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf" };

/**
 * Confere o arquivo do atestado antes de gravar qualquer coisa: o texto do
 * erro, ou null quando está bom (ou não veio).
 */
export function recusaDoAnexo(arquivo: File | null): string | null {
  if (!arquivo || arquivo.size === 0) return null;
  if (!TIPOS_DO_ANEXO[arquivo.type]) return "O atestado vai em PDF ou imagem (JPG, PNG ou WEBP).";
  if (arquivo.size > TETO_DO_ARQUIVO_DO_ATESTADO_MB * 1024 * 1024) return `O arquivo passa de ${TETO_DO_ARQUIVO_DO_ATESTADO_MB} MB.`;
  return null;
}

/**
 * Guarda o arquivo do atestado na ficha da pessoa (o mesmo `Document` de
 * /api/documents, categoria ATESTADO): o download passa pela permissão de
 * dados médicos (`grupoSensivelDoDocumento`). Devolve o id do documento.
 */
export async function guardarAnexoDoAtestado(tenantId: string, personId: string, userId: string, arquivo: File): Promise<string> {
  const ext = TIPOS_DO_ANEXO[arquivo.type];
  const id = randomUUID();
  const dir = path.join(PASTA_DOS_DOCUMENTOS, tenantId);
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, `${id}.${ext}`), Buffer.from(await arquivo.arrayBuffer()));
  await getPrisma().document.create({
    data: {
      id,
      tenantId,
      entityType: "PERSON",
      entityId: personId,
      category: "ATESTADO",
      fileName: arquivo.name.slice(0, 180) || `atestado.${ext}`,
      fileUrl: `${tenantId}/${id}.${ext}`,
      mimeType: arquivo.type,
      fileSize: arquivo.size,
      sensitive: true,
      uploadedById: userId,
    },
  });
  return id;
}

/**
 * Os atestados e as faltas — abonadas ou não — que tocam `[de, ate]`
 * ("AAAA-MM-DD"), das empresas pedidas ou do escritório inteiro: o
 * absenteísmo dos Indicadores de RH (08/12/2026, BUG-1273). Sem a tabela
 * (deploy antes da migration) ou com o banco fora, nenhum.
 */
export async function ausenciasDoDpNaJanela(tenantId: string, janela: { de: string; ate: string }, companyIds?: readonly string[]): Promise<{ personId: string; inicio: string; fim: string }[]> {
  try {
    const linhas = await getPrisma().dp2Ausencia.findMany({
      where: {
        tenantId,
        ...(companyIds ? { companyId: { in: [...companyIds] } } : {}),
        inicio: { lte: new Date(`${janela.ate}T00:00:00Z`) },
        fim: { gte: new Date(`${janela.de}T00:00:00Z`) },
      },
      select: { personId: true, inicio: true, fim: true },
      take: 20000,
    });
    return linhas.map((l) => {
      const inicio = l.inicio.toISOString().slice(0, 10);
      const fim = l.fim.toISOString().slice(0, 10);
      return { personId: l.personId, inicio, fim: fim >= inicio ? fim : inicio };
    });
  } catch (err) {
    console.error("[dp2] atestados e faltas da janela", err);
    return [];
  }
}

/**
 * Os atestados e as faltas abonadas das pessoas que tocam `[de, ate]`, como
 * períodos "AAAA-MM-DD" — o que a Academia e o Meu dia contam como ausência.
 * Sem a tabela (deploy antes da migration) ou com o banco fora, nenhum.
 */
export async function ausenciasDoDpDasPessoas(
  tenantId: string,
  personIds: readonly string[],
  janela?: { de: string; ate: string },
): Promise<{ personId: string; tipo: "ATESTADO" | "FALTA"; inicio: string; fim: string }[]> {
  if (personIds.length === 0) return [];
  try {
    const linhas = await getPrisma().dp2Ausencia.findMany({
      where: {
        tenantId,
        personId: { in: [...personIds] },
        OR: [{ tipo: "ATESTADO" }, { tipo: "FALTA", abonada: true }],
        ...(janela ? { inicio: { lte: new Date(`${janela.ate}T00:00:00Z`) }, fim: { gte: new Date(`${janela.de}T00:00:00Z`) } } : {}),
      },
      select: { personId: true, tipo: true, abonada: true, inicio: true, fim: true },
      // Os mais recentes primeiro: o teto nunca corta o lançamento da semana.
      orderBy: { inicio: "desc" },
      take: 1000,
    });
    return linhas.flatMap((l) => {
      const p = periodoDaAusenciaDoDp(l);
      return p ? [{ personId: l.personId, tipo: l.tipo === "ATESTADO" ? ("ATESTADO" as const) : ("FALTA" as const), ...p }] : [];
    });
  } catch (err) {
    console.error("[dp2] atestados e faltas das pessoas", err);
    return [];
  }
}
