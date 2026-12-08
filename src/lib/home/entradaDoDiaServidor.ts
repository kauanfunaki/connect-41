// A entrada do dia no servidor (04/12/2026, FUN-1066): o que o esqueleto do
// Início (`home/loading.tsx`) e a própria página leem para a abertura e para o
// cartão do dia. Uma vez por requisição (`cache`): na primeira carga, o
// esqueleto e a página saem da mesma requisição e leem os mesmos cookies, então
// os dois decidem igual se é o primeiro acesso do dia.
//
// As regras puras estão em `entradaDoDia.ts`.

import { cache } from "react";
import { cookies } from "next/headers";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext, scopedSectors, type AuthContext } from "@/lib/auth/context";
import { feriadosDoEscritorio } from "@/lib/feriados";
import { hojeIso } from "@/lib/datas/calendario";
import { agendaResolvida } from "@/lib/agendaDoSetorServidor";
import { prazosDoPeriodo } from "@/lib/prazosDaAgenda";
import { curiosidadeDoDia } from "@/lib/curiosidadesDoDia";
import { COOKIE_DA_ENTRADA_NO_INICIO } from "@/lib/auth/telaDeEntrada";
import {
  COOKIE_DA_ABERTURA,
  COOKIE_DO_CARTAO_OCULTO,
  datasDaPessoa,
  diasUteisAteOFechamento,
  fraseDoFechamento,
  horaDeBrasilia,
  marcaDoDia,
  ocasiaoDoDia,
  partesDaAgenda,
  partesDaFolhinha,
  primeiroAcessoDoDia,
  saudacaoDaHora,
  type DadosDaAbertura,
  type DatasDaPessoa,
  type ParteDaAgenda,
} from "@/lib/home/entradaDoDia";

export type { DadosDaAbertura };

export type EntradaDoDia = {
  hoje: string;
  abertura: DadosDaAbertura;
  /** O "x" do cartão foi usado hoje: o cartão nem é montado. */
  cartaoOculto: boolean;
  folhinha: { mes: string; dia: number; porExtenso: string };
  fechamento: string;
  curiosidade: string;
};

/**
 * O primeiro nome e as datas da própria pessoa (aniversário e admissão, para
 * as ocasiões pessoais): o aniversário de Sua conta e, sem ele, o da ficha de
 * colaborador ligada à conta (`Person.linkedUserId`). Só desta pessoa, só para
 * ela — não sai daqui para outra tela.
 */
const daPessoa = cache(async (userId: string): Promise<{ primeiroNome: string; datas: DatasDaPessoa }> => {
  const u = await getPrisma().user.findUnique({
    where: { id: userId },
    select: {
      name: true,
      birthdayMonthDay: true,
      linkedPerson: { select: { isInternal: true, birthDate: true, admissionDate: true, dismissalDate: true, employmentStatus: true } },
    },
  });
  return { primeiroNome: u?.name?.trim().split(/\s+/)[0] ?? "", datas: u ? datasDaPessoa(u) : {} };
});

/**
 * Tudo da entrada de hoje para quem está logado, ou `null` sem pessoa. Falha
 * do banco não derruba o Início: sem os feriados cadastrados, valem só os
 * nacionais; sem o nome, a saudação sai sem ele.
 */
export const entradaDoDia = cache(async (): Promise<EntradaDoDia | null> => {
  const ctx = await getAuthContext();
  if (!ctx.userId) return null;
  const agora = new Date();
  const hoje = hojeIso(agora);
  const marca = marcaDoDia(ctx.userId, hoje);
  const [jar, { primeiroNome, datas }, feriados] = await Promise.all([
    cookies(),
    daPessoa(ctx.userId).catch((err: unknown) => {
      console.error("[entrada do dia] dados da pessoa", err);
      return { primeiroNome: "", datas: {} };
    }),
    feriadosDoEscritorio(ctx.tenantId).catch((err: unknown) => {
      console.error("[entrada do dia] feriados do escritório", err);
      return new Map<string, string>();
    }),
  ]);
  return {
    hoje,
    abertura: {
      marca,
      primeiroAcesso: primeiroAcessoDoDia(jar.get(COOKIE_DA_ABERTURA)?.value, marca),
      entrando: jar.get(COOKIE_DA_ENTRADA_NO_INICIO)?.value === "1",
      saudacao: saudacaoDaHora(horaDeBrasilia(agora)),
      primeiroNome,
      ocasiao: ocasiaoDoDia(hoje, feriados, datas),
    },
    cartaoOculto: jar.get(COOKIE_DO_CARTAO_OCULTO)?.value === marca,
    folhinha: partesDaFolhinha(hoje),
    fechamento: fraseDoFechamento(diasUteisAteOFechamento(hoje, new Set(feriados.keys()))),
    // Com setor ativo, a lista dele; sem, a dos setores da pessoa.
    curiosidade: curiosidadeDoDia(hoje, scopedSectors(ctx) ?? ctx.sectors),
  };
});

/**
 * O que a Agenda junta hoje para os setores da pessoa, com as fontes que ela
 * deixou ligadas — a mesma busca do Meu dia (`tarefas/page.tsx`), só de hoje.
 */
export async function agendaDeHoje(ctx: AuthContext, hoje: string): Promise<{ partes: ParteDaAgenda[]; outros: number }> {
  const { ligadas } = await agendaResolvida(ctx);
  const prazos = await prazosDoPeriodo(ctx, hoje, hoje, { fontes: ligadas, hoje });
  return partesDaAgenda(prazos);
}
