import { describe, expect, it } from "vitest";
import { competenciasDoAno, estadoDaCompetencia, nomeNoLote, resumoDoLote, situacaoDoMes, type MesDoAno } from "./lote";

const linha = { dataKey: "2026-01-05", debito: "504", credito: "523", centavos: 100, codigoHistorico: "132", complemento: "05/01/2026", codigoFilial: "" };

describe("lote do ano", () => {
  it("tem as doze competências do ano", () => {
    expect(competenciasDoAno(2026)).toEqual(["2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"]);
  });

  it("põe cada arquivo na pasta do mês, com o nome da exportação avulsa", () => {
    expect(nomeNoLote("saidas", "12345678000190", "2026-01", "xlsx")).toBe("2026-01/lancamentos_saidas_12345678000190_2026-01.xlsx");
  });

  it("resume o que saiu, o que ficou pendente e o erro", () => {
    expect(resumoDoLote([{ competencia: "2026-01", passos: [
      { passo: "nfe", linhas: [linha], pendencias: 0 },
      { passo: "cte", linhas: [linha], pendencias: 2 },
      { passo: "nfse", linhas: [], pendencias: 1 },
      { passo: "saidas", linhas: [], pendencias: 0 },
      { passo: "pagamentos", linhas: [], pendencias: 0, erro: "falhou; de novo" },
    ] }])).toBe([
      "competencia;passo;situacao;lancamentos;pendencias;detalhe",
      "2026-01;Entradas NF-e;gerado;1;0;",
      "2026-01;Entradas CT-e;gerado com pendências;1;2;",
      "2026-01;Entradas NFS-e;só pendências;0;1;",
      "2026-01;Saídas;sem lançamentos;0;0;",
      "2026-01;Pagamentos sem nota;ERRO;0;0;falhou  de novo",
    ].join("\r\n") + "\r\n");
  });
});

// "O ano" (MIG-1085, desenho B).
const mes = (o: Partial<MesDoAno>): MesDoAno => ({ competencia: "2026-10", estado: "fechado", entradas: 10, jaNaDominio: 4, vaoSubir: 6, naoSobem: 0, fornecedoresSemRegra: 0, semNota: 2, diasDeSaida: 20, conferivel: true, ...o });

describe("o ano", () => {
  it("o mês sem rede contra a duplicidade fica fora do ZIP", () => {
    expect(situacaoDoMes(mes({ conferivel: false }))).toEqual({ tom: "perigo", frase: "sem o SPED da Domínio — pode duplicar", foraDoZip: true });
    expect(situacaoDoMes(mes({ conferivel: false, vaoSubir: 0 })).foraDoZip).toBe(false);
  });

  it("diz o que falta, o mês aberto, o por vir e o que pode baixar", () => {
    expect(situacaoDoMes(mes({ fornecedoresSemRegra: 4 })).frase).toBe("4 fornecedores sem regra");
    expect(situacaoDoMes(mes({ fornecedoresSemRegra: 1 })).frase).toBe("1 fornecedor sem regra");
    expect(situacaoDoMes(mes({ estado: "aberto" })).frase).toBe("mês aberto");
    expect(situacaoDoMes(mes({ estado: "futuro" })).frase).toBe("mês por vir");
    expect(situacaoDoMes(mes({ vaoSubir: 0, semNota: 0, diasDeSaida: 0 })).frase).toBe("sem lançamentos");
    expect(situacaoDoMes(mes({}))).toEqual({ tom: "sucesso", frase: "pode baixar", foraDoZip: false });
  });

  it("o estado da competência pelo mês de hoje", () => {
    expect([estadoDaCompetencia("2026-11", "2026-12"), estadoDaCompetencia("2026-12", "2026-12"), estadoDaCompetencia("2027-01", "2026-12")]).toEqual(["fechado", "aberto", "futuro"]);
  });

  it("o resumo diz que as entradas retidas ficaram fora do ZIP", () => {
    const r = resumoDoLote([{ competencia: "2026-10", passos: [{ passo: "nfe", linhas: [linha], pendencias: 0, retida: "pode duplicar" }, { passo: "cte", linhas: [], pendencias: 0, retida: "pode duplicar" }] }]);
    expect(r).toContain("2026-10;Entradas NF-e;fora do ZIP;1;0;pode duplicar");
    expect(r).toContain("2026-10;Entradas CT-e;sem lançamentos;0;0;");
  });
});
