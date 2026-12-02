import { describe, expect, it } from "vitest";
import {
  LIMITES_DA_NOVA_TAREFA,
  descricaoVazia,
  htmlDoRascunho,
  lerDadosDoModelo,
  lerNomeDoModelo,
  lerNovaTarefa,
  lerRascunhoDaCeci,
} from "./novaTarefa";

const base = { titulo: "Renovar alvará", stageId: "s1" };
const semEntidade = { temEntidade: false };

describe("o que o modal da Nova tarefa manda", () => {
  it("o mínimo: nome e situação, o resto no vazio", () => {
    const r = lerNovaTarefa(base, semEntidade);
    expect(r).toEqual({
      ok: true,
      dados: {
        aba: "TAREFA", titulo: "Renovar alvará", descricao: "", stageId: "s1", responsaveis: [], etiquetas: [],
        vencimento: null, prioridade: 0, entidadeId: null, capa: null, estimativaMin: null, frequencia: null, reuniao: null,
      },
    });
  });

  it("sem nome só passa com empresa, e só quando a lista é de empresas ou pessoas", () => {
    expect(lerNovaTarefa({ stageId: "s1", entidadeId: "c1" }, semEntidade)).toEqual({ ok: false, erro: "Dê um nome à tarefa." });
    const r = lerNovaTarefa({ stageId: "s1", entidadeId: "c1" }, { temEntidade: true });
    expect(r.ok && r.dados.entidadeId).toBe("c1");
  });

  it("recusa nome longo, data inválida e falta de situação", () => {
    expect(lerNovaTarefa({ ...base, titulo: "x".repeat(LIMITES_DA_NOVA_TAREFA.titulo + 1) }, semEntidade).ok).toBe(false);
    expect(lerNovaTarefa({ ...base, vencimento: "2026-02-30" }, semEntidade)).toEqual({ ok: false, erro: "O vencimento não é uma data válida." });
    expect(lerNovaTarefa({ titulo: "a" }, semEntidade)).toEqual({ ok: false, erro: "Escolha a situação da tarefa." });
  });

  it("acerta sem barrar: listas repetidas, prioridade fora da escala, cor fora da paleta, estimativa estranha", () => {
    const r = lerNovaTarefa(
      { ...base, responsaveis: ["u1", "u1", 3, ""], etiquetas: ["t1"], prioridade: 7, capa: "#ff0000", estimativaMin: -5, vencimento: "2026-12-15" },
      semEntidade,
    );
    expect(r.ok && r.dados).toMatchObject({ responsaveis: ["u1"], etiquetas: ["t1"], prioridade: 0, capa: null, estimativaMin: null, vencimento: "2026-12-15" });
    const comCapa = lerNovaTarefa({ ...base, capa: "roxo", prioridade: 2, estimativaMin: 90 }, semEntidade);
    expect(comCapa.ok && comCapa.dados).toMatchObject({ capa: "roxo", prioridade: 2, estimativaMin: 90 });
  });

  it("a descrição vazia do editor (<p></p>) conta como sem descrição", () => {
    expect(descricaoVazia("<p></p>")).toBe(true);
    expect(descricaoVazia("<p>&nbsp;</p>")).toBe(true);
    expect(descricaoVazia("<p>oi</p>")).toBe(false);
    const r = lerNovaTarefa({ ...base, descricao: "<p></p>" }, semEntidade);
    expect(r.ok && r.dados.descricao).toBe("");
  });

  it("Recorrente pede a frequência", () => {
    expect(lerNovaTarefa({ ...base, aba: "RECORRENTE" }, semEntidade).ok).toBe(false);
    const r = lerNovaTarefa({ ...base, aba: "RECORRENTE", frequencia: "MONTHLY" }, semEntidade);
    expect(r.ok && r.dados.frequencia).toBe("MONTHLY");
    // Fora da aba, a frequência não vale.
    const t = lerNovaTarefa({ ...base, frequencia: "MONTHLY" }, semEntidade);
    expect(t.ok && t.dados.frequencia).toBeNull();
  });

  it("Reunião pede início antes do fim e o provedor", () => {
    const reuniao = { inicio: "2026-12-03T10:00", fim: "2026-12-03T11:00", provedor: "GOOGLE" };
    expect(lerNovaTarefa({ ...base, aba: "REUNIAO" }, semEntidade)).toEqual({ ok: false, erro: "Informe o início e o fim da reunião." });
    expect(lerNovaTarefa({ ...base, aba: "REUNIAO", reuniao: { ...reuniao, fim: "2026-12-03T09:00" } }, semEntidade).ok).toBe(false);
    expect(lerNovaTarefa({ ...base, aba: "REUNIAO", reuniao: { ...reuniao, provedor: "ZOOM" } }, semEntidade).ok).toBe(false);
    const r = lerNovaTarefa({ ...base, aba: "REUNIAO", reuniao }, semEntidade);
    expect(r.ok && r.dados.reuniao).toEqual(reuniao);
  });
});

describe("modelos de tarefa", () => {
  it("o modelo gravado volta sem datas, empresa nem coluna, e o que não serve cai no vazio", () => {
    expect(lerDadosDoModelo({ aba: "XYZ", titulo: "  Conferir  ", capa: "neon", prioridade: "2", vencimento: "2026-12-01", stageId: "s1" })).toEqual({
      aba: "TAREFA", titulo: "Conferir", descricao: "", responsaveis: [], etiquetas: [], prioridade: 0, capa: null, estimativaMin: null, frequencia: null,
    });
    expect(lerDadosDoModelo(null).titulo).toBe("");
    expect(lerDadosDoModelo({ aba: "RECORRENTE", frequencia: "WEEKLY", capa: "verde" })).toMatchObject({ aba: "RECORRENTE", frequencia: "WEEKLY", capa: "verde" });
  });

  it("o nome do modelo", () => {
    expect(lerNomeDoModelo("  ")).toEqual({ ok: false, erro: "Dê um nome ao modelo." });
    expect(lerNomeDoModelo("x".repeat(81)).ok).toBe(false);
    expect(lerNomeDoModelo(" Alvará ")).toEqual({ ok: true, dados: "Alvará" });
  });
});

describe("rascunho da Ceci", () => {
  it("vira um parágrafo e uma lista, com o texto escapado", () => {
    const r = lerRascunhoDaCeci({ resumo: "Renovar o alvará <b>já</b>.", passos: ["Pedir a taxa", " ", "Protocolar & acompanhar"] });
    expect(r).toEqual({ resumo: "Renovar o alvará <b>já</b>.", passos: ["Pedir a taxa", "Protocolar & acompanhar"] });
    expect(htmlDoRascunho(r!)).toBe("<p>Renovar o alvará &lt;b&gt;já&lt;/b&gt;.</p><ul><li>Pedir a taxa</li><li>Protocolar &amp; acompanhar</li></ul>");
  });

  it("resposta vazia ou estranha não vira rascunho", () => {
    expect(lerRascunhoDaCeci({ resumo: "", passos: [] })).toBeNull();
    expect(lerRascunhoDaCeci("texto solto")).toBeNull();
    expect(htmlDoRascunho({ resumo: "", passos: ["a"] })).toBe("<ul><li>a</li></ul>");
  });
});
