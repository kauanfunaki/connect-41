import { describe, expect, it } from "vitest";
import { filtrarAssuntos, hrefDaAbaDosAssuntos, lerSituacaoDosAssuntos } from "./listaDosAssuntos";

const ASSUNTOS = [
  { label: "Segunda via de guia", description: "Para pedir a guia de novo", active: true },
  { label: "Admissão", description: null, active: true },
  { label: "Certidão negativa", description: "Débitos federais", active: false },
];

describe("lista dos assuntos no Portal do cliente", () => {
  it("o padrão da situação são os ativos", () => {
    expect(lerSituacaoDosAssuntos(undefined)).toBe("ativos");
    expect(lerSituacaoDosAssuntos("qualquer")).toBe("ativos");
    expect(lerSituacaoDosAssuntos("inativos")).toBe("inativos");
    expect(lerSituacaoDosAssuntos("todos")).toBe("todos");
  });

  it("recorta pela situação", () => {
    expect(filtrarAssuntos(ASSUNTOS, { busca: "", situacao: "ativos" }).map((a) => a.label)).toEqual(["Segunda via de guia", "Admissão"]);
    expect(filtrarAssuntos(ASSUNTOS, { busca: "", situacao: "inativos" }).map((a) => a.label)).toEqual(["Certidão negativa"]);
    expect(filtrarAssuntos(ASSUNTOS, { busca: "", situacao: "todos" })).toHaveLength(3);
  });

  it("busca no nome e na explicação, sem acento nem maiúscula", () => {
    expect(filtrarAssuntos(ASSUNTOS, { busca: "ADMISSAO", situacao: "ativos" }).map((a) => a.label)).toEqual(["Admissão"]);
    expect(filtrarAssuntos(ASSUNTOS, { busca: "guia de novo", situacao: "ativos" }).map((a) => a.label)).toEqual(["Segunda via de guia"]);
    expect(filtrarAssuntos(ASSUNTOS, { busca: "debitos", situacao: "ativos" })).toEqual([]);
    expect(filtrarAssuntos(ASSUNTOS, { busca: "debitos", situacao: "todos" }).map((a) => a.label)).toEqual(["Certidão negativa"]);
  });

  it("o endereço antigo leva o painel aberto para a aba", () => {
    expect(hrefDaAbaDosAssuntos({})).toBe("/admin/portal?aba=assuntos");
    expect(hrefDaAbaDosAssuntos({ novo: "1" })).toBe("/admin/portal?aba=assuntos&novo=1");
    expect(hrefDaAbaDosAssuntos({ editar: "a b" })).toBe("/admin/portal?aba=assuntos&editar=a%20b");
  });
});
