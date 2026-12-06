import { describe, expect, it } from "vitest";
import { abaDoExecutar, etapasDoMes, hrefDoExecutar, hrefDoProgresso, mesPorExtenso, situacaoDaCobertura, totalDoMes, type CoberturaDoMes } from "./progresso";

// O Progresso do mês e os endereços do Executar (04/12/2026, MIG-1056, fase 2).

const registro = (over: Partial<NonNullable<CoberturaDoMes["registro"]>> = {}): NonNullable<CoberturaDoMes["registro"]> => ({ estado: "ok", abandonada: false, cte_total: 12480, nfe_total: 3215, apurado_em: "2026-12-03T17:20:00+00:00", ...over });

describe("o total do mês", () => {
  it("a cobertura apurada vira o semáforo do motor, com as contagens dele", () => {
    const t = totalDoMes("2026-11", { registro: registro(), semaforo: "verde" }, 2);
    expect(t.titulo).toBe("Documentos de novembro de 2026");
    expect(t.situacao).toEqual({ tom: "sucesso", texto: "Coberta" });
    expect(t.documentos).toBe("12.480 CT-e de saída · 3.215 NF-e de entrada");
    expect(t.erros).toBe(2);
    expect(t.apuradaEm).toMatch(/03\/12\/2026/);
  });
  it("não apurada, apurando, abandonada e com erro dizem isso, sem número inventado", () => {
    expect(totalDoMes("2026-11", { registro: null, semaforo: null }, null)).toMatchObject({ situacao: { tom: "neutro", texto: "Não apurada" }, documentos: null, apuradaEm: null, erros: null });
    expect(situacaoDaCobertura({ registro: registro({ estado: "apurando" }), semaforo: null }).texto).toBe("Apurando");
    expect(situacaoDaCobertura({ registro: registro({ estado: "apurando", abandonada: true }), semaforo: null }).tom).toBe("atencao");
    expect(situacaoDaCobertura({ registro: registro({ estado: "erro" }), semaforo: "verde" }).tom).toBe("perigo");
    expect(situacaoDaCobertura({ registro: registro(), semaforo: "vermelho" })).toEqual({ tom: "perigo", texto: "Incompleta" });
    expect(totalDoMes("2026-11", { registro: registro({ cte_total: null, nfe_total: 7 }), semaforo: "amarelo" }, 0).documentos).toBe("7 NF-e de entrada");
  });
  it("o mês por extenso só para AAAA-MM", () => {
    expect(mesPorExtenso("2026-03")).toBe("março de 2026");
    expect(mesPorExtenso("2026")).toBe("2026");
  });
});

describe("as etapas do mês", () => {
  it("só entram as etapas que têm entrada, na ordem do trabalho", () => {
    expect(etapasDoMes({}).map((e) => e.chave)).toEqual([]);
    const todas = etapasDoMes({
      entrega: { arquivo: null, href: null },
      documentos: { cobertura: null, escriturados: 4, acervoSemItens: 0, href: null },
      sped: { geracao: null, revisaoAtual: 3, arquivo: null, href: "/x" },
      apuracao: { documentos: 4, pendencias: 0, recolher: "87809.58", href: null },
      classificacao: { aDecidir: 37, decididos: 375, href: "/c" },
    });
    expect(todas.map((e) => e.rotulo)).toEqual(["Documentos", "Classificação", "Apuração", "SPED", "Entrega"]);
    expect(todas[1]).toMatchObject({ situacao: { tom: "atencao", texto: "37 a decidir" }, detalhe: "375 decididos", href: "/c" });
    expect(todas[2].situacao).toEqual({ tom: "sucesso", texto: "Sem pendências" });
    expect(todas[2].detalhe).toMatch(/^R\$\s?87\.809,58 de ICMS a recolher$/);
    expect(todas[3]).toMatchObject({ situacao: { tom: "neutro", texto: "Não gerado" }, href: "/x" });
    expect(todas[4].situacao.texto).toBe("Não entregue");
  });
  it("Documentos: com o motor, a cobertura; sem ele, a escrituração do Connect", () => {
    const [comMotor] = etapasDoMes({ documentos: { cobertura: { registro: registro(), semaforo: "amarelo" }, escriturados: 1, acervoSemItens: 0, href: null } });
    expect(comMotor).toMatchObject({ situacao: { tom: "atencao", texto: "Conferir" }, detalhe: "12.480 CT-e de saída · 3.215 NF-e de entrada" });
    const [semMotor] = etapasDoMes({ documentos: { cobertura: null, escriturados: 10, acervoSemItens: 3, href: null } });
    expect(semMotor).toMatchObject({ situacao: { tom: "atencao", texto: "10 na escrituração" }, detalhe: "3 do acervo sem itens" });
    const [vazio] = etapasDoMes({ documentos: { cobertura: null, escriturados: 0, acervoSemItens: 0, href: null } });
    expect(vazio.situacao.texto).toBe("Nenhum documento");
  });
  it("Classificação e Apuração sem nada no mês ficam neutras", () => {
    const [c, a] = etapasDoMes({ classificacao: { aDecidir: 0, decididos: 0, href: null }, apuracao: { documentos: 0, pendencias: 0, recolher: null, href: null } });
    expect(c.situacao).toEqual({ tom: "neutro", texto: "Sem produtos" });
    expect(a.situacao).toEqual({ tom: "neutro", texto: "Sem documentos" });
    const [pendente] = etapasDoMes({ apuracao: { documentos: 2, pendencias: 1, recolher: null, href: null } });
    expect(pendente).toMatchObject({ situacao: { tom: "atencao", texto: "1 pendência" }, detalhe: "ICMS a recolher ainda incompleto" });
  });
  it("SPED: a geração da fila do Connect vale primeiro; desatualizada quando a revisão mudou; sem ela, o arquivo vigente do motor", () => {
    const geracao = { estado: "CONCLUIDA" as const, rotuloDoEstado: "Feita", revisao: 3, concluidaEm: "2026-12-04T17:27:00+00:00", motivo: null };
    expect(etapasDoMes({ sped: { geracao, revisaoAtual: 3, arquivo: null, href: null } })[0].situacao).toEqual({ tom: "sucesso", texto: "Gerado" });
    expect(etapasDoMes({ sped: { geracao, revisaoAtual: 4, arquivo: null, href: null } })[0]).toMatchObject({ situacao: { tom: "atencao", texto: "Desatualizado" }, detalhe: "Os dados mudaram depois da revisão 3" });
    expect(etapasDoMes({ sped: { geracao: { ...geracao, estado: "EM_EXECUCAO", rotuloDoEstado: "Executando" }, revisaoAtual: 3, arquivo: null, href: null } })[0].situacao).toEqual({ tom: "marca", texto: "Executando" });
    expect(etapasDoMes({ sped: { geracao: { ...geracao, estado: "PRECISA_DE_GENTE", motivo: "Sem IE" }, revisaoAtual: 3, arquivo: null, href: null } })[0]).toMatchObject({ situacao: { tom: "atencao" }, detalhe: "Sem IE" });
    const arquivo = { id: 282, entrega: { estado: "nao_registrada" as const }, validacao: { estado: "ok" as const, erros: 0 } };
    expect(etapasDoMes({ sped: { geracao: null, revisaoAtual: 3, arquivo, href: null } })[0]).toMatchObject({ situacao: { tom: "sucesso", texto: "#282 vigente" }, detalhe: "Pré-validação aprovada" });
    expect(etapasDoMes({ sped: { geracao: { ...geracao, estado: "CANCELADA" }, revisaoAtual: 3, arquivo, href: null } })[0].situacao.texto).toBe("#282 vigente");
  });
  it("Entrega: o registro do arquivo vigente no motor", () => {
    const arquivo = (entrega: object) => ({ id: 282, entrega: { estado: "nao_registrada" as const, ...entrega }, validacao: { estado: "nao_validado" as const } });
    expect(etapasDoMes({ entrega: { arquivo: arquivo({ estado: "registrada", tipo: "original", data_entrega: "2026-12-10" }), href: null } })[0]).toMatchObject({ situacao: { tom: "sucesso", texto: "Entregue" }, detalhe: "Original em 10/12/2026" });
    expect(etapasDoMes({ entrega: { arquivo: arquivo({}), href: null } })[0]).toMatchObject({ situacao: { tom: "neutro", texto: "Não entregue" }, detalhe: "SPED #282 vigente" });
  });
});

