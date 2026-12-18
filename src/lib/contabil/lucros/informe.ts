// O informe anual de lucros por sócio em PDF (18/12/2026, FUN-1470): a fonte
// pagadora, o sócio e os 12 meses com o valor pago e o imposto retido.

import { formatarReaisDeCentavos, formatCnpj, formatCpf } from "@/lib/format";
import { pdfSimples, type BlocoDoPapel } from "@/lib/contabil/pdfSimples";
import type { LinhaDoInforme } from "./regras";

const documento = (d: string | null) => {
  const n = (d ?? "").replace(/\D/g, "");
  return n.length === 14 ? formatCnpj(n) : n.length === 11 ? formatCpf(n) : "—";
};

const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

export type DadosDoInforme = {
  ano: number;
  empresa: { nome: string; cnpj: string | null };
  socio: { nome: string; documento: string | null };
  meses: LinhaDoInforme[];
  total: LinhaDoInforme;
  emitidoEm: string;
};

export function blocosDoInforme(d: DadosDoInforme): BlocoDoPapel[] {
  return [
    { tipo: "titulo", texto: `Informe de lucros e dividendos — ano-calendário ${d.ano}` },
    {
      tipo: "pares",
      pares: [
        { rotulo: "Fonte pagadora", valor: d.empresa.nome },
        { rotulo: "CNPJ", valor: documento(d.empresa.cnpj) },
        { rotulo: "Beneficiário", valor: d.socio.nome },
        { rotulo: "CPF/CNPJ", valor: documento(d.socio.documento) },
      ],
    },
    {
      tipo: "tabela",
      colunas: ["Mês", "Lucros e dividendos pagos", "Imposto retido na fonte"],
      larguras: [175, 160, 160],
      linhas: [
        ...d.meses.map((l, i) => [MESES[i] ?? l.competencia, formatarReaisDeCentavos(l.valorCentavos), formatarReaisDeCentavos(l.irrfCentavos)]),
        ["Total do ano", formatarReaisDeCentavos(d.total.valorCentavos), formatarReaisDeCentavos(d.total.irrfCentavos)],
      ],
      destaqueNaUltima: true,
    },
    {
      tipo: "paragrafo",
      texto:
        "O imposto retido corresponde à retenção de 10% sobre o total pago no mês por esta empresa ao beneficiário pessoa física acima de R$ 50.000,00, prevista no art. 6º-A da Lei 9.250/1995, incluído pela Lei 15.270/2025. Os valores vêm dos pagamentos registrados pelo escritório de contabilidade.",
    },
  ];
}

export function nomeDoInforme(ano: number, socio: string): string {
  const limpo = socio.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9 ]/g, "").trim().replace(/\s+/g, "-");
  return `informe-lucros-${ano}-${limpo || "socio"}.pdf`;
}

export function pdfDoInforme(d: DadosDoInforme): Promise<Uint8Array> {
  return pdfSimples(blocosDoInforme(d), `Emitido em ${d.emitidoEm}`);
}
