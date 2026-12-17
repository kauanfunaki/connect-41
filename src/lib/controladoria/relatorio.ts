// O relatório mensal da diretoria (17/12/2026, FUN-1432): os números do mês e o
// PDF. Arquivo puro; a leitura do banco está em relatorioServidor.ts.

import { z } from "zod";
import { duracaoLegivel } from "@/lib/atendimento/metricas";
import { formatarNumero } from "@/lib/format";
import { moeda } from "@/lib/honorarios/rotulos";
import { pdfDeBlocos, type BlocoDoPdf } from "@/lib/dp2/tabelaPdf";
import { rotuloDoMotivo } from "./clientes";
import { diaBR, mesCurto, mesLongo } from "./datas";

const conta = z.object({ no_prazo: z.number(), com_atraso: z.number(), vencida: z.number(), a_vencer: z.number(), total: z.number(), pct: z.number().nullable() });

/** O formato guardado em `ControladoriaRelatorio.dados` no envio. */
export const dadosDoRelatorioSchema = z.object({
  mes: z.string(),
  /** O dia da leitura: o relatório do mês em curso é parcial. */
  lidoEm: z.string(),
  serie: z.array(
    z.object({ mes: z.string(), clientes: z.number(), honorarios: z.number(), semValor: z.number(), entradas: z.number(), saidas: z.number(), honorarioQueEntrou: z.number(), honorarioQueSaiu: z.number() }),
  ),
  saidas: z.array(z.object({ nome: z.string(), data: z.string(), honorario: z.number().nullable(), motivo: z.string().nullable(), tempo: z.string().nullable() })),
  reajustes: z.object({ vencidos: z.number(), aVencer: z.number() }),
  contratosPendentes: z.number().nullable(),
  entregas: z.object({ todas: conta, porSetor: z.array(z.object({ setor: z.string(), obrigacoes: conta, outras: conta, todas: conta })) }),
  resposta: z.array(z.object({ setor: z.string(), total: z.number(), semResposta: z.number(), ateResponder: z.number().nullable(), ateResolver: z.number().nullable(), comPrazo: z.number(), foraDoPrazo: z.number() })),
});
export type DadosDoRelatorio = z.infer<typeof dadosDoRelatorioSchema>;

const n0 = (n: number) => formatarNumero(n, 0);
export const porcento = (n: number | null) => (n === null ? "—" : `${n}%`);
const sinal = (n: number, f: (v: number) => string) => (n === 0 ? "igual ao mês anterior" : `${n > 0 ? "+" : "-"}${f(Math.abs(n))} no mês`);

/** Os números principais, com a comparação por escrito. Servem à tela e ao PDF. */
export function destaquesDoRelatorio(d: DadosDoRelatorio): { rotulo: string; valor: string; detalhe: string }[] {
  const atual = d.serie.at(-1)!;
  const antes = d.serie.at(-2);
  return [
    { rotulo: "Clientes ativos", valor: n0(atual.clientes), detalhe: antes ? sinal(atual.clientes - antes.clientes, n0) : `${n0(atual.entradas)} entraram e ${n0(atual.saidas)} saíram` },
    { rotulo: "Honorários por mês", valor: moeda(atual.honorarios), detalhe: antes ? sinal(Math.round((atual.honorarios - antes.honorarios) * 100) / 100, moeda) : "" },
    { rotulo: "Entregas no prazo", valor: porcento(d.entregas.todas.pct), detalhe: `${n0(d.entregas.todas.no_prazo)} de ${n0(d.entregas.todas.total - d.entregas.todas.a_vencer)}` },
    { rotulo: "Reajustes vencidos", valor: n0(d.reajustes.vencidos), detalhe: `em ${diaBR(d.lidoEm)}; ${n0(d.reajustes.aVencer)} a vencer em 60 dias` },
  ];
}

