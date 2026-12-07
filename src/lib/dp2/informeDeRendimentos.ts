// Comprovante de rendimentos pagos e de IRRF (07/12/2026, funcionalidade-748),
// o informe anual do colaborador, no modelo da Receita (IN RFB 2.060/2021):
// - Quadro 3, tributáveis: total dos rendimentos (inclusive férias),
//   contribuição previdenciária oficial, previdência complementar, pensão
//   alimentícia e IRRF;
// - Quadro 4, isentos: indenizações da rescisão (aviso prévio indenizado,
//   férias indenizadas e o terço) e o salário-família;
// - Quadro 5, tributação exclusiva: o 13º (líquido do INSS) e o IRRF dele;
// - Quadro 7, informações complementares: o plano de saúde descontado.
//
// Regime de caixa, como manda a Receita: conta o ano do PAGAMENTO. A folha
// mensal usa a data de pagamento acertada; sem ela, conta o mês seguinte à
// competência (o 5º dia útil). O 13º conta no próprio ano; a rescisão, na data
// de pagamento ou do desligamento. Os recibos de férias não entram: as férias
// gozadas já estão na folha do mês.
//
// Puro, sem banco.

import { r2 } from "@/lib/rescisao/constantes";
import { baseDe, type ItemDoHolerite } from "./mensal";
import { pdfDeBlocos, type BlocoDoPdf } from "./tabelaPdf";

export type CalculoDoInforme = {
  ano: number;
  mes: number;
  tipo: string;
  /** "AAAA-MM-DD", a data em que a folha foi paga, se acertada. */
  dataPagamento: string | null;
  itens: readonly Pick<ItemDoHolerite, "tipo" | "valor" | "papel" | "incideIrrf">[];
  inss: number;
  irrf: number;
};

export type RescisaoDoInforme = { dataPagamento: string | null; desligamento: string; linhas: readonly { chave?: string; tipo: string; valor: number }[] };

export type Informe = {
  ano: number;
  rendimentos: number;
  previdenciaOficial: number;
  previdenciaComplementar: number;
  pensao: number;
  irrf: number;
  indenizacoesRescisao: number;
  salarioFamilia: number;
  decimoLiquido: number;
  irrfDecimo: number;
  planoDeSaude: number;
  /** Os meses de pagamento que entraram, para o rodapé ("01/2026 a 12/2026"). */
  meses: string[];
  vazio: boolean;
};

/** O ano em que a folha foi paga (regime de caixa). */
export function anoDoPagamento(c: Pick<CalculoDoInforme, "ano" | "mes" | "tipo" | "dataPagamento">): number {
  if (c.dataPagamento) return Number(c.dataPagamento.slice(0, 4));
  if (c.tipo === "MENSAL") return c.mes === 12 ? c.ano + 1 : c.ano;
  return c.ano;
}

/** O que vira dedução no quadro 3 não sai do total dos rendimentos (senão desconta duas vezes). */
const DEDUCOES_DO_QUADRO_3 = ["PENSAO", "PREVIDENCIA_COMPLEMENTAR"];
const rendimentoTributavel = (itens: CalculoDoInforme["itens"]) => baseDe(itens.filter((i) => !(i.tipo === "DESCONTO" && i.papel && DEDUCOES_DO_QUADRO_3.includes(i.papel))) as ItemDoHolerite[], "incideIrrf");

const somaDoPapel = (itens: CalculoDoInforme["itens"], papeis: readonly string[]) => r2(itens.filter((i) => i.papel && papeis.includes(i.papel)).reduce((s, i) => s + i.valor, 0));

export function montarInforme(ano: number, calculos: readonly CalculoDoInforme[], rescisoes: readonly RescisaoDoInforme[]): Informe {
  const inf: Informe = { ano, rendimentos: 0, previdenciaOficial: 0, previdenciaComplementar: 0, pensao: 0, irrf: 0, indenizacoesRescisao: 0, salarioFamilia: 0, decimoLiquido: 0, irrfDecimo: 0, planoDeSaude: 0, meses: [], vazio: true };
  const add = (campo: Exclude<keyof Informe, "ano" | "meses" | "vazio">, v: number) => (inf[campo] = r2(inf[campo] + v));
  for (const c of calculos) {
    if (anoDoPagamento(c) !== ano) continue;
    inf.vazio = false;
    if (c.tipo === "DECIMO_1") continue; // a 1ª parcela não tem IRRF: o 13º inteiro entra na final
    const base = rendimentoTributavel(c.itens);
    if (c.tipo === "DECIMO_2") {
      // O 13º é tributação exclusiva: a rubrica não leva a marca de IRRF; vale o papel DECIMO_SEGUNDA (o 13º inteiro).
      const decimo = somaDoPapel(c.itens, ["DECIMO_SEGUNDA"]) || base;
      add("decimoLiquido", decimo - c.inss);
      add("irrfDecimo", c.irrf);
      continue;
    }
    inf.meses.push(`${String(c.mes).padStart(2, "0")}/${c.ano}`);
    add("rendimentos", base);
    add("previdenciaOficial", c.inss);
    add("irrf", c.irrf);
    add("previdenciaComplementar", somaDoPapel(c.itens, ["PREVIDENCIA_COMPLEMENTAR"]));
    add("pensao", somaDoPapel(c.itens, ["PENSAO"]));
    add("salarioFamilia", somaDoPapel(c.itens, ["SALARIO_FAMILIA"]));
    add("planoDeSaude", somaDoPapel(c.itens, ["PLANO_SAUDE", "PLANO_ODONTO", "COPARTICIPACAO_PLANO"]));
  }
  for (const r of rescisoes) {
    if (Number((r.dataPagamento ?? r.desligamento).slice(0, 4)) !== ano) continue;
    inf.vazio = false;
    const v = (chave: string) => r2(r.linhas.filter((l) => l.chave === chave && l.valor > 0).reduce((s, l) => s + (l.tipo === "DESCONTO" ? 0 : l.valor), 0));
    const d = (chave: string) => r2(r.linhas.filter((l) => l.chave === chave && l.tipo === "DESCONTO").reduce((s, l) => s + l.valor, 0));
    add("rendimentos", v("saldo_salario"));
    add("previdenciaOficial", d("inss_mes"));
    add("irrf", d("irrf_mes"));
    add("decimoLiquido", v("decimo_terceiro") - d("inss_decimo"));
    add("irrfDecimo", d("irrf_decimo"));
    add("indenizacoesRescisao", v("aviso_previo") + v("ferias_vencidas") + v("ferias_proporcionais") + v("terco_constitucional"));
  }
  inf.meses.sort((a, b) => a.slice(3).localeCompare(b.slice(3)) || a.localeCompare(b));
  return inf;
}

