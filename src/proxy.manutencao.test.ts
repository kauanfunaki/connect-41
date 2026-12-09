import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import jwt from "jsonwebtoken";
import { NextRequest } from "next/server";
import { proxy } from "./proxy";
import { esquecerTelasEmManutencaoDoProxy } from "@/lib/manutencao/noProxy";
import { COOKIE_DE_ENTRADA, COOKIE_DE_TESTE } from "@/lib/manutencao/regras";

// Telas em manutenção vistas de fora (13/11/2026): quem abre uma tela em
// manutenção recebe o aviso no mesmo endereço (reescrita para
// /manutencao?tela=…) — todos, inclusive quem conserta, que só entra depois
// de "Abrir para testar"; ação (POST), API e falha da lista nunca bloqueiam.

const CHAVE = "chave-de-teste";

beforeAll(() => {
  process.env.JWT_ACCESS_SECRET = CHAVE;
  delete process.env.APP_DOMAIN;
  delete process.env.SECTOR_HOST_SUFFIX_ANTIGO;
});

type Token = { sub: string; tenantId: string; role: string; sectors: string[]; accessibleTenants?: string[] };

const FISCAL: Token = { sub: "u1", tenantId: "escritorio-a", role: "SECTOR_USER", sectors: ["fiscal"], accessibleTenants: [] };
const CONSERTAM: Token[] = [
  { ...FISCAL, sectors: ["fiscal", "tech"] },
  { ...FISCAL, role: "ADMIN", sectors: ["tech"] },
  { ...FISCAL, role: "SUPER_ADMIN", sectors: [] },
];
/** O id da manutenção de Documentos fiscais, na lista que a rota devolve. */
const MANUTENCAO = "5b1e7c2a-3f4d-4e6a-9b8c-0d1e2f3a4b5c";

const lista = vi.fn<(url: string) => Promise<Response>>();

