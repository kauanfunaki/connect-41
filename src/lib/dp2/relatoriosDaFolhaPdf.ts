// Os relatórios da folha em PDF (07/12/2026, funcionalidade-748): o mesmo
// conteúdo da planilha (relatoriosDaFolha.ts) — resumo, analítica, encargos e
// provisões com o acumulado no ano —, cada um começando numa página.
//
// Puro, sem banco.

import { r2 } from "@/lib/rescisao/constantes";
import { resumoPorRubrica, totaisDoRelatorio, type CalculoDoRelatorio } from "./relatoriosDaFolha";
import { pdfDeBlocos, type BlocoDoPdf, type LinhaDoPdf } from "./tabelaPdf";

const NOME_DO_TIPO: Record<string, string> = { PROVENTO: "Provento", DESCONTO: "Desconto", INFORMATIVA: "Informativa" };
const cpfFormatado = (c: string | null) => (c && c.length === 11 ? `${c.slice(0, 3)}.${c.slice(3, 6)}.${c.slice(6, 9)}-${c.slice(9)}` : (c ?? ""));
const soma = (lista: readonly CalculoDoRelatorio[], f: (c: CalculoDoRelatorio) => number) => r2(lista.reduce((s, c) => s + f(c), 0));

/** Os blocos do PDF (separados para o teste conferir o conteúdo sem ler o PDF). */
export function blocosDosRelatorios(titulo: string, calculos: readonly CalculoDoRelatorio[]): BlocoDoPdf[] {
  const pessoas = [...calculos].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  const t = totaisDoRelatorio(pessoas);
  const comAno = t.provisoesNoAno !== null;
  const blocos: BlocoDoPdf[] = [];

  blocos.push({ tipo: "titulo", texto: `Resumo da folha · ${titulo}` });
  blocos.push({
    tipo: "tabela",
    colunas: [
      { titulo: "Código", peso: 1 },
      { titulo: "Rubrica", peso: 5 },
      { titulo: "Tipo", peso: 1.6 },
      { titulo: "Pessoas", peso: 1, direita: true },
      { titulo: "Valor", peso: 1.8, direita: true },
    ],
    linhas: resumoPorRubrica(pessoas).map((l) => ({ celulas: [l.codigo, l.nome, NOME_DO_TIPO[l.tipo] ?? l.tipo, String(l.pessoas), l.valor] })),
  });
  blocos.push({
    tipo: "pares",
    pares: [
      ["Total de proventos", t.proventos],
      ["Total de descontos", t.descontos],
      ["Líquido", t.liquido],
      ["INSS dos empregados", t.inss],
      ["IRRF", t.irrf],
      ["FGTS", t.fgts],
      ["INSS da empresa", t.inssEmpresa],
      ["RAT/FAP", t.rat],
      ["Terceiros", t.terceiros],
      ["Encargos patronais (INSS empresa + RAT + terceiros + FGTS)", t.encargos],
      ["Provisões do mês (férias, 13º e encargos)", t.provisoes],
      ...(comAno ? ([["Provisões acumuladas no ano (jan até o mês)", t.provisoesNoAno]] as [string, number][]) : []),
    ],
  });
  blocos.push({ tipo: "texto", cinza: true, texto: `${pessoas.length} pessoa(s) no cálculo.` });

  blocos.push({ tipo: "quebra" }, { tipo: "titulo", texto: `Folha analítica · ${titulo}` });
  const analitica: LinhaDoPdf[] = [];
  for (const c of pessoas) {
    for (const i of c.itens) {
      analitica.push({ celulas: [c.nome, i.codigo, i.nome, i.referencia, i.tipo === "PROVENTO" ? i.valor : null, i.tipo === "DESCONTO" ? i.valor : null, i.tipo === "INFORMATIVA" ? i.valor : null] });
    }
    analitica.push({ celulas: [`${c.nome} · ${cpfFormatado(c.cpf)}`, null, `Líquido ${c.liquido.toFixed(2).replace(".", ",")} · base INSS ${c.baseInss.toFixed(2).replace(".", ",")} · base IRRF ${c.baseIrrf.toFixed(2).replace(".", ",")}`, null, c.proventos, c.descontos, null], negrito: true });
  }
  analitica.push({ celulas: ["Total da folha", null, null, null, t.proventos, t.descontos, null], negrito: true });
  blocos.push({
    tipo: "tabela",
    colunas: [
      { titulo: "Colaborador", peso: 3.4 },
      { titulo: "Código", peso: 0.9 },
      { titulo: "Rubrica", peso: 4 },
      { titulo: "Referência", peso: 1.3 },
      { titulo: "Provento", peso: 1.4, direita: true },
      { titulo: "Desconto", peso: 1.4, direita: true },
      { titulo: "Informativa", peso: 1.4, direita: true },
    ],
    linhas: analitica,
  });

  blocos.push({ tipo: "quebra" }, { tipo: "titulo", texto: `Relação de encargos · ${titulo}` });
  blocos.push({
    tipo: "tabela",
    colunas: [
      { titulo: "Colaborador", peso: 3.4 },
      { titulo: "Base INSS", peso: 1.3 },
      { titulo: "INSS empregado", peso: 1.3 },
      { titulo: "INSS empresa", peso: 1.3 },
      { titulo: "RAT/FAP", peso: 1.1 },
      { titulo: "Terceiros", peso: 1.1 },
      { titulo: "Base FGTS", peso: 1.3 },
      { titulo: "FGTS", peso: 1.1 },
      { titulo: "Total patronal", peso: 1.3 },
    ],
    linhas: [
      ...pessoas.map((c) => ({ celulas: [c.nome, c.baseInss, c.inss, c.encargos?.inssEmpresa ?? 0, c.encargos?.rat ?? 0, c.encargos?.terceiros ?? 0, c.baseFgts, c.fgts, c.encargos?.total ?? 0] })),
      { celulas: ["Total", soma(pessoas, (c) => c.baseInss), t.inss, t.inssEmpresa, t.rat, t.terceiros, soma(pessoas, (c) => c.baseFgts), t.fgts, t.encargos], negrito: true },
    ],
  });

  blocos.push({ tipo: "quebra" }, { tipo: "titulo", texto: `Provisões de férias e 13º · ${titulo}` });
  const doAno = (c: CalculoDoRelatorio) => c.provisoesNoAno;
  blocos.push({
    tipo: "tabela",
    colunas: [
      { titulo: "Colaborador", peso: 3.4 },
      { titulo: "Férias", peso: 1.1 },
      { titulo: "1/3 férias", peso: 1.1 },
      { titulo: "Enc. férias", peso: 1.1 },
      { titulo: "13º", peso: 1.1 },
      { titulo: "Enc. 13º", peso: 1.1 },
      { titulo: "Total do mês", peso: 1.2 },
      ...(comAno ? [{ titulo: "Férias no ano", peso: 1.2 }, { titulo: "13º no ano", peso: 1.2 }, { titulo: "Acumulado no ano", peso: 1.3 }] : []),
    ],
    linhas: [
      ...pessoas.map((c) => {
        const p = c.provisoes;
        const a = doAno(c);
        return {
          celulas: [
            c.nome, p?.ferias ?? 0, p?.tercoFerias ?? 0, p?.encargosFerias ?? 0, p?.decimo ?? 0, p?.encargosDecimo ?? 0, p?.total ?? 0,
            ...(comAno ? [a ? r2(a.ferias + a.tercoFerias + a.encargosFerias) : 0, a ? r2(a.decimo + a.encargosDecimo) : 0, a?.total ?? 0] : []),
          ],
        };
      }),
      {
        celulas: [
          "Total",
          soma(pessoas, (c) => c.provisoes?.ferias ?? 0),
          soma(pessoas, (c) => c.provisoes?.tercoFerias ?? 0),
          soma(pessoas, (c) => c.provisoes?.encargosFerias ?? 0),
          soma(pessoas, (c) => c.provisoes?.decimo ?? 0),
          soma(pessoas, (c) => c.provisoes?.encargosDecimo ?? 0),
          t.provisoes,
          ...(comAno
            ? [
                soma(pessoas, (c) => (doAno(c) ? doAno(c)!.ferias + doAno(c)!.tercoFerias + doAno(c)!.encargosFerias : 0)),
                soma(pessoas, (c) => (doAno(c) ? doAno(c)!.decimo + doAno(c)!.encargosDecimo : 0)),
                t.provisoesNoAno,
              ]
            : []),
        ],
        negrito: true,
      },
    ],
  });
  if (comAno) blocos.push({ tipo: "texto", cinza: true, texto: "Acumulado no ano: a soma das provisões das folhas mensais da empresa de janeiro até esta competência, sem as baixas de férias gozadas e do 13º pago." });
  return blocos;
}

export function pdfDosRelatorios(titulo: string, calculos: readonly CalculoDoRelatorio[]): Promise<Uint8Array> {
  return pdfDeBlocos(blocosDosRelatorios(titulo, calculos), { paisagem: true, rodape: titulo });
}
