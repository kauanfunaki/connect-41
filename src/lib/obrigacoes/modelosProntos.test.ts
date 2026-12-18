import { describe, expect, it, vi } from "vitest";
import { feriadosNacionais } from "@/lib/datas/feriadosNacionais";
import { datasDaCompetencia, proximasOcorrencias } from "./calendario";
import { textoDaAtividade } from "./geracao";
import { empresaAtende, type EmpresaDaRegra } from "./regra";
import { prazoDaObrigacao } from "@/lib/prazosDaAgendaRegras";
import {
  ATIVIDADES_DO_FECHAMENTO_CONTABIL,
  ATIVIDADES_NO_MAXIMO,
  MODELOS_PRONTOS,
  descricaoDoModeloPronto,
  jaCadastrado,
  modeloPronto,
  modelosProntosDosSetores,
  separarAtividades,
} from "./modelosProntos";

// O motor (./geracao) é do servidor; aqui só a montagem do texto, sem banco.
vi.mock("server-only", () => ({}));

const NACIONAIS = new Set([2026, 2027, 2028].flatMap((a) => feriadosNacionais(a).map((f) => f.data)));

const empresa = (e: Partial<EmpresaDaRegra> = {}): EmpresaDaRegra => ({
  id: "e1",
  taxRegimeKind: "SIMPLES_NACIONAL",
  taxNoMovement: false,
  taxHasEmployees: null,
  colaboradoresAtivos: 0,
  stateCode: "SC",
  city: "Joinville",
  setoresContratados: ["contabil"],
  ...e,
});

describe("o catálogo dos modelos prontos", () => {
  it("cada modelo tem chave única e regra de data válida", () => {
    const ids = MODELOS_PRONTOS.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const m of MODELOS_PRONTOS) {
      expect(m.nome.length).toBeLessThanOrEqual(160);
      expect(m.datas.mesesAposCompetencia).toBeGreaterThanOrEqual(0);
      expect(m.datas.mesesAposCompetencia).toBeLessThanOrEqual(24);
      expect(proximasOcorrencias(m.datas, "2027-01-04", NACIONAIS).length, m.id).toBeGreaterThan(0);
    }
  });

  it("acha pelo id e filtra pelos setores", () => {
    expect(modeloPronto("contabil-fechamento")?.nome).toBe("Fechamento do mês");
    expect(modeloPronto("nao-existe")).toBeNull();
    expect(modeloPronto(undefined)).toBeNull();
    expect(modelosProntosDosSetores(["contabil"]).length).toBeGreaterThan(0);
    expect(modelosProntosDosSetores(["dp"])).toEqual([]);
  });

  it("já cadastrado: mesmo nome no mesmo setor, sem olhar acento nem maiúscula", () => {
    const fechamento = modeloPronto("contabil-fechamento")!;
    expect(jaCadastrado(fechamento, [{ nome: "fechamento  do mes", sectorCode: "contabil" }])).toBe(true);
    expect(jaCadastrado(fechamento, [{ nome: "Fechamento do mês", sectorCode: "bpo" }])).toBe(false);
    expect(jaCadastrado(fechamento, [])).toBe(false);
  });
});