beforeEach(() => {
  esquecerTelasEmManutencaoDoProxy();
  lista.mockReset();
  lista.mockResolvedValue(Response.json({ telas: [{ codigo: "fiscal_documentos", id: MANUTENCAO }] }));
  vi.stubGlobal("fetch", vi.fn((url: URL | string) => lista(String(url))));
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function abrir(caminho: string, token: Token, opcoes: { metodo?: string; cabecalhos?: Record<string, string>; cookie?: string } = {}) {
  const cookie = [`access_token=${jwt.sign(token, CHAVE)}`, opcoes.cookie].filter(Boolean).join("; ");
  const headers = new Headers({ ...opcoes.cabecalhos, cookie });
  return proxy(new NextRequest(`http://localhost${caminho}`, { method: opcoes.metodo ?? "GET", headers }));
}

/** Para onde o proxy reescreveu, ou `null` quando seguiu para a tela pedida. */
function reescrita(res: Response): string | null {
  const destino = res.headers.get("x-middleware-rewrite");
  if (!destino) return null;
  const url = new URL(destino);
  return `${url.pathname}${url.search}`;
}

/** O valor que a resposta grava num cookie ("" quando apaga), ou `null` quando não mexe nele. */
function cookieNaResposta(res: Response, nome: string): string | null {
  const linha = res.headers.getSetCookie().find((c) => c.startsWith(`${nome}=`));
  if (!linha) return null;
  return decodeURIComponent(linha.split(";")[0].slice(nome.length + 1));
}

describe("tela em manutenção no proxy", () => {
  it("quem é do setor recebe o aviso no lugar da tela, com a identidade de sempre", async () => {
    const res = await abrir("/documentos-fiscais", FISCAL);
    expect(reescrita(res)).toBe("/manutencao?tela=fiscal_documentos");
    expect(res.headers.get("x-middleware-request-x-tenant-id")).toBe("escritorio-a");
    expect(lista).toHaveBeenCalledWith("http://localhost/api/manutencao/telas");
  });

  it("vale para o que mora dentro da tela e para a navegação pelo menu (RSC), mantendo a busca", async () => {
    const res = await abrir("/documentos-fiscais/abc?_rsc=1x2y", FISCAL, { cabecalhos: { rsc: "1" } });
    expect(reescrita(res)).toBe("/manutencao?_rsc=1x2y&tela=fiscal_documentos");
  });

  it("tela fora da lista abre normalmente", async () => {
    expect(reescrita(await abrir("/pagar", FISCAL))).toBeNull();
  });

  it("bloqueia também quem conserta: Tech, administrador da Tech e super admin veem o aviso", async () => {
    for (const quem of CONSERTAM) {
      expect(reescrita(await abrir("/documentos-fiscais", quem)), quem.role).toBe("/manutencao?tela=fiscal_documentos");
    }
  });

  it("tela em teste (04/12/2026, FUN-1038) abre para qualquer um, sem mexer nos cookies", async () => {
    lista.mockResolvedValue(Response.json({ telas: [{ codigo: "fiscal_documentos", id: MANUTENCAO, modo: "teste" }] }));
    for (const quem of [FISCAL, ...CONSERTAM]) {
      const res = await abrir("/documentos-fiscais", quem, { cookie: `${COOKIE_DE_TESTE}=${MANUTENCAO}` });
      expect(reescrita(res), quem.role).toBeNull();
      expect(cookieNaResposta(res, COOKIE_DE_TESTE), quem.role).toBeNull();
    }
    expect(lista).toHaveBeenCalledTimes(1);
  });

  it("com uma tela em teste e outra bloqueada, só a bloqueada mostra o aviso", async () => {
    lista.mockResolvedValue(
      Response.json({
        telas: [
          { codigo: "fiscal_documentos", id: MANUTENCAO, modo: "bloqueio" },
          { codigo: "bpo_contas_pagar", id: "99999999-9999-4999-8999-999999999999", modo: "teste" },
        ],
      }),
    );
    expect(reescrita(await abrir("/pagar", FISCAL))).toBeNull();
    expect(reescrita(await abrir("/documentos-fiscais", FISCAL))).toBe("/manutencao?tela=fiscal_documentos");
  });

  it("quem conserta e abriu para testar entra na tela pelo passe, e o passe é gasto", async () => {
    const cookie = `${COOKIE_DE_TESTE}=${MANUTENCAO}; ${COOKIE_DE_ENTRADA}=${MANUTENCAO}`;
    for (const quem of CONSERTAM) {
      const res = await abrir("/documentos-fiscais", quem, { cookie });
      expect(reescrita(res), quem.role).toBeNull();
      expect(cookieNaResposta(res, COOKIE_DE_ENTRADA), quem.role).toBe("");
    }
  });

  it("dentro da tela, os pedidos que vêm dela seguem abrindo — inclusive o que mora dentro dela", async () => {
    const cookie = `${COOKIE_DE_TESTE}=${MANUTENCAO}`;
    const cabecalhos = { referer: "http://localhost/documentos-fiscais?pagina=2" };
    for (const quem of CONSERTAM) {
      expect(reescrita(await abrir("/documentos-fiscais", quem, { cookie, cabecalhos })), quem.role).toBeNull();
      expect(reescrita(await abrir("/documentos-fiscais/abc?_rsc=1", quem, { cookie, cabecalhos: { ...cabecalhos, rsc: "1" } })), quem.role).toBeNull();
    }
  });

  it("entrando de novo (de fora, sem passe), o aviso volta e o teste sai do cookie (bug-833)", async () => {
    const outra = "99999999-9999-4999-8999-999999999999";
    for (const referer of [undefined, "http://localhost/home", "http://localhost/pagar"]) {
      const res = await abrir("/documentos-fiscais", CONSERTAM[0], {
        cookie: `${COOKIE_DE_TESTE}=${outra},${MANUTENCAO}`,
        cabecalhos: referer ? { referer } : {},
      });
      expect(reescrita(res), referer).toBe("/manutencao?tela=fiscal_documentos");
      expect(cookieNaResposta(res, COOKIE_DE_TESTE), referer).toBe(outra);
    }
    const sozinha = await abrir("/documentos-fiscais", CONSERTAM[0], { cookie: `${COOKIE_DE_TESTE}=${MANUTENCAO}` });
    expect(cookieNaResposta(sozinha, COOKIE_DE_TESTE)).toBe("");
  });

  it("prefetch de fora mostra o aviso sem mexer nos cookies; com passe, abre sem gastá-lo", async () => {
    const semPasse = await abrir("/documentos-fiscais", CONSERTAM[0], { cookie: `${COOKIE_DE_TESTE}=${MANUTENCAO}`, cabecalhos: { "next-router-prefetch": "1" } });
    expect(reescrita(semPasse)).toBe("/manutencao?tela=fiscal_documentos");
    expect(cookieNaResposta(semPasse, COOKIE_DE_TESTE)).toBeNull();
    const comPasse = await abrir("/documentos-fiscais", CONSERTAM[0], {
      cookie: `${COOKIE_DE_TESTE}=${MANUTENCAO}; ${COOKIE_DE_ENTRADA}=${MANUTENCAO}`,
      cabecalhos: { "sec-purpose": "prefetch" },
    });
    expect(reescrita(comPasse)).toBeNull();
    expect(cookieNaResposta(comPasse, COOKIE_DE_ENTRADA)).toBeNull();
  });

  it("o passe e o Referer de dentro não abrem sem o cookie de teste", async () => {
    const res = await abrir("/documentos-fiscais", CONSERTAM[0], {
      cookie: `${COOKIE_DE_ENTRADA}=${MANUTENCAO}`,
      cabecalhos: { referer: "http://localhost/documentos-fiscais" },
    });
    expect(reescrita(res)).toBe("/manutencao?tela=fiscal_documentos");
  });

  it("o cookie de teste não abre para quem é só do setor", async () => {
    const res = await abrir("/documentos-fiscais", FISCAL, { cookie: `${COOKIE_DE_TESTE}=${MANUTENCAO}` });
    expect(reescrita(res)).toBe("/manutencao?tela=fiscal_documentos");
  });

  it("o administrador de fora da Tech não abre, nem com o cookie e o passe (09/12/2026, FUN-1169)", async () => {
    const adminDeFora: Token = { ...FISCAL, role: "ADMIN", sectors: ["fiscal"] };
    const res = await abrir("/documentos-fiscais", adminDeFora, { cookie: `${COOKIE_DE_TESTE}=${MANUTENCAO}; ${COOKIE_DE_ENTRADA}=${MANUTENCAO}` });
    expect(reescrita(res)).toBe("/manutencao?tela=fiscal_documentos");
    expect(cookieNaResposta(res, COOKIE_DE_ENTRADA)).toBeNull();
  });

  it("teste de uma manutenção antiga não vale: liberada e colocada de novo, bloqueia outra vez", async () => {
    const antiga = "99999999-9999-4999-8999-999999999999";
    const res = await abrir("/documentos-fiscais", CONSERTAM[0], { cookie: `${COOKIE_DE_TESTE}=${antiga}` });
    expect(reescrita(res)).toBe("/manutencao?tela=fiscal_documentos");
  });

  it("ação (POST) e API seguem: quem estava com a tela aberta termina o que fazia", async () => {
    expect(reescrita(await abrir("/documentos-fiscais", FISCAL, { metodo: "POST" }))).toBeNull();
    expect(reescrita(await abrir("/api/documentos-fiscais", FISCAL))).toBeNull();
    expect(lista).not.toHaveBeenCalled();
  });

  it("endereço que não é de tela de setor não pergunta a lista", async () => {
    await abrir("/home", FISCAL);
    await abrir("/empresas", FISCAL);
    expect(lista).not.toHaveBeenCalled();
  });

  it("a lista fora do ar não bloqueia nada", async () => {
    lista.mockRejectedValue(new Error("ECONNREFUSED"));
    expect(reescrita(await abrir("/documentos-fiscais", FISCAL))).toBeNull();
    lista.mockResolvedValue(new Response("erro", { status: 500 }));
    esquecerTelasEmManutencaoDoProxy();
    expect(reescrita(await abrir("/documentos-fiscais", FISCAL))).toBeNull();
  });

  it("na produção (https://0.0.0.0:3000, do x-forwarded-proto), pergunta ao próprio servidor em http e bloqueia", async () => {
    const headers = new Headers({ cookie: `access_token=${jwt.sign(FISCAL, CHAVE)}`, "x-forwarded-proto": "https" });
    const res = await proxy(new NextRequest("https://0.0.0.0:3000/documentos-fiscais", { headers }));
    expect(lista).toHaveBeenCalledWith("http://127.0.0.1:3000/api/manutencao/telas");
    expect(reescrita(res)).toBe("/manutencao?tela=fiscal_documentos");
  });

  it("a pergunta leva a sessão de quem abre, para a rota saber o escritório", async () => {
    const fetchEspiado = vi.fn(async (_url: URL | string, init?: RequestInit) => {
      expect(new Headers(init?.headers).get("cookie")).toMatch(/^access_token=.+; active_tenant_id=escritorio-b$/);
      return Response.json({ telas: [] });
    });
    vi.stubGlobal("fetch", fetchEspiado);
    const headers = new Headers({ cookie: `access_token=${jwt.sign(FISCAL, CHAVE)}; active_tenant_id=escritorio-b` });
    await proxy(new NextRequest("http://localhost/documentos-fiscais", { headers }));
    expect(fetchEspiado).toHaveBeenCalledTimes(1);
  });
});