export type CabecalhoDoInforme = { empresa: string; cnpj: string | null; colaborador: string; cpf: string | null };

export function blocosDoInforme(inf: Informe, cab: CabecalhoDoInforme): BlocoDoPdf[] {
  return [
    { tipo: "titulo", texto: `Comprovante de Rendimentos Pagos e de Imposto sobre a Renda Retido na Fonte · ano-calendário ${inf.ano}` },
    { tipo: "texto", cinza: true, texto: "Imposto sobre a Renda da Pessoa Física (modelo da IN RFB nº 2.060/2021). Valores em reais." },
    { tipo: "espaco" },
    { tipo: "texto", negrito: true, texto: "1. Fonte pagadora pessoa jurídica" },
    { tipo: "pares", pares: [["Nome empresarial", cab.empresa], ["CNPJ", cab.cnpj ?? ""]] },
    { tipo: "texto", negrito: true, texto: "2. Pessoa física beneficiária dos rendimentos" },
    { tipo: "pares", pares: [["Nome completo", cab.colaborador], ["CPF", cab.cpf ?? ""], ["Natureza do rendimento", "Rendimento do trabalho assalariado"]] },
    { tipo: "texto", negrito: true, texto: "3. Rendimentos tributáveis, deduções e imposto sobre a renda retido na fonte" },
    {
      tipo: "pares",
      pares: [
        ["01. Total dos rendimentos (inclusive férias)", inf.rendimentos],
        ["02. Contribuição previdenciária oficial", inf.previdenciaOficial],
        ["03. Contribuições a entidades de previdência complementar", inf.previdenciaComplementar],
        ["04. Pensão alimentícia", inf.pensao],
        ["05. Imposto sobre a renda retido na fonte", inf.irrf],
      ],
    },
    { tipo: "texto", negrito: true, texto: "4. Rendimentos isentos e não tributáveis" },
    {
      tipo: "pares",
      pares: [
        ["06. Indenizações por rescisão de contrato de trabalho", inf.indenizacoesRescisao],
        ["07. Outros: salário-família", inf.salarioFamilia],
      ],
    },
    { tipo: "texto", negrito: true, texto: "5. Rendimentos sujeitos à tributação exclusiva (rendimento líquido)" },
    {
      tipo: "pares",
      pares: [
        ["01. Décimo terceiro salário (líquido do INSS)", inf.decimoLiquido],
        ["02. Imposto sobre a renda retido na fonte sobre o 13º salário", inf.irrfDecimo],
      ],
    },
    { tipo: "texto", negrito: true, texto: "7. Informações complementares" },
    {
      tipo: "texto",
      texto: [
        inf.planoDeSaude > 0 ? `Plano de saúde/odontológico descontado do empregado no ano: R$ ${inf.planoDeSaude.toFixed(2).replace(".", ",")}.` : "",
        inf.meses.length ? `Folhas mensais pagas no ano: ${inf.meses.join(", ")} (regime de caixa).` : "",
      ]
        .filter(Boolean)
        .join(" ") || "Nenhuma.",
    },
    { tipo: "espaco" },
    { tipo: "texto", negrito: true, texto: "8. Responsável pelas informações" },
    { tipo: "pares", pares: [["Nome", ""], ["Data", ""], ["Assinatura", ""]] },
    { tipo: "espaco" },
    { tipo: "texto", cinza: true, texto: "Aprovado pela IN RFB nº 2.060/2021. Gerado pelo Connect a partir das folhas fechadas e da rescisão gravada; confira antes de entregar." },
  ];
}

export function pdfDoInforme(inf: Informe, cab: CabecalhoDoInforme): Promise<Uint8Array> {
  return pdfDeBlocos(blocosDoInforme(inf, cab), { rodape: `Informe de rendimentos ${inf.ano} - ${cab.colaborador}` });
}
