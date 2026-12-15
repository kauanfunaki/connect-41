// Rescisão gravada no DP 2 (25/11/2026, funcionalidade-746, entrega 2.3): o
// cálculo de uma pessoa a partir das entradas da tela (o mesmo para mostrar,
// gravar e gerar o S-2299).

import { consignadosNaRescisao } from "./consignadoServidor";
import { afastamentosDosXml } from "./afastamentos";
import { avisoDeEstabilidade } from "./doencaEmAcidente";
import type { MotivoCanonico } from "@/lib/rescisao/motivos";
import { getPrisma } from "@/lib/prisma";
import { calcularRescisaoDoDp2, type CalculoDaRescisao } from "./rescisao";
import { mediaDaPessoa, tabelasDoEscritorio, vinculoDoMotor } from "./servidor";
import { tabelasDaCompetencia } from "./tabelas";
import type { Prisma } from "@/generated/prisma/client";

export type AvisoDaRescisao = "INDENIZADO" | "TRABALHADO" | "DISPENSADO";

export type EntradaDaTela = {
  desligamento: string;
  motivo: MotivoCanonico;
  aviso: AvisoDaRescisao;
  vencidos: number;
  faltas: number;
  saldoFgts: number | null;
  adiantado: number;
};

type PessoaComContrato = { id: string; admissionDate: Date | null; dp2Vinculo: Parameters<typeof vinculoDoMotor>[0] | null };

/** Calcula a rescisão de uma pessoa pelas tabelas e pela média do DP 2. */
export async function calcularRescisaoDaPessoa(
  tenantId: string,
  pessoa: PessoaComContrato,
  e: EntradaDaTela
): Promise<{ ok: true; calculo: CalculoDaRescisao; media: { media: number; memoria: string } } | { ok: false; erro: string }> {
  if (!pessoa.dp2Vinculo) return { ok: false, erro: "Sem contrato no DP." };
  if (!pessoa.admissionDate) return { ok: false, erro: "Sem data de admissão no cadastro da pessoa." };
  const competencia = e.desligamento.slice(0, 7);
  const tab = tabelasDaCompetencia(competencia, await tabelasDoEscritorio(tenantId));
  if (!tab.ok) return { ok: false, erro: `Faltam tabelas para ${competencia}: ${tab.faltam.join(", ")}.` };
  const media = await mediaDaPessoa(tenantId, pessoa.id, competencia, "RESCISAO");
  // Intermitente (funcionalidade-759): a média das parcelas remuneratórias dos meses com remuneração nos últimos 12.
  let mediaDoIntermitente: { valor: number; meses: number } | null = null;
  if (pessoa.dp2Vinculo.categoria === "111") {
    const fim = new Date(`${e.desligamento}T00:00:00.000Z`);
    const inicio = new Date(Date.UTC(fim.getUTCFullYear(), fim.getUTCMonth() - 12, 1));
    const calculos = await getPrisma().dp2Calculo.findMany({
      where: { tenantId, personId: pessoa.id, competencia: { tipo: "MENSAL" } },
      select: { itens: true, competencia: { select: { ano: true, mes: true } } },
    });
    const porMes = calculos
      .filter((c) => {
        const d = new Date(Date.UTC(c.competencia.ano, c.competencia.mes - 1, 1));
        return d >= inicio && d < new Date(Date.UTC(fim.getUTCFullYear(), fim.getUTCMonth() + 1, 1));
      })
      .map((c) =>
        ((c.itens as unknown as { tipo: string; papel: string | null; incideInss: boolean; valor: number }[]) ?? [])
          .filter((i) => i.tipo === "PROVENTO" && i.incideInss && i.papel !== "FERIAS_INTERMITENTE" && i.papel !== "TERCO_INTERMITENTE")
          .reduce((s, i) => s + i.valor, 0)
      )
      .filter((v) => v > 0);
    mediaDoIntermitente = porMes.length ? { valor: Math.round((porMes.reduce((s, v) => s + v, 0) / porMes.length) * 100) / 100, meses: porMes.length } : { valor: 0, meses: 0 };
  }
  const calculo = calcularRescisaoDoDp2({
    motivo: e.motivo,
    admissao: pessoa.admissionDate,
    desligamento: new Date(`${e.desligamento}T00:00:00.000Z`),
    avisoIndenizado: e.aviso === "INDENIZADO",
    avisoDispensado: e.aviso === "DISPENSADO",
    vinculo: vinculoDoMotor(pessoa.dp2Vinculo),
    mediaVariaveis: media.media,
    periodosVencidos: e.vencidos,
    faltas: e.faltas,
    saldoFgts: e.saldoFgts,
    decimoAdiantado: e.adiantado,
    tabelas: tab.tabelas,
    mediaDoIntermitente,
    // Consignado (funcionalidade-750): o saldo devedor no mês do desligamento.
    consignados: await consignadosNaRescisao(tenantId, pessoa.id, e.desligamento),
  });
  // Estabilidade do acidente do trabalho (funcionalidade-864): o aviso vai com os alertas do cálculo.
  const s2230 = await getPrisma().dp2EventoEsocial.findMany({
    where: { tenantId, personId: pessoa.id, tipo: "S-2230", situacao: { notIn: ["REJEITADO", "TESTE"] } },
    orderBy: { createdAt: "asc" },
    select: { xml: true },
  });
  const estabilidade = avisoDeEstabilidade(afastamentosDosXml(s2230.map((x) => x.xml)), e.desligamento);
  if (estabilidade) calculo.alertas.unshift(estabilidade);
  return { ok: true, calculo, media };
}

/** Os dados da rescisão para gravar (valores e linhas como saíram do cálculo). */
export function dadosDaRescisao(c: CalculoDaRescisao, media: { memoria: string }) {
  return {
    proventos: c.proventos,
    descontos: c.descontos,
    liquido: c.liquido,
    fgts: c.fgts,
    multaFgts: c.multaFgts,
    linhas: c.linhas as unknown as Prisma.InputJsonValue,
    alertas: [...c.alertas, ...c.faltando, `Média de variáveis: ${media.memoria}`] as unknown as Prisma.InputJsonValue,
  };
}
