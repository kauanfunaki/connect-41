// A fila do envio das guias por e-mail, para a tela (16/12/2026, FUN-1373):
// Guias do mês › Envio por e-mail. Só leitura; quem envia é ./porEmailServidor.ts.

import { getPrisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { nomeExibicao } from "@/lib/companyName";
import { centavosDeDecimal } from "@/lib/financeiro/contas";
import { totalDePaginas } from "@/lib/financeiro/paginaDeContas";
import { saoPauloParts } from "@/lib/agenda";
import { DIAS_NA_FILA, impedimentoDoEnvio, saidaAutomatica, type Destinatario, type SituacaoDoDestinatario, type SituacaoDoEnvio } from "./porEmail";
import { CAMPOS_DA_GUIA, contatosQueRecebem, guiasTrocadas, pdfDaGuia, SEM_ENVIO_PELO_PORTAL, ultimosEnvios, type LinhaDaGuia } from "./porEmailServidor";

export type ParteDaFila = "enviar" | "sem-destinatario" | "conferir" | "enviadas";
export const PARTES_DA_FILA: readonly ParteDaFila[] = ["enviar", "sem-destinatario", "conferir", "enviadas"];

export type EnvioNaTela = {
  id: string;
  situacao: SituacaoDoEnvio;
  automatico: boolean;
  motivo: string | null;
  quando: Date;
  por: string | null;
  destinatarios: { nome: string; email: string; situacao: SituacaoDoDestinatario; motivo: string | null; enviadoEm: Date | null }[];
};

export type GuiaNaFila = {
  id: string;
  companyId: string;
  empresa: string;
  descricao: string;
  competencia: string | null;
  vencimento: string | null;
  validoAte: string | null;
  valorCentavos: number | null;
  arquivoId: string | null;
  /** Para quem vai agora: os contatos de hoje, não os do último envio. */
  destinatarios: Destinatario[];
  /** Quando sai sozinha; nulo quando espera uma pessoa. */
  saiEm: Date | null;
  envio: EnvioNaTela | null;
};

export const FILA_POR_PAGINA = 50;

export type FilaDeEnvio = { linhas: GuiaNaFila[]; contagem: Record<ParteDaFila, number>; pagina: number; totalDePaginas: number };

/**
 * As três primeiras partes saem de uma leitura só: as guias em aberto dos
 * últimos 60 dias ainda sem e-mail, mais as que ficaram sem resposta. "Enviadas"
 * é paginada no banco.
 */
export async function filaDeEnvio(p: { tenantId: string; escopo?: Prisma.CompanyWhereInput; parte: ParteDaFila; pagina?: number; agora?: Date }): Promise<FilaDeEnvio> {
  const prisma = getPrisma();
  const agora = p.agora ?? new Date();
  const hoje = saoPauloParts(agora).dateKey;
  const company = p.escopo ?? {};
  const desde = new Date(agora.getTime() - DIAS_NA_FILA * 86_400_000);
  const [abertas, totalEnviadas] = await Promise.all([
    prisma.guia.findMany({
      where: {
        tenantId: p.tenantId,
        company,
        pagaEm: null,
        createdAt: { gte: desde },
        AND: [{ OR: [{ enviadaPorEmailEm: null, ...SEM_ENVIO_PELO_PORTAL }, { enviosPorEmail: { some: { situacao: "CONFERIR" } } }] }],
      },
      select: CAMPOS_DA_GUIA,
      orderBy: [{ vencimento: "asc" }, { createdAt: "asc" }, { id: "asc" }],
    }),
    prisma.guia.count({ where: { tenantId: p.tenantId, company, enviadaPorEmailEm: { not: null } } }),
  ]);
  const [trocadas, ultimos, contatos] = await Promise.all([
    guiasTrocadas(p.tenantId, abertas),
    ultimosEnvios(abertas.map((g) => g.id)),
    contatosQueRecebem(p.tenantId, [...new Set(abertas.map((g) => g.companyId))]),
  ]);

  const porParte: Record<Exclude<ParteDaFila, "enviadas">, LinhaDaGuia[]> = { enviar: [], "sem-destinatario": [], conferir: [] };
  for (const g of abertas) {
    const situacao = ultimos.get(g.id)?.situacao;
    // O que não deu certo aparece mesmo que a guia já não possa ir: alguém precisa saber.
    if (situacao === "CONFERIR" || (situacao === "FALHOU" && !g.enviadaPorEmailEm)) {
      porParte.conferir.push(g);
      continue;
    }
    if (g.enviadaPorEmailEm) continue;
    if (impedimentoDoEnvio({ ...g, temPdf: !!pdfDaGuia(p.tenantId, g), trocada: trocadas.has(g.id) }, hoje)) continue;
    porParte[(contatos.get(g.companyId) ?? []).length > 0 ? "enviar" : "sem-destinatario"].push(g);
  }
  const contagem: Record<ParteDaFila, number> = {
    enviar: porParte.enviar.length,
    "sem-destinatario": porParte["sem-destinatario"].length,
    conferir: porParte.conferir.length,
    enviadas: totalEnviadas,
  };

  const ultima = totalDePaginas(contagem[p.parte], FILA_POR_PAGINA);
  const pagina = Math.min(Math.max(1, p.pagina ?? 1), ultima);
  const pular = (pagina - 1) * FILA_POR_PAGINA;
  let daPagina: LinhaDaGuia[];
  let contatosDaPagina = contatos;
  if (p.parte === "enviadas") {
    daPagina = await prisma.guia.findMany({
      where: { tenantId: p.tenantId, company, enviadaPorEmailEm: { not: null } },
      select: CAMPOS_DA_GUIA,
      orderBy: [{ enviadaPorEmailEm: "desc" }, { id: "asc" }],
      skip: pular,
      take: FILA_POR_PAGINA,
    });
    contatosDaPagina = await contatosQueRecebem(p.tenantId, [...new Set(daPagina.map((g) => g.companyId))]);
  } else {
    daPagina = porParte[p.parte].slice(pular, pular + FILA_POR_PAGINA);
  }

  const envios = await enviosComDetalhe(p.tenantId, daPagina.map((g) => g.id));
  return {
    contagem,
    pagina,
    totalDePaginas: ultima,
    linhas: daPagina.map((g) => {
      const envio = envios.get(g.id) ?? null;
      return {
        id: g.id,
        companyId: g.companyId,
        empresa: nomeExibicao(g.company),
        descricao: g.descricao,
        competencia: g.competencia,
        vencimento: g.vencimento,
        validoAte: g.validoAte,
        valorCentavos: g.valor === null ? null : centavosDeDecimal(g.valor),
        arquivoId: pdfDaGuia(p.tenantId, g) ? g.driveFileId : null,
        destinatarios: contatosDaPagina.get(g.companyId) ?? [],
        saiEm: p.parte === "enviar" && !envio ? saidaAutomatica(g.createdAt, g.company.guiasPorEmailDesde, agora) : null,
        envio,
      };
    }),
  };
}

async function enviosComDetalhe(tenantId: string, guiaIds: readonly string[]): Promise<Map<string, EnvioNaTela>> {
  const ultimos = await ultimosEnvios(guiaIds);
  if (ultimos.size === 0) return new Map();
  const prisma = getPrisma();
  const envios = await prisma.guiaEnvio.findMany({
    where: { tenantId, id: { in: [...ultimos.values()].map((e) => e.id) } },
    include: { destinatarios: { orderBy: { nome: "asc" } } },
  });
  // O nome de quem mandou fica mesmo depois de a pessoa sair: por isso sem filtro de ativo, e por id.
  const ids = [...new Set(envios.map((e) => e.feitoPorId).filter((v): v is string => !!v))];
  const pessoas = ids.length > 0 ? await prisma.user.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, name: true } }) : [];
  const nomeDe = new Map(pessoas.map((u) => [u.id, u.name]));
  return new Map(
    envios.map((e) => [
      e.guiaId,
      {
        id: e.id,
        situacao: e.situacao as SituacaoDoEnvio,
        automatico: e.automatico,
        motivo: e.motivo,
        quando: e.concluidoEm ?? e.iniciadoEm,
        por: e.feitoPorId ? (nomeDe.get(e.feitoPorId) ?? null) : null,
        destinatarios: e.destinatarios.map((d) => ({ nome: d.nome, email: d.email, situacao: d.situacao as SituacaoDoDestinatario, motivo: d.motivo, enviadoEm: d.enviadoEm })),
      },
    ])
  );
}
