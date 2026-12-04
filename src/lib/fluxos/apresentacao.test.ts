import { describe, expect, it } from "vitest";
import { passosDoFluxo } from "./apresentacao";
import { apresentarFluxo, apresentarManual, fluxoNoApoio, paginaNoApoio } from "@/lib/apresentacao";
import type { Etapa } from "./etapas";

// O Modo Apresentação (03/12/2026, funcionalidade-1016, alternativa A).

const etapas: Etapa[] = [
  { id: "i", tipo: "inicio", titulo: "Pedido chega" },
  { id: "e1", tipo: "etapa", titulo: "Conferir documentos" },
  { id: "d1", tipo: "decisao", titulo: "Está completo?" },
  { id: "e2", tipo: "etapa", titulo: "Lançar" },
  { id: "f", tipo: "fim", titulo: "Pronto" },
];

describe("passos do fluxo", () => {
  it("visão geral primeiro; depois etapas e decisões, na ordem da lista, sem Início e Fim", () => {
    const p = passosDoFluxo(etapas);
    expect(p.etapas.map((e) => e.id)).toEqual(["e1", "d1", "e2"]);
    expect(p.passos).toEqual([
      { rotulo: "Visão geral" },
      { rotulo: "Etapa 1 de 3", nome: "Conferir documentos" },
      { rotulo: "Decisão 2 de 3", nome: "Está completo?" },
      { rotulo: "Etapa 3 de 3", nome: "Lançar" },
    ]);
  });

  it("fluxo só com começo e fim: só a visão geral", () => {
    expect(passosDoFluxo([etapas[0], etapas[4]]).passos).toEqual([{ rotulo: "Visão geral" }]);
  });
});

describe("endereços da apresentação", () => {
  it("o fluxo, com a versão e o setor só quando há", () => {
    expect(apresentarFluxo({ fluxo: "abc" })).toBe("/apresentar/fluxo?fluxo=abc");
    expect(apresentarFluxo({ fluxo: "abc", versao: 3, setor: "dp" })).toBe("/apresentar/fluxo?fluxo=abc&versao=3&setor=dp");
    expect(fluxoNoApoio({ fluxo: "abc", versao: null, setor: "dp" })).toBe("/apoio/fluxos?setor=dp&fluxo=abc");
  });

  it("o manual pela página, e a volta para a mesma página no Apoio", () => {
    expect(apresentarManual({ pagina: "p1" })).toBe("/apresentar/manual?pagina=p1");
    expect(paginaNoApoio({ pagina: "p1", setor: "fiscal" })).toBe("/apoio/manuais?setor=fiscal&pagina=p1");
  });
});
