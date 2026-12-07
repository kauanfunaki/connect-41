import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import jwt from "jsonwebtoken";
import { NextRequest } from "next/server";
import { proxy } from "./proxy";

// A troca de escritório vista de fora (revisão de 05/10): o que o proxy manda
// para as telas (x-tenant-id, x-user-sectors…) a partir do token e do cookie
// `active_tenant_id` — o caminho de uma "chamada direta" que tente trocar de
// escritório sem passar pela janela de troca.

const CHAVE = "chave-de-teste";

beforeAll(() => {
  process.env.JWT_ACCESS_SECRET = CHAVE;
  delete process.env.APP_DOMAIN;
  delete process.env.SECTOR_HOST_SUFFIX_ANTIGO;
});

type Token = { sub: string; tenantId: string; role: string; sectors: string[]; accessibleTenants?: string[] };

function abrir(caminho: string, token: Token, opcoes: { escritorio?: string; chave?: string; cabecalhos?: Record<string, string> } = {}) {
  const cookies = [`access_token=${jwt.sign(token, opcoes.chave ?? CHAVE)}`];
  if (opcoes.escritorio) cookies.push(`active_tenant_id=${opcoes.escritorio}`);
  const headers = new Headers({ cookie: cookies.join("; "), ...opcoes.cabecalhos });
  return proxy(new NextRequest(`http://localhost${caminho}`, { headers }));
}

/** O que a requisição leva adiante para as páginas e rotas. */
function identidade(res: Response) {
  const h = (nome: string) => res.headers.get(`x-middleware-request-${nome}`);
  return {
    usuario: h("x-user-id"),
    escritorio: h("x-tenant-id"),
    origem: h("x-home-tenant-id"),
    papel: h("x-user-role"),
    setores: h("x-user-sectors"),
  };
}

const COMUM: Token = { sub: "u1", tenantId: "escritorio-a", role: "SECTOR_USER", sectors: ["fiscal"], accessibleTenants: [] };

describe("troca de escritório no proxy — usuário comum", () => {
  it("o cookie de outro escritório é ignorado: fica no dele, com os setores dele", async () => {
    const res = await abrir("/home", COMUM, { escritorio: "escritorio-b" });
    expect(identidade(res)).toEqual({
      usuario: "u1",
      escritorio: "escritorio-a",
      origem: "escritorio-a",
      papel: "SECTOR_USER",
      setores: "fiscal",
    });
  });

  it("vale também para rota de API", async () => {
    const res = await abrir("/api/qualquer", { ...COMUM, role: "ADMIN" }, { escritorio: "escritorio-b" });
    expect(identidade(res).escritorio).toBe("escritorio-a");
  });

  it("cabeçalhos de identidade vindos do navegador são descartados", async () => {
    const res = await abrir("/home", COMUM, {
      escritorio: "escritorio-b",
      cabecalhos: { "x-tenant-id": "escritorio-b", "x-user-role": "SUPER_ADMIN", "x-user-sectors": "dp" },
    });
    expect(identidade(res)).toMatchObject({ escritorio: "escritorio-a", papel: "SECTOR_USER", setores: "fiscal" });
  });

  it("um token com a lista de escritórios forjada (outra chave) não passa", async () => {
    const forjado = { ...COMUM, accessibleTenants: ["escritorio-a", "escritorio-b"] };
    const api = await abrir("/api/qualquer", forjado, { escritorio: "escritorio-b", chave: "outra-chave" });
    expect(api.status).toBe(401);
    expect(identidade(api).escritorio).toBeNull();
    const pagina = await abrir("/home", forjado, { escritorio: "escritorio-b", chave: "outra-chave" });
    expect(new URL(pagina.headers.get("location")!).pathname).toBe("/api/auth/renovar");
    expect(identidade(pagina).escritorio).toBeNull();
  });
});

describe("troca de escritório no proxy — SUPER_ADMIN, como antes", () => {
  const SUPER: Token = {
    sub: "s1",
    tenantId: "escritorio-a",
    role: "SUPER_ADMIN",
    sectors: ["fiscal"],
    accessibleTenants: ["escritorio-a", "escritorio-b"],
  };

  it("troca para um escritório da lista, sem levar os setores do de origem", async () => {
    const res = await abrir("/home", SUPER, { escritorio: "escritorio-b" });
    expect(identidade(res)).toMatchObject({ escritorio: "escritorio-b", origem: "escritorio-a", setores: "" });
  });

  it("escritório fora da lista cai no de origem", async () => {
    const res = await abrir("/home", SUPER, { escritorio: "escritorio-c" });
    expect(identidade(res)).toMatchObject({ escritorio: "escritorio-a", setores: "fiscal" });
  });
});

describe("o mesmo e-mail em dois escritórios (duas contas)", () => {
  // Quem trabalha em dois escritórios tem uma conta em cada: a sessão é da
  // conta escolhida na entrada, com o papel e os setores dela naquele
  // escritório — não uma visita pela troca.
  it("a sessão da conta do outro escritório tem os setores certos de lá", async () => {
    const contaB: Token = { sub: "u2", tenantId: "escritorio-b", role: "SECTOR_ADMIN", sectors: ["dp"], accessibleTenants: [] };
    const res = await abrir("/home", contaB, { escritorio: "escritorio-a" });
    expect(identidade(res)).toEqual({
      usuario: "u2",
      escritorio: "escritorio-b",
      origem: "escritorio-b",
      papel: "SECTOR_ADMIN",
      setores: "dp",
    });
  });
});

