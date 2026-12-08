import { describe, expect, it } from "vitest";
import { linhaDaChamadaDaApi, rotasDaArea } from "./linhaDaApi";

// A chamada da API na Auditoria (07/12/2026, FUN-1161): o nome da chave no
// lugar da pessoa, o tipo "API" e a área pela rota.

const chamada = (sobre: Partial<Parameters<typeof linhaDaChamadaDaApi>[0]> = {}) => ({
  id: "1", keyName: "Power BI", method: "GET", route: "/api/v1/documentos-fiscais", status: 200, errorCode: null, durationMs: 42,
  records: 200, ip: "200.10.0.1", userAgent: null, requestId: "req_abc", createdAt: new Date("2026-12-07T15:00:00Z"), ...sobre,
});

describe("linha da chamada da API", () => {
  it("a chave como quem agiu, a frase da rota, o tipo API e a área Fiscal", () => {
    const l = linhaDaChamadaDaApi(chamada());
    expect(l).toMatchObject({ id: "api:1", pessoa: { nome: "Power BI", nota: "chave de API" }, tipo: { chave: "api", rotulo: "API" }, area: { rotulo: "Fiscal" }, resultado: true, viaToken: true });
    expect(l.frase.map((p) => p.texto).join("")).toBe("leu a lista de documentos fiscais pela API");
    expect(l.registro).toContainEqual({ chave: "requestId", valor: "req_abc" });
  });

  it("a recusada diz o código; o XML é baixado", () => {
    const r = linhaDaChamadaDaApi(chamada({ status: 403, errorCode: "insufficient_scope", records: null }));
    expect(r.resultado).toBe(false);
    expect(r.frase.map((p) => p.texto).join("")).toContain("(insufficient_scope)");
    expect(linhaDaChamadaDaApi(chamada({ route: "/api/v1/documentos-fiscais/{id}/xml" })).frase[0].texto).toBe("baixou ");
  });

  it("a escrita da fase 2 diz o que gravou: a mesma rota lê no GET e abre no POST", () => {
    const abriu = linhaDaChamadaDaApi(chamada({ method: "POST", route: "/api/v1/chamados", status: 201, records: 1 }));
    expect(abriu.frase.map((p) => p.texto).join("")).toBe("abriu um chamado pela API");
    expect(abriu.area.rotulo).toBe("Chamados");
    const moveu = linhaDaChamadaDaApi(chamada({ method: "PATCH", route: "/api/v1/tarefas/{id}/situacao", records: 1 }));
    expect(moveu.frase.map((p) => p.texto).join("")).toBe("moveu uma tarefa de coluna pela API");
  });

  it("o filtro de área recorta pelas rotas", () => {
    expect(rotasDaArea("chamados")).toEqual(["/api/v1/chamados", "/api/v1/chamados/{id}", "/api/v1/chamados/{id}/comentarios"]);
    expect(rotasDaArea("dp")).toEqual(["/api/v1/dp/colaboradores", "/api/v1/dp/colaboradores/{id}"]);
    expect(rotasDaArea("societario")).toEqual([]);
  });
});

describe("toda rota da chave tem frase na Auditoria", () => {
  it("as chamadas só da chave no OpenAPI, e a /eu, estão na lista da linha", async () => {
    const { OPERACOES } = await import("@/lib/api-v1/openapi");
    const { CHAMADAS_DA_API_NO_LOG, ROTAS_DA_API_NO_LOG } = await import("./linhaDaApi");
    const daChave = OPERACOES.filter((o) => o.soChave).map((o) => `${o.metodo.toUpperCase()} ${o.caminho}`);
    expect([...CHAMADAS_DA_API_NO_LOG].sort()).toEqual(["GET /api/v1/eu", ...daChave].sort());
    expect(new Set(ROTAS_DA_API_NO_LOG).size).toBe(ROTAS_DA_API_NO_LOG.length);
  });
});
