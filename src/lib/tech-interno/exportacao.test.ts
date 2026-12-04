import { describe, expect, it } from "vitest";
import { COLUNAS_DA_EXPORTACAO, csvDaExportacao, linhasDaExportacao, nomeDoArquivo, type ItemParaExportar } from "./exportacao";
import { PDFDocument } from "pdf-lib";
import { destaquesDoPdf, gruposDaLista, sistemaQueMaisEntregou, textoParaPdf, pdfDoResumo, vencidosDoPeriodo, type DadosDoPdf } from "./resumoEmPdf";

// O Exportar do Controle interno (02/12/2026, melhoria-956): a lista filtrada
// em CSV e Excel e o resumo em PDF.

const item = (extra: Partial<ItemParaExportar> = {}): ItemParaExportar => ({
  number: 12, type: "IMPROVEMENT", title: "Busca por CNPJ", priority: 2, status: "DONE", size: "M", sistema: "Connect",
  assignee: { name: "Ana" }, createdAt: new Date("2026-11-03T02:00:00Z"), dueDate: new Date("2026-11-20T00:00:00Z"),
  completedAt: new Date("2026-12-01T01:30:00Z"), prUrl: "https://github.com/org/repo/pull/7", commitSha: "abcdef1234567", link: "https://app.example.test/controle-interno/mel-12", ...extra,
});

describe("linhasDaExportacao", () => {
  it("uma linha por item, na ordem das colunas, com as datas no dia de São Paulo", () => {
    expect(COLUNAS_DA_EXPORTACAO.map((c) => c.nome)).toEqual(["Id", "Título", "Tipo", "Prioridade", "Situação", "Sistema", "Responsável", "Tamanho", "Aberto em", "Prazo", "Concluído em", "PR", "Commit", "Link"]);
    expect(linhasDaExportacao([item()])).toEqual([[
      "MEL-12", "Busca por CNPJ", "Melhoria", "Alta", "Concluído", "Connect", "Ana", "Médio (M)",
      // 03/11 às 02h UTC ainda é 02/11 em São Paulo; o mesmo na conclusão.
      "2026-11-02", "2026-11-20", "2026-11-30", "https://github.com/org/repo/pull/7", "abcdef1", "https://app.example.test/controle-interno/mel-12",
    ]]);
  });

  it("o que falta vai vazio, e sem responsável diz isso", () => {
    const [l] = linhasDaExportacao([item({ assignee: null, size: null, dueDate: null, completedAt: null, prUrl: null, commitSha: null, status: "PENDING" })]);
    expect([l[6], l[7], l[9], l[10], l[11], l[12]]).toEqual(["Sem responsável", null, null, null, null, null]);
  });
});

describe("csvDaExportacao", () => {
  it("BOM, ponto e vírgula, CRLF, data dd/mm/aaaa e aspas só quando precisa", () => {
    const csv = csvDaExportacao(COLUNAS_DA_EXPORTACAO, linhasDaExportacao([item({ title: "Erro; \"grave\"" })]));
    expect(csv.startsWith("﻿Id;Título;Tipo;")).toBe(true);
    const [, linha] = csv.slice(1).split("\r\n");
    expect(linha).toBe('MEL-12;"Erro; ""grave""";Melhoria;Alta;Concluído;Connect;Ana;Médio (M);02/11/2026;20/11/2026;30/11/2026;https://github.com/org/repo/pull/7;abcdef1;https://app.example.test/controle-interno/mel-12');
  });

  it("título que começa com fórmula não vira fórmula", () => {
    const csv = csvDaExportacao(COLUNAS_DA_EXPORTACAO, linhasDaExportacao([item({ title: "=HYPERLINK(\"x\")" }), item({ title: "-1 no total" })]));
    const [, a, b] = csv.slice(1).split("\r\n");
    expect(a.split(";")[1]).toBe(`"'=HYPERLINK(""x"")"`);
    expect(b.split(";")[1]).toBe("'-1 no total");
  });

  it("sem itens, só o cabeçalho", () => {
    expect(csvDaExportacao(COLUNAS_DA_EXPORTACAO, []).slice(1).split("\r\n")).toHaveLength(1);
  });

  it("o nome do arquivo leva o dia de São Paulo", () => {
    expect(nomeDoArquivo(new Date("2026-12-03T01:00:00Z"))).toBe("controle-interno-2026-12-02");
  });
});

