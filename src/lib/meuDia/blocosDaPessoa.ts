// As consultas dos blocos pessoais da galeria do Meu dia (07/12/2026, Notion
// 07/12, ponto 5 · A, MEL-1185), no molde de blocosServidor.ts:
//
// - Chamados que abri: os chamados de quem abre ainda em aberto, com a
//   situação de cada um — o mesmo conjunto do cartão "Chamados que abri" do
//   Início, que só conta;
// - Solicitações com resposta atrasada: a regra e a fila do cartão "Resposta
//   atrasada" de /solicitacoes e do Início (`whereDasRespostasAtrasadas`).
//
// Com o módulo desligado no escritório, o bloco diz isso em vez de consultar.

import { getPrisma } from "@/lib/prisma";
import type { AuthContext } from "@/lib/auth/context";
import { saoPauloParts } from "@/lib/agenda";
import { nomeExibicao } from "@/lib/companyName";
import { enderecoDe } from "@/lib/enderecoCurto";
import { isModuleEnabled } from "@/lib/modules";
import { configDoHelpdesk } from "@/lib/chamados/contexto";
import { ROTULOS, type Status } from "@/lib/chamados/regras";
import { TOM_DA_SITUACAO } from "@/lib/chamados/tons";
import { linkDasRespostasAtrasadas, whereDasRespostasAtrasadas } from "@/lib/home/indicadores";
import { setoresDaFila } from "@/lib/solicitacoes/acesso";
import { POR_BLOCO_DE_ACAO, type DadosDoBlocoDeAcao } from "./blocosComuns";

export type ChaveDaPessoa = "chamados-abertos" | "solicitacoes-atrasadas";

const diaMes = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;

/** As situações encerradas: o que sobra é o que ainda anda. */
const ENCERRADAS: Status[] = ["RESOLVIDO", "CANCELADO"];

async function chamadosQueAbri(ctx: AuthContext, hojeKey: string): Promise<DadosDoBlocoDeAcao> {
  const verTodas = { href: "/chamados?aba=abertos", rotulo: "Abrir Chamados" };
  if (!(await configDoHelpdesk(ctx.tenantId)).enabled) {
    return { linhas: [], total: 0, verTodas, vazio: "Os chamados não estão ligados neste escritório." };
  }
  const prisma = getPrisma();
  const where = { tenantId: ctx.tenantId, createdById: ctx.userId, status: { notIn: ENCERRADAS } };
  const [total, chamados] = await Promise.all([
    prisma.helpdeskTicket.count({ where }),
    prisma.helpdeskTicket.findMany({
      where,
      // O que mexeu por último primeiro: é onde há novidade.
      orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
      take: POR_BLOCO_DE_ACAO,
      select: { id: true, number: true, title: true, status: true, createdAt: true },
    }),
  ]);
  return {
    total,
    verTodas,
    vazio: "Nenhum chamado seu em aberto.",
    linhas: chamados.map((c) => {
      const aberto = saoPauloParts(c.createdAt).dateKey;
      const status = c.status as Status;
      return {
        id: c.id,
        titulo: c.title,
        detalhe: aberto === hojeKey ? "Aberto hoje" : `Aberto em ${diaMes(aberto)}`,
        selo: { texto: ROTULOS[status] ?? c.status, tom: TOM_DA_SITUACAO[status] ?? "neutro" },
        href: enderecoDe("chamado", c),
        acao: "Abrir",
      };
    }),
  };
}

async function solicitacoesAtrasadas(ctx: AuthContext, hojeKey: string): Promise<DadosDoBlocoDeAcao> {
  const verTodas = { href: linkDasRespostasAtrasadas(ctx.activeSector), rotulo: "Abrir Solicitações" };
  if (!(await isModuleEnabled(ctx.tenantId, "portal_solicitacoes"))) {
    return { linhas: [], total: 0, verTodas, vazio: "As solicitações pelo portal não estão ligadas neste escritório." };
  }
  const prisma = getPrisma();
  const where = whereDasRespostasAtrasadas(
    { tenantId: ctx.tenantId, setores: setoresDaFila(ctx), userId: ctx.userId, setor: ctx.activeSector },
    new Date(),
  );
  const [total, pedidos] = await Promise.all([
    prisma.serviceRequest.count({ where }),
    prisma.serviceRequest.findMany({
      where,
      // A que passou do prazo há mais tempo primeiro.
      orderBy: [{ responseDue: "asc" }, { id: "asc" }],
      take: POR_BLOCO_DE_ACAO,
      select: {
        id: true,
        number: true,
        responseDue: true,
        assigneeId: true,
        subject: { select: { label: true } },
        company: { select: { name: true, displayName: true } },
      },
    }),
  ]);
  return {
    total,
    verTodas,
    vazio: "Nenhuma solicitação da sua fila com a resposta atrasada.",
    linhas: pedidos.map((s) => {
      const prazo = saoPauloParts(s.responseDue).dateKey;
      return {
        id: s.id,
        titulo: s.subject.label,
        detalhe: [nomeExibicao(s.company), s.assigneeId === ctx.userId ? "com você" : s.assigneeId ? null : "sem responsável"]
          .filter(Boolean)
          .join(" · "),
        valor: prazo === hojeKey ? "Prazo hoje" : `Prazo ${diaMes(prazo)}`,
        selo: { texto: "Resposta atrasada", tom: "perigo" as const },
        href: enderecoDe("solicitacao", s),
        acao: "Responder",
      };
    }),
  };
}

export const CONSULTAS_DA_PESSOA: Record<ChaveDaPessoa, (ctx: AuthContext, hojeKey: string) => Promise<DadosDoBlocoDeAcao>> = {
  "chamados-abertos": chamadosQueAbri,
  "solicitacoes-atrasadas": solicitacoesAtrasadas,
};
