// O relatório mensal no banco (17/12/2026, FUN-1432). Depois do envio valem os
// números guardados: reabrir o relatório de novembro em março mostra o que a
// diretoria recebeu, e não o que o banco diria hoje.

import { getPrisma } from "@/lib/prisma";
import { hojeEmBrasilia } from "@/lib/honorarios/contrato/regras";
import { montarRelatorioContratos } from "@/lib/honorarios/servidor/auditContratosService";
import { noEscritorio } from "@/lib/honorarios/servidor/contexto";
import { getSectorMaps, sectorLabel } from "@/lib/sectors";
import { carteiraDoEscritorio, movimentacaoDaCarteira } from "./clientesServidor";
import { serieDaCarteira, tempoComoCliente } from "./clientes";
import { primeiroDia, somarMeses, ultimoDia, ultimosMeses } from "./datas";
import { contarEntregas, entregasPorSetor } from "./entregas";
import { entregasDoPeriodo } from "./entregasServidor";
import { contarReajustes } from "./reajustesServidor";
import { dadosDoRelatorioSchema, type DadosDoRelatorio } from "./relatorio";
import { respostaPor } from "./resposta";
import { contatosDoPeriodo } from "./respostaServidor";

/** A meia-noite de São Paulo do dia, como instante. */
export const inicioDoDia = (dia: string) => new Date(`${dia}T03:00:00Z`);

/** Quantos contratos a auditoria ainda cobra; nulo sem varredura. */
export async function contratosPendentes(tenantId: string): Promise<number | null> {
  const { job, resumo } = await noEscritorio(tenantId, montarRelatorioContratos);
  return job ? resumo.empresas - resumo.distratos - resumo.emDia : null;
}

async function calcular(tenantId: string, mes: string): Promise<DadosDoRelatorio> {
  const hoje = hojeEmBrasilia();
  const agora = new Date();
  const [carteira, entregas, contatos, reajustes, pendentes, mapas] = await Promise.all([
    carteiraDoEscritorio(tenantId),
    entregasDoPeriodo(tenantId, primeiroDia(mes), ultimoDia(mes)),
    contatosDoPeriodo(tenantId, inicioDoDia(primeiroDia(mes)), inicioDoDia(primeiroDia(somarMeses(mes, 1)))),
    contarReajustes(tenantId),
    contratosPendentes(tenantId),
    getSectorMaps(tenantId),
  ]);
  const { linhas } = await movimentacaoDaCarteira(tenantId, carteira, primeiroDia(mes), ultimoDia(mes));
  const rotulo = (s: string | null) => (s ? sectorLabel(mapas.labels, s) : "Só a triagem");
  return {
    mes,
    lidoEm: hoje,
    serie: serieDaCarteira(carteira, ultimosMeses(mes, 6), hoje),
    saidas: linhas.filter((l) => l.tipo === "saida").map((l) => ({ nome: l.nome, data: l.data!, honorario: l.honorario, motivo: l.motivo, tempo: l.desde ? tempoComoCliente(l.desde, l.data!) : null })),
    reajustes,
    contratosPendentes: pendentes,
    entregas: { todas: contarEntregas(entregas, hoje), porSetor: entregasPorSetor(entregas, hoje).map((x) => ({ ...x, setor: rotulo(x.setor) })) },
    resposta: respostaPor(contatos, (c) => c.setor, agora).map(({ chave, ...x }) => ({ setor: rotulo(chave), ...x })),
  };
}

export type RelatorioDoMes = { dados: DadosDoRelatorio; comentario: string | null; enviadoEm: Date | null; enviadoPara: string[]; guardado: boolean };

export async function relatorioDoMes(tenantId: string, mes: string): Promise<RelatorioDoMes> {
  const r = await getPrisma().controladoriaRelatorio.findUnique({ where: { tenantId_mes: { tenantId, mes } }, select: { comentario: true, dados: true, enviadoEm: true, enviadoPara: true } });
  const guardado = r?.enviadoEm ? dadosDoRelatorioSchema.safeParse(r.dados) : null;
  return {
    dados: guardado?.success ? guardado.data : await calcular(tenantId, mes),
    comentario: r?.comentario ?? null,
    enviadoEm: r?.enviadoEm ?? null,
    enviadoPara: Array.isArray(r?.enviadoPara) ? r.enviadoPara.filter((x): x is string => typeof x === "string") : [],
    guardado: guardado?.success ?? false,
  };
}

/** Os números de agora, para o envio (que os guarda). */
export const calcularRelatorio = calcular;