// O PDF do resumo como painel (04/12/2026, MEL-1052): uma página para a
// diretoria, uma para o time e a lista enxuta.
describe("o PDF do resumo", () => {
  const quando = new Date("2026-12-01T15:00:00Z");
  const base = { number: 12, title: "Busca por CNPJ", type: "IMPROVEMENT" as const, priority: 1, systemName: "Connect", assigneeName: "Ana", dueDate: null, prUrl: null, createdAt: quando };
  const numeros = { pontos: 3, entregas: 5, validadas: 4, semTamanho: 0, cicloMedianoDias: 2, cicloDoTimeDias: null, voltasDaValidacao: 0, retrabalho: 0, chamados: 10, chamadosNoPrazo: 9, chamadosReabertos: 0 };
  const dados: DadosDoPdf = {
    periodo: "semana", nomeDoPeriodo: "Semana de 30/11 a 06/12/2026", pessoa: null, geradoEm: quando, hoje: "2026-12-04",
    numeros,
    anterior: { nome: "Semana de 23/11 a 29/11/2026", numeros: { ...numeros, entregas: 3, cicloMedianoDias: 3.5 } },
    fluxo: { pendentes: 1, emAndamento: 1, emValidacao: 0, parados: 0, validacaoMaisAntigaDias: null, semTamanho: 0, semTamanhoComecados: 0, emAndamentoPorPessoa: new Map([["ana", 1]]) },
    porPessoa: [{ userId: "ana", nome: "Ana", entregas: 5, validadas: 4, pontos: 3, semTamanho: 0, cicloMedianoDias: 2, voltasDaValidacao: 0, retrabalho: 0, chamados: 10, chamadosNoPrazo: 9, chamadosReabertos: 0 }],
    resumo: {
      concluidos: [
        { ...base, id: "a", status: "DONE", em: quando, prUrl: "https://github.com/org/repo/pull/7" },
        { ...base, id: "a2", number: 14, status: "DONE", em: quando },
        { ...base, id: "a3", number: 15, status: "DONE", em: quando, systemName: "Hub" },
      ],
      emAndamento: [{ ...base, id: "b", number: 13, status: "VALIDATION", mexidoNoPeriodo: true, dueDate: "2026-12-01", title: "Anexo do chamado" }],
      planejados: [{ ...base, id: "c", number: 16, status: "PENDING", entrouNoPeriodo: true, prazoNoPeriodo: true, dueDate: "2026-12-03" }],
      cancelados: [],
    },
    ritmo: [
      { primeiroDia: "2026-11-30", ultimoDia: "2026-11-30", rotulo: "seg 30", descricao: "segunda", concluidos: 2, entradas: 1, contemHoje: false },
      { primeiroDia: "2026-12-01", ultimoDia: "2026-12-01", rotulo: "ter 01", descricao: "terça", concluidos: 3, entradas: 0, contemHoje: true },
    ],
  };

  it("página da diretoria: três números comparados com o período anterior", () => {
    const { numeros: n } = destaquesDoPdf(dados);
    expect(n).toEqual([
      { rotulo: "Entregas", valor: "5", detalhe: "2 a mais que a semana anterior", tom: "bom" },
      { rotulo: "Tempo de entrega", valor: "2 dias", detalhe: "era 3,5 dias na semana anterior", tom: "bom" },
      { rotulo: "Chamados no prazo", valor: "90%", detalhe: "9 de 10 chamados", tom: "bom" },
    ]);
    const semAnterior = destaquesDoPdf({ ...dados, anterior: null }).numeros;
    expect(semAnterior[0]).toMatchObject({ detalhe: "4 validadas", tom: "neutro" });
    expect(semAnterior[1]).toMatchObject({ detalhe: "mediana, do Em andamento ao Concluído", tom: "neutro" });
  });

  it("as três frases saem dos números, por regra fixa", () => {
    expect(destaquesDoPdf(dados).frases).toEqual([
      { texto: "Entregamos 5 itens, 2 a mais que a semana anterior; 2 deles no Connect.", tom: "bom" },
      { texto: "Do começo à entrega, um item leva 2 dias; na semana anterior eram 3,5 dias.", tom: "bom" },
      { texto: "2 itens passaram do prazo; o mais antigo há 3 dias (Anexo do chamado).", tom: "ruim" },
    ]);
    const parado = destaquesDoPdf({ ...dados, numeros: { ...numeros, entregas: 0, cicloMedianoDias: null }, resumo: { ...dados.resumo, concluidos: [], emAndamento: [], planejados: [] } }).frases;
    expect(parado.map((f) => f.texto)).toEqual([
      "Nenhum item foi entregue neste período.",
      "Sem ciclo medido: nenhum item passou do Em andamento ao Concluído no período.",
      "Nenhum item do período está com o prazo vencido.",
    ]);
  });

  it("o sistema que mais entregou e os vencidos do período", () => {
    expect(sistemaQueMaisEntregou(dados.resumo)).toEqual({ nome: "Connect", concluidos: 2 });
    expect(vencidosDoPeriodo(dados.resumo, "2026-12-04").map((i) => i.id)).toEqual(["b", "c"]);
    expect(vencidosDoPeriodo(dados.resumo, "2026-12-01")).toEqual([]);
  });

  it("a lista enxuta: id, título, situação, responsável e data, nos quatro grupos", () => {
    const grupos = gruposDaLista(dados.resumo);
    expect(grupos.map((g) => [g.titulo, g.quantos, g.data])).toEqual([
      ["Concluídos no período", 3, "concluído em"], ["Em andamento agora", 1, "prazo"], ["Planejados", 1, "prazo"], ["Cancelados no período", 0, "cancelado em"],
    ]);
    expect(grupos[0].linhas[0]).toEqual({ id: "MEL-12", titulo: "Busca por CNPJ", situacao: "DONE", responsavel: "Ana", data: "01/12/2026" });
    expect(grupos[1].linhas[0]).toMatchObject({ id: "MEL-13", situacao: "VALIDATION", data: "01/12/2026" });
  });

  it("o texto troca o que a fonte padrão não desenha", () => {
    expect(textoParaPdf("“a” — b… →")).toBe('"a" - b... ');
  });

  it("o PDF sai deitado, com as páginas da diretoria, do time e da lista; a lista longa continua na página seguinte", async () => {
    const paginas = async (d: DadosDoPdf) => (await PDFDocument.load(await pdfDoResumo(d))).getPages();
    const tres = await paginas(dados);
    expect(tres).toHaveLength(3);
    expect(tres[0].getSize()).toEqual({ width: 841.89, height: 595.28 });
    const muitos = Array.from({ length: 60 }, (_, i) => ({ ...dados.resumo.concluidos[0], id: `x${i}`, number: 100 + i, title: `Item ${i} com um título bem comprido para cortar na coluna do título da tabela do PDF` }));
    expect((await paginas({ ...dados, resumo: { ...dados.resumo, concluidos: muitos } })).length).toBeGreaterThan(3);
    // Com uma pessoa, a página 2 é a dela, com o GitHub; no dia, sem o gráfico.
    expect(await paginas({ ...dados, pessoa: "Ana", github: { login: "ana-dev", diasComAtividade: 3, COMMIT: 10, PULL_REQUEST: 2, REVIEW: 1 }, periodo: "dia", ritmo: null })).toHaveLength(3);
  });
});
