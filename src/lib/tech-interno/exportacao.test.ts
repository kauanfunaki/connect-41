import { describe, expect, it } from "vitest";
import { COLUNAS_DA_EXPORTACAO, csvDaExportacao, linhasDaExportacao, nomeDoArquivo, type ItemParaExportar } from "./exportacao";
import { linhasDoPdf, textoParaPdf, pdfDoResumo, type DadosDoPdf } from "./resumoEmPdf";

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

describe("o PDF do resumo", () => {
  const quando = new Date("2026-12-01T15:00:00Z");
  const base = { number: 12, title: "Busca por CNPJ", type: "IMPROVEMENT" as const, priority: 1, systemName: "Connect", assigneeName: "Ana", dueDate: null, prUrl: null, createdAt: quando };
  const dados: DadosDoPdf = {
    periodo: "Semana de 30/11 a 06/12/2026", pessoa: null, geradoEm: quando,
    numeros: { pontos: 3, entregas: 1, validadas: 1, semTamanho: 0, cicloMedianoDias: 2, cicloDoTimeDias: null, voltasDaValidacao: 0, retrabalho: 0, chamados: 0, chamadosNoPrazo: 0, chamadosReabertos: 0 },
    fluxo: { pendentes: 1, emAndamento: 1, emValidacao: 0, parados: 0, validacaoMaisAntigaDias: null, semTamanho: 0, semTamanhoComecados: 0, emAndamentoPorPessoa: new Map() },
    porPessoa: [{ userId: "ana", nome: "Ana", entregas: 1, validadas: 1, pontos: 3, semTamanho: 0, cicloMedianoDias: 2, voltasDaValidacao: 0, retrabalho: 0, chamados: 0, chamadosNoPrazo: 0, chamadosReabertos: 0 }],
    resumo: {
      concluidos: [{ ...base, id: "a", status: "DONE", em: quando, prUrl: "https://github.com/org/repo/pull/7" }],
      emAndamento: [{ ...base, id: "b", number: 13, status: "VALIDATION", mexidoNoPeriodo: true, dueDate: "2026-12-10" }],
      planejados: [], cancelados: [],
    },
  };

  it("os números, o fluxo, a tabela por pessoa e as quatro listas", () => {
    const textos = linhasDoPdf(dados).map((l) => `${l.estilo}: ${l.texto}`);
    expect(textos).toContain("subtitulo: Semana de 30/11 a 06/12/2026 · Todas as pessoas");
    expect(textos).toContain("texto: Pontos entregues: 3 (1 concluído · 1 validado)");
    expect(textos).toContain("texto: Em validação: 0 (nada esperando)");
    expect(textos).toContain("item: Ana: 3 pts · 1 de 1 validados · ciclo 2 dias · 0 voltas · 0 de retrabalho · chamados no prazo —");
    expect(textos).toContain("item: MEL-12 · Busca por CNPJ — Ana, em 01/12/2026 · PR https://github.com/org/repo/pull/7");
    expect(textos).toContain("item: MEL-13 · Busca por CNPJ — Ana · Em validação · prazo 10/12/2026");
    expect(textos).toContain("secao: Planejados (0)");
    expect(textos.some((t) => t.startsWith("secao: GitHub"))).toBe(false);
  });

  it("com uma pessoa: sem a tabela por pessoa, com o GitHub dela (ou o aviso)", () => {
    const comGithub = linhasDoPdf({ ...dados, pessoa: "Ana", github: { login: "ana-dev", diasComAtividade: 3, COMMIT: 10, PULL_REQUEST: 2, REVIEW: 1 } }).map((l) => l.texto);
    expect(comGithub).not.toContain("Por pessoa");
    expect(comGithub).toContain("ana-dev · 3 dias com atividade");
    expect(comGithub).toContain("Commits: 10 · Pull requests: 2 · Revisões: 1");
    expect(linhasDoPdf({ ...dados, pessoa: "Ana", github: null }).map((l) => l.texto)).toContain("Sem conta GitHub vinculada, ou o GitHub não está conectado.");
  });

  it("o texto troca o que a fonte padrão não desenha, e o PDF sai", async () => {
    expect(textoParaPdf("“a” — b… →")).toBe('"a" - b... ');
    const bytes = await pdfDoResumo(dados);
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
  });
});