describe("o fechamento do mês do Contábil (FUN-1464)", () => {
  const fechamento = modeloPronto("contabil-fechamento")!;

  it("tem as sete atividades, na ordem da rotina", () => {
    expect(fechamento.atividades).toEqual([
      "Extratos recebidos",
      "NEO: extrato classificado no Contábil Core",
      "Exportado para a Domínio",
      "Importado na Domínio",
      "Conciliado",
      "Balancete revisado",
      "Enviado ao cliente",
    ]);
    expect(ATIVIDADES_DO_FECHAMENTO_CONTABIL).toHaveLength(7);
  });

  it("abre para toda empresa com o Contábil contratado, de qualquer regime", () => {
    expect(fechamento.setor).toBe("contabil");
    expect(empresaAtende(empresa(), fechamento.aplicacao, "contabil")).toBe(true);
    expect(empresaAtende(empresa({ taxRegimeKind: "LUCRO_REAL" }), fechamento.aplicacao, "contabil")).toBe(true);
    expect(empresaAtende(empresa({ taxRegimeKind: null }), fechamento.aplicacao, "contabil")).toBe(true);
    expect(empresaAtende(empresa({ setoresContratados: ["fiscal"] }), fechamento.aplicacao, "contabil")).toBe(false);
  });

  it("uma competência por mês, até o último dia útil do mês seguinte", () => {
    expect(fechamento.datas.periodicidade).toBe("MENSAL");
    // Dezembro de 2026 fecha em 29/01/2027 (31 é domingo, 30 é sábado).
    expect(datasDaCompetencia(fechamento.datas, "2026-12", NACIONAIS)?.dataLegal).toBe("2027-01-29");
    // Janeiro de 2027 fecha em 26/02/2027 (28 é domingo).
    expect(datasDaCompetencia(fechamento.datas, "2027-01", NACIONAIS)?.dataLegal).toBe("2027-02-26");
    // Três competências à frente, a partir de hoje.
    expect(proximasOcorrencias(fechamento.datas, "2027-01-04", NACIONAIS).map((o) => o.competencia)).toEqual(["2026-12", "2027-01", "2027-02"]);
  });

  it("a descrição leva a seção Atividades, e a tarefa gerada a tira do texto e a devolve como checklist", () => {
    const descricao = descricaoDoModeloPronto(fechamento);
    expect(descricao).toContain("Atividades:\n- Extratos recebidos\n");
    const datas = datasDaCompetencia(fechamento.datas, "2026-12", NACIONAIS)!;
    const texto = textoDaAtividade(fechamento.nome, descricao, fechamento.datas.periodicidade, datas);
    expect(texto.title).toBe("Fechamento do mês — 12/2026");
    expect(texto.description).toContain("Vencimento legal: 29/01/2027");
    expect(texto.description).toContain(fechamento.descricao);
    expect(texto.description).not.toContain("Atividades:");
    expect(texto.atividades).toEqual([...ATIVIDADES_DO_FECHAMENTO_CONTABIL]);
  });
});

describe("separarAtividades", () => {
  it("sem a seção, o texto fica como veio e não há checklist", () => {
    expect(separarAtividades(null)).toEqual({ texto: null, atividades: [] });
    expect(separarAtividades("Só um texto.")).toEqual({ texto: "Só um texto.", atividades: [] });
    // O título sem itens embaixo não é seção.
    expect(separarAtividades("Atividades:\nnada aqui")).toEqual({ texto: "Atividades:\nnada aqui", atividades: [] });
  });

  it("lê os itens com -, * ou •, e o texto depois da seção continua", () => {
    const r = separarAtividades("Antes.\r\n\r\natividades\r\n- Um\r\n* Dois \r\n•  Três\r\nDepois.");
    expect(r.atividades).toEqual(["Um", "Dois", "Três"]);
    expect(r.texto).toBe("Antes.\n\nDepois.");
  });

  it("só a seção: o texto fica vazio", () => {
    expect(separarAtividades("Atividades:\n- Um")).toEqual({ texto: null, atividades: ["Um"] });
  });

  it("corta o item longo e a lista comprida", () => {
    const longo = "x".repeat(400);
    const muitos = Array.from({ length: ATIVIDADES_NO_MAXIMO + 5 }, (_, i) => `- Item ${i + 1}`).join("\n");
    expect(separarAtividades(`Atividades:\n- ${longo}`).atividades[0]).toHaveLength(280);
    expect(separarAtividades(`Atividades:\n${muitos}`).atividades).toHaveLength(ATIVIDADES_NO_MAXIMO);
  });
});

