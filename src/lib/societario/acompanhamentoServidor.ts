// A leitura do acompanhamento dos processos (06/12/2026, MEL-1147). A fila é a
// da tela de Processos (`listarFilaLeve`, a mesma situação e o mesmo prazo) e a
// etapa de agora é a do roteiro (`comEtapasAgora`); aqui só se juntam os
// concluídos do mês, para o número e o tempo médio.

import { getPrisma } from "@/lib/prisma";
import { saoPauloParts } from "@/lib/agenda";
import { nomeExibicao } from "@/lib/companyName";
import { comEtapasAgora, feriadosDoTenant, listarFilaLeve, type LinhaDaFila } from "./fila";
import { STATUS_ENCERRADOS, prazoDoProcesso } from "./processo";
import { numerosDoAcompanhamento, ordenarAcompanhamento, situacaoNoAcompanhamento, type NumerosDoAcompanhamento, type SituacaoNoAcompanhamento } from "./acompanhamento";

/** Linhas que ganham a etapa de agora (a parte cara da leitura); o resto aparece sem ela. */
const TETO_DE_LINHAS = 300;

export type FiltroDoAcompanhamento = { tipoId?: string; responsavelId?: string; empresaId?: string };

export type LinhaNoAcompanhamento = LinhaDaFila & { situacaoNoAcompanhamento: SituacaoNoAcompanhamento };

export type OpcoesDoAcompanhamento = {
  tipos: { id: string; nome: string }[];
  responsaveis: { id: string; nome: string }[];
  empresas: { id: string; nome: string }[];
};

/** O primeiro dia do mês de agora, em São Paulo, como instante (meia-noite de lá = 03h UTC). */
export function inicioDoMes(agora: Date): Date {
  const { dateKey } = saoPauloParts(agora);
  return new Date(`${dateKey.slice(0, 7)}-01T03:00:00.000Z`);
}

export async function acompanhamentoDosProcessos(
  tenantId: string,
  filtro: FiltroDoAcompanhamento,
  agora = new Date()
): Promise<{ linhas: LinhaNoAcompanhamento[]; total: number; numeros: NumerosDoAcompanhamento; opcoes: OpcoesDoAcompanhamento }> {
  const prisma = getPrisma();
  const feriados = await feriadosDoTenant(tenantId);
  const abertos = { tenantId, status: { notIn: STATUS_ENCERRADOS } };
  const [leves, concluidos, tipos, donos, empresas] = await Promise.all([
    listarFilaLeve(tenantId, filtro, feriados, agora),
    prisma.process.findMany({
      where: {
        tenantId,
        status: "CONCLUIDO",
        concludedAt: { gte: inicioDoMes(agora) },
        typeId: filtro.tipoId || undefined,
        companyId: filtro.empresaId || undefined,
        ownerUserId: filtro.responsavelId === "nenhum" ? null : filtro.responsavelId || undefined,
      },
      select: { startedAt: true, concludedAt: true, type: { select: { expectedDaysMin: true, expectedDaysMax: true, variableFlow: true } } },
    }),
    // As opções dos filtros vêm dos processos abertos, sem o filtro: escolher um não some com os outros.
    prisma.process.groupBy({ by: ["typeId"], where: abertos }),
    prisma.process.groupBy({ by: ["ownerUserId"], where: { ...abertos, ownerUserId: { not: null } } }),
    prisma.process.groupBy({ by: ["companyId"], where: abertos }),
  ]);
  const [nomesDosTipos, nomesDosDonos, nomesDasEmpresas] = await Promise.all([
    prisma.processType.findMany({ where: { tenantId, id: { in: tipos.map((t) => t.typeId) } }, select: { id: true, name: true } }),
    prisma.user.findMany({ where: { id: { in: donos.map((d) => d.ownerUserId!) } }, select: { id: true, name: true } }),
    prisma.company.findMany({ where: { tenantId, id: { in: empresas.map((e) => e.companyId) } }, select: { id: true, name: true, displayName: true } }),
  ]);

  const comSituacao = ordenarAcompanhamento(leves.map((l) => ({ ...l, situacaoNoAcompanhamento: situacaoNoAcompanhamento(l.situacao, l.prazo) })));
  const comEtapas = await comEtapasAgora(tenantId, comSituacao.slice(0, TETO_DE_LINHAS));
  const situacaoPor = new Map(comSituacao.map((l) => [l.id, l.situacaoNoAcompanhamento]));

  const porNome = (a: { nome: string }, b: { nome: string }) => a.nome.localeCompare(b.nome, "pt-BR");
  return {
    linhas: comEtapas.map((l) => ({ ...l, situacaoNoAcompanhamento: situacaoPor.get(l.id)! })),
    total: leves.length,
    numeros: numerosDoAcompanhamento(comSituacao, concluidos.map((c) => prazoDoProcesso(c.type, c, agora, feriados).dias)),
    opcoes: {
      tipos: nomesDosTipos.map((t) => ({ id: t.id, nome: t.name })).sort(porNome),
      responsaveis: nomesDosDonos.map((u) => ({ id: u.id, nome: u.name })).sort(porNome),
      empresas: nomesDasEmpresas.map((c) => ({ id: c.id, nome: nomeExibicao(c) })).sort(porNome),
    },
  };
}
