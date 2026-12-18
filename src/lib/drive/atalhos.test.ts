import { describe, expect, it } from "vitest";
import { MAXIMO_DE_FIXADAS, MAXIMO_DE_RECENTES, alternarFixada, lerFixadas, lerRecentes, registrarRecente, type Recente } from "./atalhos";

// As faixas "Fixadas" e "Abertas por você" do início dos Arquivos (18/12/2026, MEL-1477, H1).

describe("fixadas", () => {
  it("lê só pasta e empresa com id, sem repetir", () => {
    expect(lerFixadas([{ tipo: "pasta", id: "a" }, { tipo: "pasta", id: "a" }, { tipo: "empresa", id: "a" }, { tipo: "outro", id: "b" }, { tipo: "pasta" }, null])).toEqual([
      { tipo: "pasta", id: "a" },
      { tipo: "empresa", id: "a" },
    ]);
    expect(lerFixadas("x")).toEqual([]);
  });

  it("fixa no fim, sem duplicar, e desafixa", () => {
    const uma = alternarFixada([], { tipo: "pasta", id: "a" }, true).lista;
    const duas = alternarFixada(uma, { tipo: "empresa", id: "e" }, true).lista;
    expect(duas).toEqual([{ tipo: "pasta", id: "a" }, { tipo: "empresa", id: "e" }]);
    expect(alternarFixada(duas, { tipo: "pasta", id: "a" }, true).lista).toEqual(duas);
    expect(alternarFixada(duas, { tipo: "pasta", id: "a" }, false).lista).toEqual([{ tipo: "empresa", id: "e" }]);
  });

  it("tem limite: a nova não entra, e a faixa fica como estava", () => {
    const cheia = Array.from({ length: MAXIMO_DE_FIXADAS }, (_, i) => ({ tipo: "pasta" as const, id: `p${i}` }));
    expect(alternarFixada(cheia, { tipo: "pasta", id: "nova" }, true)).toEqual({ lista: cheia, cheia: true });
    expect(alternarFixada(cheia, { tipo: "pasta", id: "p0" }, false).lista).toHaveLength(MAXIMO_DE_FIXADAS - 1);
  });
});

describe("abertas por você", () => {
  const agora = new Date("2026-12-18T15:00:00Z");
  const em = (min: number) => new Date(agora.getTime() - min * 60_000).toISOString();

  it("a aberta agora vai para o topo, sem duplicar", () => {
    const antes: Recente[] = [{ id: "a", em: em(60) }, { id: "b", em: em(120) }];
    expect(registrarRecente(antes, "b", agora)?.map((r) => r.id)).toEqual(["b", "a"]);
  });

  it("guarda até o limite, saindo a mais antiga", () => {
    const cheia = Array.from({ length: MAXIMO_DE_RECENTES }, (_, i) => ({ id: `p${i}`, em: em(60 + i) }));
    const nova = registrarRecente(cheia, "nova", agora)!;
    expect(nova).toHaveLength(MAXIMO_DE_RECENTES);
    expect(nova[0].id).toBe("nova");
    expect(nova.some((r) => r.id === `p${MAXIMO_DE_RECENTES - 1}`)).toBe(false);
  });

  it("abrir de novo a mesma pasta logo em seguida não regrava", () => {
    expect(registrarRecente([{ id: "a", em: em(2) }], "a", agora)).toBeNull();
    expect(registrarRecente([{ id: "a", em: em(30) }], "a", agora)).not.toBeNull();
  });

  it("lê a mais recente primeiro, sem repetir e sem data inválida", () => {
    expect(lerRecentes([{ id: "a", em: em(60) }, { id: "b", em: em(5) }, { id: "a", em: em(1) }, { id: "c", em: "ontem" }]).map((r) => r.id)).toEqual(["b", "a"]);
    expect(lerRecentes({})).toEqual([]);
  });
});
