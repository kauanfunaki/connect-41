import { describe, expect, it } from "vitest";
import { etapasDaGeracao, schemaDaGeracao, SISTEMA_DA_GERACAO } from "./geracao";
import { lerFluxo } from "./etapas";

const opcoes = { setores: new Set(["dp", "fiscal"]), telas: new Set(["/dp2/colaboradores"]), setorDoFluxo: "dp" };
const vazio = { executor: "", setor: "", tela: "", proxima: "", sim: "", nao: "" };

describe("gerar fluxo com a Ceci", () => {
  it("o formato fecha setores e telas na lista do escritório", () => {
    const s = schemaDaGeracao(["dp"], ["/dp2/colaboradores"]) as { properties: { etapas: { items: { properties: Record<string, { enum?: string[] }> } } } };
    expect(s.properties.etapas.items.properties.setor.enum).toEqual(["", "dp"]);
    expect(s.properties.etapas.items.properties.tela.enum).toEqual(["", "/dp2/colaboradores"]);
  });

  it("uma resposta boa vira lista válida, com ids novos e destinos remapeados", () => {
    const r = etapasDaGeracao(
      {
        etapas: [
          { ...vazio, ref: "a", tipo: "inicio", titulo: "Início" },
          { ...vazio, ref: "b", tipo: "etapa", titulo: "Receber os documentos", executor: "pessoa", setor: "dp", tela: "/dp2/colaboradores" },
          { ...vazio, ref: "c", tipo: "decisao", titulo: "Documentos completos?", executor: "pessoa", setor: "dp", sim: "d", nao: "b" },
          { ...vazio, ref: "d", tipo: "etapa", titulo: "Enviar ao eSocial", executor: "robo" },
          { ...vazio, ref: "z", tipo: "fim", titulo: "Fim" },
        ],
        avisos: ["Confira o prazo do eSocial."],
      },
      opcoes,
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.etapas.map((e) => e.id)).toEqual(["e1", "e2", "e3", "e4", "e5"]);
    expect(r.etapas[1]).toMatchObject({ executor: { tipo: "pessoa", setor: "dp" }, tela: "/dp2/colaboradores" });
    expect(r.etapas[2]).toMatchObject({ sim: "e4", nao: "e2" });
    expect(r.etapas[3].executor).toEqual({ tipo: "robo" });
    expect(r.avisos).toEqual(["Confira o prazo do eSocial."]);
    expect(lerFluxo(r.etapas, { telaValida: (t) => opcoes.telas.has(t), setores: opcoes.setores }).ok).toBe(true);
  });

  it("conserta sem adivinhar: Início e Fim que faltam, decisão sem Não, setor e tela de fora", () => {
    const r = etapasDaGeracao(
      {
        etapas: [
          { ...vazio, ref: "x", tipo: "etapa", titulo: "Conferir", executor: "pessoa", setor: "rh", tela: "/nao-existe" },
          { ...vazio, ref: "y", tipo: "decisao", titulo: "Está certo?", sim: "x", nao: "" },
          { ...vazio, ref: "w", tipo: "etapa", titulo: "Arquivar", proxima: "w" },
        ],
        avisos: [],
      },
      opcoes,
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.etapas[0].tipo).toBe("inicio");
    expect(r.etapas[r.etapas.length - 1].tipo).toBe("fim");
    expect(r.etapas[1]).toMatchObject({ executor: { tipo: "pessoa", setor: "dp" } });
    expect(r.etapas[1].tela).toBeUndefined();
    expect(r.etapas[2]).toMatchObject({ sim: "e2", nao: "e5" });
    expect(r.etapas[3].proxima).toBeUndefined(); // destino para si mesma sai
    expect(r.avisos.join(" ")).toMatch(/Início/);
  });

  // 04/12/2026, bateria da Ceci: etapa sem executor e o gatilho no Início.
  it("etapa sem quem executa fica com a pessoa do setor do fluxo, com aviso; o prompt pede o gatilho", () => {
    const r = etapasDaGeracao({ etapas: [{ ...vazio, ref: "a", tipo: "etapa", titulo: "Conferir" }, { ...vazio, ref: "b", tipo: "decisao", titulo: "Bateu?", sim: "a", nao: "a" }], avisos: [] }, opcoes);
    if (!r.ok) throw new Error(r.erro);
    expect(r.etapas.filter((e) => e.tipo === "etapa" || e.tipo === "decisao").map((e) => e.executor)).toEqual([{ tipo: "pessoa", setor: "dp" }, { tipo: "pessoa", setor: "dp" }]);
    expect(r.avisos.join(" ")).toMatch(/2 etapas vieram sem quem executa/);
    expect(SISTEMA_DA_GERACAO).toContain("\"inicio\" diz o que dispara o processo, o gatilho");
    expect(r.avisos.join(" ")).toMatch(/Fim/);
    expect(r.avisos.join(" ")).toMatch(/Não/);
    expect(lerFluxo(r.etapas, { telaValida: (t) => opcoes.telas.has(t), setores: opcoes.setores }).ok).toBe(true);
  });

  it("resposta sem etapa nenhuma é recusada", () => {
    expect(etapasDaGeracao({ etapas: [{ ...vazio, ref: "a", tipo: "inicio", titulo: "Início" }], avisos: [] }, opcoes)).toMatchObject({ ok: false });
    expect(etapasDaGeracao("lixo", opcoes)).toMatchObject({ ok: false });
  });
});
