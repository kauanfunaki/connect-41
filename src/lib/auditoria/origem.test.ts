import { describe, expect, it } from "vitest";
import { ehClienteDoPortal, navegadorCurto, nomeDoClienteDoPortal, origemDosCabecalhos } from "./origem";

describe("origemDosCabecalhos", () => {
  it("o primeiro IP do x-forwarded-for, o navegador e o token", () => {
    const h = new Headers({ "x-forwarded-for": "177.92.14.20, 10.0.0.2", "user-agent": "Mozilla/5.0", authorization: "Bearer c41_x" });
    expect(origemDosCabecalhos(h)).toEqual({ ip: "177.92.14.20", userAgent: "Mozilla/5.0", viaToken: true });
  });

  it("sem cabeçalhos, tudo vazio (e não 'unknown')", () => {
    expect(origemDosCabecalhos(new Headers())).toEqual({ ip: null, userAgent: null, viaToken: false });
  });

  it("cai no x-real-ip e corta o navegador no tamanho da coluna", () => {
    const o = origemDosCabecalhos(new Headers({ "x-real-ip": "201.17.88.5", "user-agent": "x".repeat(400) }));
    expect(o.ip).toBe("201.17.88.5");
    expect(o.userAgent).toHaveLength(255);
  });
});

describe("navegadorCurto", () => {
  it("reconhece os navegadores e sistemas do escritório", () => {
    expect(navegadorCurto("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")).toBe("Chrome 131 · Windows");
    expect(navegadorCurto("Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0")).toBe("Edge 131 · Windows");
    expect(navegadorCurto("Mozilla/5.0 (Macintosh; Intel Mac OS X 14.5; rv:133.0) Gecko/20100101 Firefox/133.0")).toBe("Firefox 133 · macOS");
    expect(navegadorCurto("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Version/18.1 Mobile/15E148 Safari/604.1")).toBe("Safari 18 · iPhone");
  });

  it("o que não reconhece volta nulo", () => {
    expect(navegadorCurto(null)).toBeNull();
    expect(navegadorCurto("curl/8.4.0")).toBeNull();
  });
});

describe("cliente do portal", () => {
  it("o nome leva a marca e a tela a reconhece", () => {
    const nome = nomeDoClienteDoPortal("Maria Cliente");
    expect(nome).toBe("Maria Cliente (portal)");
    expect(ehClienteDoPortal({ userId: null, actorName: nome })).toBe(true);
    expect(ehClienteDoPortal({ userId: "u1", actorName: nome })).toBe(false);
    expect(ehClienteDoPortal({ userId: null, actorName: "Ana (excluída)" })).toBe(false);
  });

  it("o nome com a marca cabe na coluna de 120", () => {
    expect(nomeDoClienteDoPortal("a".repeat(200))).toHaveLength(120);
  });
});

describe("linhasDaOrigem", () => {
  it("o resultado, o IP e o navegador curto", async () => {
    const { linhasDaOrigem } = await import("./origem");
    expect(linhasDaOrigem({ ok: false, ip: "1.2.3.4", userAgent: "Mozilla/5.0 (Windows NT 10.0) Chrome/131.0 Safari/537.36" })).toEqual([
      { chave: "resultado", valor: "recusada" },
      { chave: "ip", valor: "1.2.3.4" },
      { chave: "navegador", valor: "Chrome 131 · Windows" },
    ]);
    expect(linhasDaOrigem({ ok: null, ip: null, userAgent: null })).toEqual([]);
  });
});
