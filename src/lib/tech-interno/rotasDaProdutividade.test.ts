import { describe, expect, it } from "vitest";
// O mesmo casamento de caminho que o Next usa nos `redirects()` do next.config.
// @ts-expect-error -- o Next embute o path-to-regexp sem publicar os tipos dele
import { compile, match } from "next/dist/compiled/path-to-regexp";
import nextConfig from "../../../next.config";
import { MODULE_ROUTES } from "@/lib/module-catalog";
import { ROTA_PRODUTIVIDADE, ROTAS_DA_PRODUTIVIDADE, ROTAS_DO_GITHUB } from "./rotasDaProdutividade";

// Produtividade da Tech (05/11/2026): o endereço novo e o `/github` antigo.

async function destinoDe(caminho: string): Promise<string | null> {
  const regras = (await nextConfig.redirects?.()) ?? [];
  for (const r of regras) {
    const achou = match(r.source, { decode: decodeURIComponent })(caminho);
    if (achou) return compile(r.destination)(achou.params as Record<string, string | string[]>);
  }
  return null;
}

// Desde 02/12/2026 (melhoria-956): só o GitHub (Geral + repositórios + Times e
// cores); a aba Pessoas saiu para o Resumo do Controle interno.
describe("os endereços antigos", () => {
  it.each([
    ["/produtividade", "/produtividade/github"],
    ["/github", "/produtividade/github"],
    ["/github/repositorios", "/produtividade/github/repositorios"],
    ["/github/desenvolvedores", "/controle-interno/resumo"],
    ["/github/times", "/produtividade/github/times"],
    ["/produtividade/github/desenvolvedores", "/controle-interno/resumo"],
    ["/produtividade/pessoas", "/controle-interno/resumo"],
    ["/produtividade/pessoas/times", "/produtividade/github/times"],
  ])("%s vai para %s", async (de, para) => {
    expect(await destinoDe(de)).toBe(para);
  });

  it("cada visão do painel do GitHub tem a sua tela", () => {
    expect(ROTAS_DO_GITHUB).toEqual({
      general: "/produtividade/github",
      repositories: "/produtividade/github/repositorios",
      teams: "/produtividade/github/times",
    });
  });

  it("a API e as telas de hoje não são redirecionadas", async () => {
    for (const caminho of ["/api/github", "/api/github/events", ...Object.values(ROTAS_DA_PRODUTIVIDADE), ...Object.values(ROTAS_DO_GITHUB), "/githubber"]) {
      expect(await destinoDe(caminho)).toBeNull();
    }
  });
});

describe("o endereço da Produtividade", () => {
  // O endereço do módulo fica na raiz: o menu acende o item em qualquer aba
  // (`/produtividade/…`), e a raiz abre a aba de entrada.
  it("o módulo abre no GitHub", async () => {
    expect(MODULE_ROUTES.tech_github_contributions).toBe(ROTA_PRODUTIVIDADE);
    expect(await destinoDe(ROTA_PRODUTIVIDADE)).toBe(ROTAS_DA_PRODUTIVIDADE.github);
  });

  it("é uma tela só: o GitHub (a aba Pessoas foi para o Resumo)", () => {
    expect(Object.keys(ROTAS_DA_PRODUTIVIDADE)).toEqual(["github"]);
  });

  it("só o endereço exato redireciona; as telas de dentro, não", async () => {
    for (const caminho of ["/produtividade/github/times", "/produtividade/github/repositorios", "/produtividade-x"]) {
      expect(await destinoDe(caminho)).toBeNull();
    }
  });
});