describe("as obrigações do ano do Contábil (FUN-1465): os prazos de 2027", () => {
  const datas = (id: string, competencia: string) => {
    const m = modeloPronto(id)!;
    return datasDaCompetencia(m.datas, competencia, NACIONAIS)!;
  };
  const aplica = (id: string, taxRegimeKind: string | null) => empresaAtende(empresa({ taxRegimeKind }), modeloPronto(id)!.aplicacao, "contabil");

  it("todas são do Contábil", () => {
    for (const id of ["contabil-ecd", "contabil-ecf", "contabil-defis", "contabil-irpj-csll-trimestral", "contabil-distribuicao-de-lucros"]) {
      expect(modeloPronto(id)?.setor, id).toBe("contabil");
    }
  });

  it("ECD de 2026: último dia útil de junho de 2027 (quarta, 30/06); Real e Presumido", () => {
    expect(datas("contabil-ecd", "2026-12").dataLegal).toBe("2027-06-30");
    expect(aplica("contabil-ecd", "LUCRO_REAL")).toBe(true);
    expect(aplica("contabil-ecd", "LUCRO_PRESUMIDO")).toBe(true);
    expect(aplica("contabil-ecd", "SIMPLES_NACIONAL")).toBe(false);
    expect(modeloPronto("contabil-ecd")!.descricao).toMatch(/distribuem lucro acima do presumido/);
  });

  it("ECF de 2026: último dia útil de julho de 2027 (31 é sábado: sexta, 30/07); fora do Simples", () => {
    expect(datas("contabil-ecf", "2026-12").dataLegal).toBe("2027-07-30");
    expect(aplica("contabil-ecf", "LUCRO_REAL")).toBe(true);
    expect(aplica("contabil-ecf", "LUCRO_PRESUMIDO")).toBe(true);
    expect(aplica("contabil-ecf", "SIMPLES_NACIONAL")).toBe(false);
    expect(aplica("contabil-ecf", "MEI")).toBe(false);
  });

  it("DEFIS de 2026: 31/03/2027 (quarta); só o Simples Nacional", () => {
    expect(datas("contabil-defis", "2026-12")).toMatchObject({ dataBase: "2027-03-31", dataLegal: "2027-03-31" });
    // Em ano que 31 de março cai no domingo (2030), antecipa para sexta, 29/03.
    expect(datasDaCompetencia(modeloPronto("contabil-defis")!.datas, "2029-12", new Set(feriadosNacionais(2030).map((f) => f.data)))?.dataLegal).toBe("2030-03-29");
    expect(aplica("contabil-defis", "SIMPLES_NACIONAL")).toBe(true);
    expect(aplica("contabil-defis", "MEI")).toBe(false);
    expect(aplica("contabil-defis", "LUCRO_PRESUMIDO")).toBe(false);
  });

  it("IRPJ/CSLL trimestral: o DARF no último dia útil do mês seguinte ao trimestre, em 2027", () => {
    // 4º trimestre de 2026 → janeiro (31 domingo, 30 sábado: 29/01).
    expect(datas("contabil-irpj-csll-trimestral", "2026-12").dataLegal).toBe("2027-01-29");
    // 1º trimestre → abril (30/04, sexta; 1º de maio é sábado).
    expect(datas("contabil-irpj-csll-trimestral", "2027-03").dataLegal).toBe("2027-04-30");
    // 2º trimestre → julho (30/07).
    expect(datas("contabil-irpj-csll-trimestral", "2027-06").dataLegal).toBe("2027-07-30");
    // 3º trimestre → outubro (31 domingo, 30 sábado: 29/10).
    expect(datas("contabil-irpj-csll-trimestral", "2027-09").dataLegal).toBe("2027-10-29");
    // Competência que não fecha trimestre não existe.
    expect(datasDaCompetencia(modeloPronto("contabil-irpj-csll-trimestral")!.datas, "2027-02", NACIONAIS)).toBeNull();
    expect(aplica("contabil-irpj-csll-trimestral", "LUCRO_PRESUMIDO")).toBe(true);
    expect(aplica("contabil-irpj-csll-trimestral", "LUCRO_REAL")).toBe(true);
    expect(aplica("contabil-irpj-csll-trimestral", "SIMPLES_NACIONAL")).toBe(false);
  });

  it("distribuição de lucros de 2026: informe aos sócios até o último dia útil de fevereiro de 2027 (sexta, 26/02)", () => {
    expect(datas("contabil-distribuicao-de-lucros", "2026-12").dataLegal).toBe("2027-02-26");
    expect(modeloPronto("contabil-distribuicao-de-lucros")!.descricao).toMatch(/informe de rendimentos/);
    expect(aplica("contabil-distribuicao-de-lucros", "MEI")).toBe(false);
  });

  it("o feriado oficial conta no último dia útil", () => {
    // Um feriado (municipal, do cadastro) no último dia útil de junho empurra a ECD para o dia útil anterior.
    expect(datasDaCompetencia(modeloPronto("contabil-ecd")!.datas, "2026-12", new Set([...NACIONAIS, "2027-06-30"]))?.dataLegal).toBe("2027-06-29");
  });

  it("a tarefa gerada vai para a Agenda e para o Meu dia pelo caminho das outras obrigações", () => {
    const ecd = modeloPronto("contabil-ecd")!;
    const d = datas("contabil-ecd", "2026-12");
    const p = prazoDaObrigacao(
      { id: "o1", dataLegal: d.dataLegal, prazoInterno: d.prazoInterno, modelo: ecd.nome, setor: ecd.setor, empresa: "Empresa Exemplo", pipelineId: "p1", itemId: "i1" },
      "2027-06-28",
      NACIONAIS
    );
    expect(p).toMatchObject({ tipo: "obrigacao", dia: "2027-06-30", titulo: "ECD", setor: "contabil", href: "/kanban/p1/itens/i1", riscoDeMulta: true });
  });
});
