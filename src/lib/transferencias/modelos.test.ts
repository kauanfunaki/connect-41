import { describe, expect, it } from "vitest";
import { HANDOFF_TEMPLATES, setoresDoModelo } from "@/lib/handoffTemplates";
import { conferirModelo, juntarModelos, type DadosDoModelo, type LinhaDoModelo } from "./modelos";

const linha = (parte: Partial<LinhaDoModelo>): LinhaDoModelo => ({
  key: "do-escritorio",
  label: "Troca de contador",
  fields: [],
  sectors: [{ setor: "fiscal", tarefas: ["Conferir"] }],
  deadlineLabel: null,
  descriptionHint: null,
  registrationNote: null,
  requiresContract: false,
  deletedAt: null,
  ...parte,
});

describe("juntarModelos", () => {
  it("sem linha no escritório, valem os de fábrica", () => {
    const { ativos, excluidos } = juntarModelos([]);
    expect(ativos).toEqual(HANDOFF_TEMPLATES);
    expect(excluidos).toEqual([]);
  });

  it("a linha com a chave do de fábrica passa por cima dele, no mesmo lugar", () => {
    const { ativos } = juntarModelos([linha({ key: "BAIXA_CNPJ", label: "Baixa", requiresContract: true, deadlineLabel: "Até quando" })]);
    expect(ativos).toHaveLength(HANDOFF_TEMPLATES.length);
    expect(ativos[0]).toEqual({
      key: "BAIXA_CNPJ",
      label: "Baixa",
      campos: [],
      setores: [{ setor: "fiscal", tarefas: ["Conferir"] }],
      exigeContrato: true,
      prazo: { rotulo: "Até quando" },
    });
  });

  it("o excluído sai dos ativos e continua achável; o do escritório entra no fim", () => {
    const { ativos, excluidos } = juntarModelos([linha({ key: "BAIXA_CNPJ", deletedAt: new Date() }), linha({})]);
    expect(ativos.some((m) => m.key === "BAIXA_CNPJ")).toBe(false);
    expect(excluidos.map((m) => m.key)).toEqual(["BAIXA_CNPJ"]);
    expect(ativos.at(-1)?.key).toBe("do-escritorio");
  });

  it("JSON estragado não derruba a tela", () => {
    expect(juntarModelos([linha({ fields: "x", sectors: null })]).ativos.at(-1)).toMatchObject({ campos: [], setores: [] });
  });
});

describe("o setor do modelo do escritório é o código exato", () => {
  it("setor desativado sai, sem cair num de nome parecido", () => {
    const m = { key: "x", label: "X", campos: [], setores: [{ setor: "fiscal", tarefas: ["A"] }] };
    expect(setoresDoModelo(m, [{ value: "fiscal_filial", label: "Fiscal da filial" }])).toEqual([]);
    expect(setoresDoModelo(m, [{ value: "fiscal", label: "Fiscal" }])).toEqual([{ setor: "fiscal", tarefas: ["A"] }]);
  });
});

describe("conferirModelo", () => {
  const contexto = { setoresAtivos: ["fiscal", "dp"], outros: ["Baixa de CNPJ"] };
  const certo: DadosDoModelo = {
    label: "  Troca  de contador ",
    campos: [
      { chave: "a", rotulo: "Motivo", tipo: "opcoes", opcoes: ["Preço", " Preço ", "Atendimento", ""] },
      { chave: "b", rotulo: "Desde quando", tipo: "data", opcoes: ["sobra"] },
    ],
    setores: [{ setor: "fiscal", tarefas: ["Conferir ", "", "conferir"] }],
    exigeContrato: true,
    prazo: null,
    dicaDaDescricao: "  ",
    notaDoCadastro: "",
  };

  it("limpa e devolve a linha", () => {
    expect(conferirModelo(certo, contexto)).toEqual({
      ok: true,
      modelo: {
        label: "Troca de contador",
        fields: [
          { chave: "a", rotulo: "Motivo", tipo: "opcoes", opcoes: ["Preço", "Atendimento"] },
          { chave: "b", rotulo: "Desde quando", tipo: "data" },
        ],
        sectors: [{ setor: "fiscal", tarefas: ["Conferir"] }],
        deadlineLabel: null,
        descriptionHint: null,
        registrationNote: null,
        requiresContract: true,
      },
    });
  });

  it.each<[string, Partial<DadosDoModelo>, RegExp]>([
    ["sem nome", { label: " " }, /nome do modelo/],
    ["nome repetido, sem diferença de acento", { label: "baixa de cnpj" }, /Já existe/],
    ["pergunta em branco", { campos: [{ chave: "a", rotulo: " ", tipo: "texto" }] }, /pergunta 1/],
    ["pergunta repetida", { campos: [{ chave: "a", rotulo: "Sócios", tipo: "texto" }, { chave: "b", rotulo: "socios", tipo: "texto" }] }, /repetida/],
    ["lista com uma opção", { campos: [{ chave: "a", rotulo: "X", tipo: "opcoes", opcoes: ["Só"] }] }, /duas opções/],
    ["setor que não está ativo", { setores: [{ setor: "rh", tarefas: [] }] }, /não está mais ativo/],
    ["tarefa longa demais", { setores: [{ setor: "dp", tarefas: ["a".repeat(301)] }] }, /300/],
    ["prazo ligado sem nome", { prazo: " " }, /nome do prazo/],
  ])("%s", (_, parte, frase) => {
    const r = conferirModelo({ ...certo, ...parte }, contexto);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erro).toMatch(frase);
  });

  it("recusa o que não tem a forma certa", () => {
    for (const x of [null, "x", {}, { ...certo, campos: [{ chave: "a b", rotulo: "X", tipo: "texto" }] }]) expect(conferirModelo(x, contexto).ok).toBe(false);
  });
});
