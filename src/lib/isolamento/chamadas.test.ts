import { describe, expect, it } from "vitest";
import { alvosDaEntrada, argumentosDaAction, modeloPeloCaminho, objetoDaEntrada, modeloPeloNome, parametrosDoCaminho, valorDeCampo } from "./chamadas";
import { idsPedidos, procurarVazamento, textoDaResposta } from "./oraculo";
import type { EntradaDoInventario } from "./inventario";

// As peças puras da bateria de isolamento (TES-1028): o nome diz a tabela, a
// rodada mista põe o registro "dono" do próprio escritório e a chave do outro, e
// o oráculo acha o texto marcado ou o id do outro na resposta.

const MODELOS = new Set(["Company", "Person", "Cargo", "User", "PipelineItem", "PipelineStage", "Handoff", "Vaga", "TechInternalItem", "BenefitCatalog"]);
// Montados na hora: identificador literal em teste barra o PR no GitGuardian.
const uuid = (c: string) => [c.repeat(8), c.repeat(4), c.repeat(4), c.repeat(4), c.repeat(12)].join("-");
const DO_B = new Map([["Company", uuid("b")], ["Person", uuid("c")], ["Cargo", uuid("d")], ["User", uuid("e")], ["Handoff", uuid("f")]]);
const DO_A = new Map([["Company", uuid("1")], ["Person", uuid("2")], ["Cargo", uuid("3")], ["User", uuid("4")], ["Handoff", uuid("5")]]);

const entrada = (p: Partial<EntradaDoInventario>): EntradaDoInventario => ({
  chave: "x#y", tipo: "action", arquivo: "src/app/(app)/pessoas/actions.ts", exportado: "y", segmentos: [], parametros: [], campos: [], ids: [], ...p,
});

describe("o nome diz a tabela", () => {
  it("pelo nome do campo, em inglês e em português", () => {
    expect(modeloPeloNome("companyId", MODELOS)).toBe("Company");
    expect(modeloPeloNome("currentCompanyId", MODELOS)).toBe("Company");
    expect(modeloPeloNome("empresaId", MODELOS)).toBe("Company");
    expect(modeloPeloNome("responsibleUserId", MODELOS)).toBe("User");
    expect(modeloPeloNome("pipelineItemId", MODELOS)).toBe("PipelineItem");
    expect(modeloPeloNome("benefitId", MODELOS)).toBe("BenefitCatalog");
    expect(modeloPeloNome("id", MODELOS)).toBeNull();
  });

  it("o id genérico pela pasta da tela", () => {
    expect(modeloPeloCaminho("src/app/(app)/transferencias/actions.ts", MODELOS)).toBe("Handoff");
    expect(modeloPeloCaminho("src/app/(app)/empresas/[id]/page.tsx", MODELOS)).toBe("Company");
    expect(modeloPeloCaminho("src/app/(app)/controle-interno/actions.ts", MODELOS)).toBe("TechInternalItem");
  });

  it("sem palpite, a entrada roda para cada tabela principal com id", () => {
    const alvos = alvosDaEntrada(entrada({ arquivo: "src/app/(app)/foco-actions.ts" }), MODELOS, DO_B).map((a) => a.modelo);
    expect(alvos).toEqual(expect.arrayContaining(["Company", "Person", "User", "Handoff"]));
  });

  it("valor plausível para campo que não é id", () => {
    expect(valorDeCampo("dueDate")).toBe("2026-12-01");
    expect(valorDeCampo("competencia")).toBe("2026-12");
    expect(valorDeCampo("email")).toContain("@exemplo.invalido");
  });
});

describe("os argumentos da action", () => {
  const e = entrada({
    parametros: [{ nome: "personId", tipo: "string" }, { nome: "_prev", tipo: "Estado" }, { nome: "form", tipo: "FormData" }],
    campos: ["cargoId", "name"],
    ids: ["personId", "cargoId"],
  });

  it("com os ids do outro escritório em tudo", () => {
    const [pessoa, prev, form] = argumentosDaAction(e, { modelo: "Person" }, MODELOS, DO_B) as [string, unknown, FormData];
    expect(pessoa).toBe(DO_B.get("Person"));
    expect(prev).toBeUndefined();
    expect(form.get("cargoId")).toBe(DO_B.get("Cargo"));
    expect(form.get("name")).toBe("Teste de isolamento");
  });

  it("na rodada mista, o registro dono é do próprio e a chave do formulário é do outro", () => {
    const [pessoa, , form] = argumentosDaAction(e, { modelo: "Person" }, MODELOS, DO_B, DO_A) as [string, unknown, FormData];
    expect(pessoa).toBe(DO_A.get("Person"));
    expect(form.get("cargoId")).toBe(DO_B.get("Cargo"));
    expect(form.get("id")).toBe(DO_A.get("Person"));
  });

  it("id tipado como unknown (validado com zod) recebe o id, não um objeto (TES-1117)", () => {
    const zod = entrada({
      parametros: [{ nome: "empresaId", tipo: "unknown" }, { nome: "contaIds", tipo: "unknown" }, { nome: "form", tipo: "unknown" }],
      ids: ["empresaId", "contaIds"],
    });
    const [empresa, contas, form] = argumentosDaAction(zod, { modelo: "Company" }, MODELOS, DO_B);
    expect(empresa).toBe(DO_B.get("Company"));
    expect(Array.isArray(contas)).toBe(true);
    expect(typeof form).toBe("object");
  });

  it("campo do corpo com nome de registro (empresa, pessoa) recebe o id; opção fixa não (TES-1117)", () => {
    const rota = entrada({ tipo: "rota", campos: ["empresa", "pessoa", "categoria", "nome"] });
    const o = objetoDaEntrada(rota, { modelo: "Company" }, MODELOS, DO_B);
    expect(o.empresa).toBe(DO_B.get("Company"));
    expect(o.pessoa).toBe(DO_B.get("Person"));
    expect(o.categoria).toBe("Teste de isolamento");
    expect(o.nome).toBe("Teste de isolamento");
  });

  it("parâmetros do caminho pelo nome do segmento", () => {
    const rota = entrada({ tipo: "rota", arquivo: "src/app/api/empresas/[id]/logo/route.ts", segmentos: ["id"] });
    expect(parametrosDoCaminho(rota, { modelo: "Company" }, MODELOS, DO_B)).toEqual({ id: DO_B.get("Company") });
  });
});

describe("o oráculo", () => {
  const doOutro = new Set(DO_B.values());

  it("acha o marcador e o id do outro, mas não o id que foi pedido", async () => {
    const pedido = idsPedidos([DO_B.get("Company")]);
    const resposta = { ok: false, erro: `Empresa ${DO_B.get("Company")} não encontrada` };
    expect(procurarVazamento(await textoDaResposta(resposta), "ZZBETAZZ", doOutro, pedido)).toEqual({ marcador: false, ids: [] });
    const vazou = { empresa: { id: DO_B.get("Company"), nome: "Padaria ZZBETAZZ", dono: DO_B.get("Person") } };
    expect(procurarVazamento(await textoDaResposta(vazou), "ZZBETAZZ", doOutro, pedido)).toEqual({ marcador: true, ids: [DO_B.get("Person")] });
  });

  it("lê o corpo e os cabeçalhos da resposta de rota e a mensagem do erro", async () => {
    const r = new Response("arquivo ZZBETAZZ", { headers: { "content-disposition": "attachment" } });
    expect(await textoDaResposta(r)).toContain("ZZBETAZZ");
    expect(await textoDaResposta(new Error(`não achei ${DO_B.get("User")}`))).toContain(DO_B.get("User"));
  });
});
