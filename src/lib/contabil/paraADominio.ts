// A faixa "Para a Domínio" do Relatório de lançamentos (18/12/2026, MIG-1085,
// desenho B): uma linha por tipo de documento, com quantos lançamentos, o
// valor e se o arquivo vai ser aceito — os avisos que o SPED Generator dá antes
// de baixar. Puro.

import { TIPOS_DA_ENTRADA, type Lancamento, type Pendencia, type TipoDaEntrada } from "./lancamentos";

export type ArquivoParaADominio = {
  tipo: TipoDaEntrada;
  qtd: number;
  centavos: number;
  /** Conta que não é código reduzido (só dígitos): a Domínio recusa a planilha. */
  semReduzido: number;
  /** Conta que não está no plano carregado: entra, mas pode cair em conta errada. */
  foraDoPlano: number;
  /** Código de histórico fora da relação enviada: a Domínio recusa o lote se ele não existir lá. */
  historicoForaDaRelacao: number;
  /** Notas deste tipo sem de-para: ficam fora do arquivo. */
  pendentes: number;
  /** O arquivo pode ser baixado (tem lançamento e nenhuma conta sem reduzido). */
  pronto: boolean;
  tom: "sucesso" | "atencao" | "perigo" | "neutro";
  frase: string;
};

const REDUZIDO = /^\d{1,10}$/;

export function arquivosParaADominio(
  lancamentos: readonly Pick<Lancamento, "tipo" | "debito" | "credito" | "centavos" | "codigoHistorico">[],
  pendencias: readonly Pick<Pendencia, "tipos" | "qtd">[],
  plano: ReadonlySet<string> | null,
  historicos: ReadonlySet<string> | null,
): ArquivoParaADominio[] {
  return TIPOS_DA_ENTRADA.map((tipo) => {
    const doTipo = lancamentos.filter((l) => l.tipo === tipo);
    const contas = (l: (typeof doTipo)[number]) => [l.debito, l.credito];
    const semReduzido = doTipo.filter((l) => contas(l).some((c) => !REDUZIDO.test((c ?? "").trim()))).length;
    const foraDoPlano = plano && plano.size ? doTipo.filter((l) => contas(l).some((c) => REDUZIDO.test(c) && !plano.has(c))).length : 0;
    const historicoForaDaRelacao = historicos && historicos.size ? doTipo.filter((l) => l.codigoHistorico && !historicos.has(String(Number(l.codigoHistorico)))).length : 0;
    // A pendência com dois tipos (a NFS-e e a NF-e sem CFOP do mesmo fornecedor) conta no primeiro, como no SPED Generator.
    const pendentes = pendencias.filter((p) => p.tipos[0] === tipo).reduce((s, p) => s + p.qtd, 0);
    const qtd = doTipo.length;
    const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
    let tom: ArquivoParaADominio["tom"] = "sucesso";
    let frase = "todas as entradas deste tipo têm de-para";
    if (!qtd) [tom, frase] = ["neutro", pendentes ? `nenhum lançamento; ${plural(pendentes, "nota sem de-para", "notas sem de-para")}` : "nenhuma entrada deste tipo"];
    else if (semReduzido) [tom, frase] = ["perigo", `${plural(semReduzido, "lançamento sem código reduzido", "lançamentos sem código reduzido")} — a planilha falha`];
    else if (foraDoPlano) [tom, frase] = ["atencao", `${foraDoPlano} com conta fora do plano`];
    // Não trava: a relação enviada pode estar velha, e o histórico criado hoje na Domínio só chega no próximo envio.
    else if (historicoForaDaRelacao) [tom, frase] = ["atencao", `${historicoForaDaRelacao} com histórico fora da relação enviada — confira na Domínio`];
    else if (pendentes) [tom, frase] = ["atencao", `${plural(pendentes, "nota sem de-para fica", "notas sem de-para ficam")} de fora`];
    return { tipo, qtd, centavos: doTipo.reduce((s, l) => s + l.centavos, 0), semReduzido, foraDoPlano, historicoForaDaRelacao, pendentes, pronto: qtd > 0 && !semReduzido, tom, frase };
  });
}