export async function pdfDoRelatorio(d: DadosDoRelatorio, comentario: string | null, escritorio: string): Promise<Uint8Array> {
  const atual = d.serie.at(-1)!;
  const parcial = d.lidoEm.slice(0, 7) === d.mes;
  const blocos: BlocoDoPdf[] = [
    { tipo: "titulo", texto: `Relatório da Controladoria: ${mesLongo(d.mes)}` },
    { tipo: "texto", texto: `${escritorio}. Números lidos em ${diaBR(d.lidoEm)}${parcial ? ", com o mês ainda em curso" : ""}.`, cinza: true },
    { tipo: "espaco" },
    ...(comentario ? ([{ tipo: "texto", texto: "Comentário da Controladoria", negrito: true }, ...comentario.split("\n").filter((l) => l.trim()).map((texto) => ({ tipo: "texto" as const, texto })), { tipo: "espaco" }] satisfies BlocoDoPdf[]) : []),
    { tipo: "tabela", colunas: [{ titulo: "Em resumo", peso: 3 }, { titulo: "Valor", peso: 2 }, { titulo: "Comparação", peso: 4 }], linhas: destaquesDoRelatorio(d).map((x) => ({ celulas: [x.rotulo, x.valor, x.detalhe] })) },
    { tipo: "espaco" },
    { tipo: "titulo", texto: "Clientes e honorários, mês a mês" },
    {
      tipo: "tabela",
      colunas: [
        { titulo: "Mês", peso: 2 },
        { titulo: "Clientes", peso: 2, direita: true },
        { titulo: "Entraram", peso: 2, direita: true },
        { titulo: "Saíram", peso: 2, direita: true },
        { titulo: "Honorários", peso: 3, direita: true },
        { titulo: "Perdido com saídas", peso: 3, direita: true },
      ],
      linhas: d.serie.map((m) => ({ celulas: [mesCurto(m.mes), n0(m.clientes), n0(m.entradas), n0(m.saidas), moeda(m.honorarios), moeda(m.honorarioQueSaiu)], negrito: m.mes === d.mes })),
    },
    ...(atual.semValor > 0 ? ([{ tipo: "texto", texto: `${n0(atual.semValor)} ${atual.semValor === 1 ? "cliente ativo não tem" : "clientes ativos não têm"} o honorário cadastrado e não ${atual.semValor === 1 ? "entra" : "entram"} na soma.`, cinza: true }] satisfies BlocoDoPdf[]) : []),
    { tipo: "espaco" },
    { tipo: "titulo", texto: "Quem saiu no mês" },
    d.saidas.length === 0
      ? { tipo: "texto", texto: "Nenhuma saída registrada.", cinza: true }
      : {
          tipo: "tabela",
          colunas: [{ titulo: "Cliente", peso: 5 }, { titulo: "Saiu em", peso: 2 }, { titulo: "Ficou", peso: 3 }, { titulo: "Motivo", peso: 4 }, { titulo: "Honorário", peso: 2, direita: true }],
          linhas: d.saidas.map((x) => ({ celulas: [x.nome, diaBR(x.data), x.tempo ?? "não informado", rotuloDoMotivo(x.motivo) ?? "não informado", moeda(x.honorario)] })),
        },
    { tipo: "espaco" },
    { tipo: "titulo", texto: "Entregas no prazo por setor" },
    d.entregas.porSetor.length === 0
      ? { tipo: "texto", texto: "Nenhuma entrega com prazo no mês.", cinza: true }
      : {
          tipo: "tabela",
          colunas: [
            { titulo: "Setor", peso: 4 },
            { titulo: "No prazo", peso: 2, direita: true },
            { titulo: "Obrigações no prazo", peso: 3, direita: true },
            { titulo: "Entregues", peso: 2, direita: true },
            { titulo: "Com atraso", peso: 2, direita: true },
            { titulo: "Vencidas", peso: 2, direita: true },
          ],
          linhas: d.entregas.porSetor.map((x) => ({ celulas: [x.setor, porcento(x.todas.pct), porcento(x.obrigacoes.pct), n0(x.todas.no_prazo + x.todas.com_atraso), n0(x.todas.com_atraso), n0(x.todas.vencida)] })),
        },
    { tipo: "espaco" },
    { tipo: "titulo", texto: "Tempo de resposta por setor" },
    d.resposta.length === 0
      ? { tipo: "texto", texto: "Nenhum contato aberto no mês.", cinza: true }
      : {
          tipo: "tabela",
          colunas: [
            { titulo: "Setor", peso: 4 },
            { titulo: "Recebidos", peso: 2, direita: true },
            { titulo: "Primeira resposta", peso: 3, direita: true },
            { titulo: "Até resolver", peso: 3, direita: true },
            { titulo: "Fora do prazo", peso: 2, direita: true },
            { titulo: "Sem resposta", peso: 2, direita: true },
          ],
          linhas: d.resposta.map((x) => ({ celulas: [x.setor, n0(x.total), duracaoLegivel(x.ateResponder), duracaoLegivel(x.ateResolver), x.comPrazo > 0 ? `${n0(x.foraDoPrazo)} de ${n0(x.comPrazo)}` : "-", n0(x.semResposta)] })),
        },
    { tipo: "espaco" },
    { tipo: "texto", texto: `Contratos pendentes na auditoria: ${d.contratosPendentes === null ? "sem varredura" : n0(d.contratosPendentes)}. Os tempos são medianas, em horas corridas.`, cinza: true },
  ];
  return pdfDeBlocos(blocos, { rodape: `Relatório da Controladoria, ${mesLongo(d.mes)}` });
}
