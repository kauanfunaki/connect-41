import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SetoresDaPessoa } from "./SetoresDaPessoa";

beforeAll(() => (globalThis as { React?: typeof React }).React = React);
afterAll(() => delete (globalThis as { React?: typeof React }).React);

const SETORES = [
  { code: "contabil", label: "Contábil", color: "#111111" },
  { code: "fiscal", label: "Fiscal", color: "#222222" },
  { code: "dp", label: "DP", color: "#333333" },
  { code: "societario", label: "Societário", color: "#444444" },
  { code: "bpo", label: "BPO", color: "#555555" },
];
type Props = React.ComponentProps<typeof SetoresDaPessoa>;
const html = (props: Partial<Props>) => renderToStaticMarkup(React.createElement(SetoresDaPessoa, { role: "SECTOR_USER", setores: SETORES, ...props } as Props));

// "Todos os setores" para quem vê o escritório inteiro (02/12/2026, melhoria-974).
describe("SetoresDaPessoa", () => {
  it.each(["SUPER_ADMIN", "ADMIN", "READONLY"] as const)("%s aparece com Todos os setores, sem a lista do cadastro", (role) => {
    const h = html({ role });
    expect(h).toContain("Todos os setores");
    expect(h).not.toContain("Contábil");
    expect(h).not.toContain("Fiscal");
  });

  it("os outros papéis, um chip por setor", () => {
    const h = html({ role: "SECTOR_ADMIN" });
    expect(h).not.toContain("Todos os setores");
    for (const s of SETORES) expect(h).toContain(s.label);
  });

  it("com `max`, o resto vira +N com os nomes na dica do app (focável)", () => {
    const h = html({ max: 3 });
    expect(h).toContain("Contábil");
    expect(h).toContain("DP");
    expect(h).toMatch(/<button type="button" data-dica="Societário, BPO" aria-label="Mais 2: Societário, BPO"[^>]*>\+2<\/button>/);
    expect(h).not.toContain("title=");
  });

  it("sem setor, o vazio (padrão: travessão)", () => {
    expect(html({ setores: [] })).toContain("—");
    expect(html({ setores: [], vazio: "Nenhum setor" })).toBe("Nenhum setor");
  });

  it("`semCaixa` devolve os chips soltos, para uma fileira que já tem a sua", () => {
    expect(html({ role: "ADMIN", semCaixa: true })).not.toMatch(/^<span class="inline-flex flex-wrap/);
    expect(html({ role: "ADMIN" })).toMatch(/^<span class="inline-flex flex-wrap/);
  });
});