describe("a `/` do endereço principal é o site (13/10/2026)", () => {
  // O site só existe no host principal, e o domínio vem de APP_DOMAIN. Fora
  // destes testes ele fica apagado, como no resto do arquivo.
  beforeEach(() => {
    process.env.APP_DOMAIN = "useconnect.com.br";
  });
  afterEach(() => {
    delete process.env.APP_DOMAIN;
  });

  /** Uma visita sem sessão nenhuma, no host dado. */
  function visitar(host: string, caminho: string) {
    return proxy(new NextRequest(`https://${host}${caminho}`, { headers: new Headers({ host }) }));
  }

  it("sem sessão, a `/` do host principal passa direto para a página", async () => {
    for (const host of ["useconnect.com.br", "www.useconnect.com.br", "UseConnect.com.br:443"]) {
      const res = await visitar(host, "/");
      expect(res.headers.get("location")).toBeNull();
      expect(res.headers.get("x-middleware-next")).toBe("1");
    }
  });

  it("no app. e nos setores, a `/` sem sessão pede sessão (pela renovação, que leva ao login)", async () => {
    for (const host of ["app.useconnect.com.br", "bpo.useconnect.com.br"]) {
      const res = await visitar(host, "/");
      expect(new URL(res.headers.get("location")!).pathname).toBe("/api/auth/renovar");
    }
  });

  it("só a `/`: o resto do host principal continua pedindo sessão", async () => {
    for (const caminho of ["/home", "/empresas", "/configuracoes"]) {
      const res = await visitar("useconnect.com.br", caminho);
      expect(new URL(res.headers.get("location")!).pathname).toBe("/api/auth/renovar");
    }
    const api = await visitar("useconnect.com.br", "/api/qualquer");
    expect(api.status).toBe(401);
  });

  it("sem APP_DOMAIN, nenhum host vira site", async () => {
    delete process.env.APP_DOMAIN;
    const res = await visitar("useconnect.com.br", "/");
    expect(new URL(res.headers.get("location")!).pathname).toBe("/api/auth/renovar");
  });

  it("cabeçalhos de identidade forjados não passam nem na `/` do site", async () => {
    const res = await proxy(
      new NextRequest("https://useconnect.com.br/", {
        headers: new Headers({ host: "useconnect.com.br", "x-tenant-id": "escritorio-b", "x-user-role": "SUPER_ADMIN" }),
      }),
    );
    expect(identidade(res)).toMatchObject({ escritorio: null, papel: null });
  });
});

describe("o link público de pedido (09/11/2026)", () => {
  const LINK = "/pedido/escritorio/0b8a3f4e-2c1d-4e5f-9a6b-7c8d9e0f1a2b";

  it("abre sem sessão — quem pede ainda não é cliente", async () => {
    const res = await proxy(new NextRequest(`http://localhost${LINK}`));
    expect(res.headers.get("location")).toBeNull();
    expect(res.headers.get("x-middleware-next")).toBe("1");
  });

  it("e não leva identidade forjada para a página", async () => {
    const res = await proxy(
      new NextRequest(`http://localhost${LINK}`, { headers: new Headers({ "x-tenant-id": "escritorio-b", "x-user-role": "SUPER_ADMIN" }) }),
    );
    expect(identidade(res)).toMatchObject({ escritorio: null, papel: null });
  });

  it("só o prefixo do link: `/pedidos` segue pedindo sessão", async () => {
    const res = await proxy(new NextRequest("http://localhost/pedidos"));
    expect(new URL(res.headers.get("location")!).pathname).toBe("/api/auth/renovar");
  });
});

describe("o /robots.txt do Connect (07/12/2026, BUG-1168)", () => {
  it("abre sem sessão, em vez de mandar para o login", async () => {
    const res = await proxy(new NextRequest("http://localhost/robots.txt"));
    expect(res.headers.get("location")).toBeNull();
    expect(res.headers.get("x-middleware-next")).toBe("1");
  });

  it("por igualdade: o que só começa com /robots.txt segue pedindo sessão", async () => {
    const res = await proxy(new NextRequest("http://localhost/robots.txt.bak"));
    expect(new URL(res.headers.get("location")!).pathname).toBe("/api/auth/renovar");
  });
});

describe("CSP com nonce nas telas (04/12/2026)", () => {
  it("a tela recebe a política com nonce, sem 'unsafe-inline' nos scripts, e o nonce segue para o render", async () => {
    const res = await abrir("/home", COMUM);
    const csp = res.headers.get("content-security-policy") ?? "";
    const nonce = res.headers.get("x-middleware-request-x-nonce");
    expect(nonce).toBeTruthy();
    expect(csp).toContain(`'nonce-${nonce}'`);
    expect(csp).not.toMatch(/script-src[^;]*'unsafe-inline'/);
    // O Next lê o nonce do cabeçalho do pedido: a mesma política vai adiante.
    expect(res.headers.get("x-middleware-request-content-security-policy")).toBe(csp);
  });

  it("cada requisição tem o seu nonce", async () => {
    const a = (await abrir("/home", COMUM)).headers.get("x-middleware-request-x-nonce");
    const b = (await abrir("/home", COMUM)).headers.get("x-middleware-request-x-nonce");
    expect(a).not.toBe(b);
  });

  it("o redirecionamento para o login também leva a política", async () => {
    const res = await proxy(new NextRequest("http://localhost/home"));
    expect(res.headers.get("content-security-policy")).toContain("'strict-dynamic'");
  });

  it("rota de API não recebe a política das telas (a dela é fixa, no next.config)", async () => {
    const res = await abrir("/api/qualquer", COMUM);
    expect(res.headers.get("content-security-policy")).toBeNull();
    expect(res.headers.get("x-middleware-request-x-nonce")).toBeNull();
  });
});