describe("o Executar", () => {
  it("a Fila é a aba padrão e não vai na URL", () => {
    expect(abaDoExecutar(undefined)).toBe("fila");
    expect(abaDoExecutar("qualquer")).toBe("fila");
    expect(abaDoExecutar(["erros"])).toBe("erros");
    expect(hrefDoExecutar({ empresa: "e1", competencia: "2026-11" })).toBe("/sped-fiscal/executar?empresa=e1&competencia=2026-11");
    expect(hrefDoExecutar({ empresa: "e1", competencia: "2026-11" }, "execucoes", { execucao: 12, cursor: undefined })).toBe("/sped-fiscal/executar?empresa=e1&competencia=2026-11&aba=execucoes&execucao=12");
    expect(hrefDoExecutar({})).toBe("/sped-fiscal/executar");
  });
});

// O Progresso é também a Cobertura e as Questões fiscais do mês (06/12/2026, MEL-1132, seções 5 e 7 A).
describe("o Progresso com as questões do mês", () => {
  const arquivo = (estado: "nao_registrada" | "registrada") => ({ id: 282, entrega: { estado, tipo: "original", data_entrega: "2026-12-10" }, validacao: { estado: "ok" as const, erros: 0 } });
  it("a questão aberta que trava a entrega vira a situação da etapa Entrega", () => {
    expect(etapasDoMes({ entrega: { arquivo: arquivo("nao_registrada"), href: null, questoesQueTravam: 1 } })[0]).toMatchObject({ situacao: { tom: "perigo", texto: "1 questão trava" }, detalhe: "SPED #282 vigente" });
    expect(etapasDoMes({ entrega: { arquivo: null, href: null, questoesQueTravam: 2 } })[0].situacao).toEqual({ tom: "perigo", texto: "2 questões travam" });
  });
  it("depois de entregue, a questão fica no detalhe, sem desdizer a entrega", () => {
    expect(etapasDoMes({ entrega: { arquivo: arquivo("registrada"), href: null, questoesQueTravam: 1 } })[0]).toMatchObject({ situacao: { tom: "sucesso", texto: "Entregue" }, detalhe: "Original em 10/12/2026 · 1 questão trava" });
  });
  it("sem questão que trava, a Entrega fica como era", () => {
    expect(etapasDoMes({ entrega: { arquivo: null, href: null, questoesQueTravam: 0 } })[0].situacao).toEqual({ tom: "neutro", texto: "Não entregue" });
  });
  it("o endereço do Progresso leva a empresa e a competência", () => {
    expect(hrefDoProgresso({ empresa: "c1", competencia: "2026-11" })).toBe("/sped-fiscal/motor?empresa=c1&competencia=2026-11");
    expect(hrefDoProgresso({ empresa: null, competencia: "2026-11" })).toBe("/sped-fiscal/motor?competencia=2026-11");
    expect(hrefDoProgresso({})).toBe("/sped-fiscal/motor");
  });
});
