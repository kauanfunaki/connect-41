import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CampoDeEmpresa } from "./CampoDeEmpresa";
import { EmpresaNaCelula } from "./EmpresaNaCelula";
import { Selo } from "@/components/ui/Selo";
import { opcoesDeEmpresa } from "@/lib/empresas/opcoesDoSeletor";

beforeAll(() => ((globalThis as { React?: typeof React }).React = React));
afterAll(() => delete (globalThis as { React?: typeof React }).React);

// Dados de exemplo, sem empresa de verdade.
const opcoes = opcoesDeEmpresa([
  { id: "m1", nome: "Exemplo Matriz", cnpj: "00000000000100" },
  { id: "f1", nome: "Exemplo Filial", cnpj: "00000000000200", parentCompanyId: "m1" },
]);

type Props = React.ComponentProps<typeof CampoDeEmpresa>;
const html = (p: Partial<Props> = {}) => renderToStaticMarkup(React.createElement(CampoDeEmpresa, { id: "empresa", name: "companyId", opcoes, ...p }));

// Escolha 19.4 do Kauan (08/12/2026): todo campo de empresa em formulário.
describe("CampoDeEmpresa", () => {
  it("o valor vai pelo nome num campo escondido, como no SearchableSelect", () => {
    const h = html({ defaultValue: "f1" });
    expect(h).toContain('<input type="hidden" name="companyId" value="f1"/>');
    // O campo à vista mostra a escolhida, e é a busca (combobox).
    expect(h).toMatch(/role="combobox"[^>]*value="Exemplo Filial"|value="Exemplo Filial"[^>]*role="combobox"/);
  });

  it("sem escolha, o texto do campo pede o nome ou o CNPJ", () => {
    const h = html();
    expect(h).toContain('<input type="hidden" name="companyId" value=""/>');
    expect(h).toContain('placeholder="Digite o nome ou o CNPJ…"');
  });

  it("com a escolhida, o logo (ou as iniciais) no lugar da lupa", () => {
    expect(html({ defaultValue: "m1" })).toContain(">EM<");
    expect(html()).toContain("lucide-search");
  });

  it("a filial vem recuada embaixo da matriz, com o CNPJ na busca", () => {
    expect(opcoes.map((o) => [o.value, o.recuo, o.busca])).toEqual([
      ["m1", false, "00000000000100"],
      ["f1", true, "00000000000200"],
    ]);
  });
});

// Tema 10A (08/12/2026): a empresa numa coluna de outra lista e o selo neutro com ponto.
describe("EmpresaNaCelula e Selo com ponto", () => {
  it("a empresa em texto, com as iniciais e o sublinhado só no passar do mouse", () => {
    const h = renderToStaticMarkup(React.createElement(EmpresaNaCelula, { nome: "Exemplo Matriz", href: "/empresa-1" }));
    expect(h).toContain('href="/empresa-1"');
    expect(h).toContain("text-fg hover:underline");
    expect(h).not.toContain("text-brand ");
    expect(h).not.toContain('text-brand"');
    expect(h).toContain(">EM<");
  });

  it("o selo fica neutro e só o ponto leva a cor", () => {
    const h = renderToStaticMarkup(React.createElement(Selo, { tom: "neutro", ponto: "var(--c41-grupo-financeiro)" } as React.ComponentProps<typeof Selo>, "Financeiro"));
    expect(h).toContain("bg-surface-2 text-fg-muted");
    expect(h).toContain('style="background-color:var(--c41-grupo-financeiro)"');
    expect(h).toContain('aria-hidden="true"');
  });
});
