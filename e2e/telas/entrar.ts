import { closeSync, fstatSync, openSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, type Page } from "@playwright/test";

// O login de teste (04/12/2026, MEL-1044): entra pela tela de verdade, com as
// contas de `e2e/perfis.json` e a senha E2E_SENHA, e guarda a sessão em
// `e2e/.auth/<perfil>.json` (storageState do Playwright). Reaproveitável por
// qualquer teste que precise de uma sessão — a bateria de isolamento entre
// escritórios (TES-1028) usa os perfis dos dois escritórios.

export type Perfil = {
  perfil: string;
  escritorio: string;
  tipo: "equipe" | "portal";
  nome: string;
  email: string;
  papel?: string;
  setores?: string[];
};

export const PASTA_AUTH = path.join(__dirname, "..", ".auth");

export function perfis(): Perfil[] {
  return (JSON.parse(readFileSync(path.join(__dirname, "..", "perfis.json"), "utf8")) as { perfis: Perfil[] }).perfis;
}

export function arquivoDaSessao(perfil: string): string {
  return path.join(PASTA_AUTH, `${perfil}.json`);
}

/** Os ids que o seed gravou (`scripts/e2e/seed.ts`), por escritório. */
export function seed(): {
  escritorios: Record<
    string,
    {
      tenantId: string;
      usuarios: Record<string, string>;
      empresas: { id: string; numero: number }[];
      pessoa: { id: string; number: number } | null;
      quadro: { id: string } | null;
      processo: { id: string; number: number } | null;
      vaga: { id: string } | null;
    }
  >;
} {
  return JSON.parse(readFileSync(path.join(PASTA_AUTH, "seed.json"), "utf8"));
}

function senha(): string {
  const s = process.env.E2E_SENHA ?? "";
  if (s.length < 12) throw new Error("Defina E2E_SENHA: a senha de teste das contas do seed.");
  return s;
}

/** O cookie da sessão: o da equipe ou o do portal (src/lib/auth/cookies.ts e portal.ts). */
const COOKIE_DA_SESSAO = { equipe: "access_token", portal: "portal_access_token" } as const;

/**
 * A sessão gravada ainda serve? O login do Connect aceita 5 tentativas por
 * e-mail a cada 15 minutos (src/lib/rateLimit.ts): rodando os testes várias
 * vezes na máquina, reaproveitar a sessão dos últimos 10 minutos evita bater
 * nesse limite. No CI cada execução começa sem sessão.
 */
function sessaoRecente(p: Perfil): boolean {
  try {
    // Data e conteúdo pelo mesmo descritor: o arquivo não troca entre olhar e ler.
    const fd = openSync(arquivoDaSessao(p.perfil), "r");
    try {
      if (Date.now() - fstatSync(fd).mtimeMs > 10 * 60_000) return false;
      const estado = JSON.parse(readFileSync(fd, "utf8")) as { cookies: { name: string }[] };
      return estado.cookies.some((c) => c.name === COOKIE_DA_SESSAO[p.tipo]);
    } finally {
      closeSync(fd);
    }
  } catch {
    return false;
  }
}

/** Entra pela tela de login (equipe em /login, cliente em /portal/login) e grava a sessão. */
export async function entrar(page: Page, p: Perfil): Promise<void> {
  if (sessaoRecente(p)) return;
  // A resposta do formulário passa por /api/auth/… antes de chegar à tela de destino.
  const saiuDoLogin = (u: URL) => !/^\/(portal\/)?login(\/|$)/.test(u.pathname) && !u.pathname.startsWith("/api/");
  if (p.tipo === "equipe") {
    await page.goto("/login");
    await page.locator('input[name="email"]').fill(p.email);
    await page.locator('input[name="password"]').fill(senha());
    await page.locator('form[action="/api/auth/login-form"] button[type="submit"]').click();
  } else {
    await page.goto("/portal/login");
    await page.locator('input[name="email"]').fill(p.email);
    await page.locator('input[name="senha"]').fill(senha());
    await page.locator('button[type="submit"]').first().click();
  }
  await page.waitForURL(saiuDoLogin, { timeout: 30_000 }).catch(async () => {
    const aviso = await page.locator('[role="alert"]').first().textContent().catch(() => null);
    throw new Error(`O login de ${p.perfil} não entrou (${page.url()})${aviso ? `: ${aviso.trim()}` : ""}`);
  });
  const cookies = await page.context().cookies();
  expect(cookies.map((c) => c.name), `o login de ${p.perfil} não deixou a sessão`).toContain(COOKIE_DA_SESSAO[p.tipo]);
  await page.context().storageState({ path: arquivoDaSessao(p.perfil) });
}
