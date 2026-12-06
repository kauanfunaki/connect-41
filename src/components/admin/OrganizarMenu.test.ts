import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { MODULE_CATALOG, MODULE_ROUTES } from "@/lib/module-catalog";
import type { OrdemDoMenu } from "@/lib/menuDoSetor";

vi.mock("@/components/ui/Toast", () => ({ useToast: () => ({ error: vi.fn(), success: vi.fn() }) }));

import { OrganizarMenu } from "./OrganizarMenu";

beforeAll(() => ((globalThis as { React?: typeof React }).React = React));
afterAll(() => delete (globalThis as { React?: typeof React }).React);

// "Ordem no menu" na alternativa B (04/12/2026, MEL-1037): colunas Posição e
// No menu, o grupo sobe e desce pela própria linha, a escondida com o selo e a
// prévia do menu ao lado.

const telas = (...codes: string[]) => codes.map((code) => ({ code, label: MODULE_CATALOG.find((m) => m.code === code)!.label, href: MODULE_ROUTES[code]! }));
// Finanças (Contas a pagar, Contas a receber e a DRE) e Relatórios (2 telas) —
// o menu do BPO desde 06/12/2026 (MEL-1150). As filhas da DRE ficam nas abas
// dela, fora do menu e do organizador.
const DO_BPO = telas("bpo_dre", "bpo_contas_pagar", "bpo_contas_receber", "bpo_tabela_dinamica", "bpo_painel_carteira", "dre_economica", "dre_analises");
const GERAL = [
  { chave: "cadastros", label: "Cadastros", filhos: [{ chave: "empresas", label: "Empresas" }, { chave: "pessoas", label: "Pessoas" }] },
  { chave: "agenda", label: "Agenda" },
];

const html = (ordem: OrdemDoMenu = { grupos: [], telas: [] }, disponivel = true) =>
  renderToStaticMarkup(
    React.createElement(OrganizarMenu, {
      setor: "BPO",
      codigoDoSetor: "bpo",
      telas: DO_BPO,
      geral: GERAL,
      ordemInicial: ordem,
      personalizada: false,
      disponivel,
      salvar: async () => null,
      restaurar: async () => null,
    }),
  );

/** O `<button>` pelo nome (o `aria-label`, que vem do `title`). */
function botao(h: string, nome: string): string {
  const tag = [...h.matchAll(/<button[^>]*>/g)].map((m) => m[0]).find((t) => t.includes(`aria-label="${nome}"`));
  if (!tag) throw new Error(`sem o botão "${nome}"`);
  return tag;
}
const desabilitado = (h: string, nome: string) => / disabled=""/.test(botao(h, nome));
/** A lista, sem a prévia. */
const lista = (h: string) => h.slice(0, h.indexOf("Como fica o menu de"));
/** A prévia do menu. */
const previa = (h: string) => h.slice(h.indexOf("Como fica o menu de"));

describe("OrganizarMenu — desenho da alternativa B", () => {
  it("as duas colunas com cabeçalho, e as duas caixas", () => {
    const h = html();
    expect(h).toContain("Geral · só mostrar ou esconder");
    expect(h).toContain("Telas de BPO");
    expect(h).toContain("Posição");
    expect(h).toContain("No menu");
  });

  it("o grupo sobe e desce pela própria linha; a linha de pé saiu", () => {
    const h = html();
    expect(h).not.toMatch(/Grupo Finanças<!-- --> no menu|Grupo Finanças no menu/);
    expect(botao(h, "Subir o grupo Finanças")).toBeTruthy();
    expect(botao(h, "Descer o grupo Relatórios")).toBeTruthy();
  });

  it("as setas nas pontas ficam desabilitadas (blocos, telas do grupo e filhas)", () => {
    const h = html();
    expect(desabilitado(h, "Subir o grupo Finanças")).toBe(true);
    expect(desabilitado(h, "Descer o grupo Finanças")).toBe(false);
    expect(desabilitado(h, "Descer DRE e orçamento")).toBe(true);
    expect(desabilitado(h, "Subir Contas a pagar")).toBe(true);
    expect(desabilitado(h, "Descer Contas a pagar")).toBe(false);
    expect(desabilitado(h, "Descer Contas a receber")).toBe(false);
    expect(desabilitado(h, "Descer Painel da carteira")).toBe(true);
    expect(lista(h)).not.toContain("DRE econômica");
  });

  it("sem o banco, tudo travado", () => {
    const h = html(undefined, false);
    expect(desabilitado(h, "Descer o grupo Finanças")).toBe(true);
    expect(desabilitado(h, "Esconder Contas a pagar do menu")).toBe(true);
  });

  it("o olho em toda linha; a escondida fica apagada e com o selo", () => {
    const h = html({ grupos: [], telas: [], ocultas: ["bpo_painel_carteira"], ocultasGeral: ["agenda"] });
    expect(botao(h, "Esconder Contas a pagar do menu")).toBeTruthy();
    expect(botao(h, "Mostrar Painel da carteira no menu")).toBeTruthy();
    expect(botao(h, "Mostrar Agenda no menu")).toBeTruthy();
    expect(botao(h, "Esconder Empresas do menu")).toBeTruthy();
    expect(lista(h).match(/>Escondida</g)).toHaveLength(2);
  });

  it("sem o ícone de cada tela na lista; com ícone na prévia", () => {
    const h = html();
    // Contas a pagar desenha o recibo; a prévia, o do grupo Finanças.
    expect(lista(h)).not.toContain("lucide-receipt");
    expect(previa(h)).toContain("lucide-landmark");
  });

  it("a prévia: decorativa, o menu como fica e o que está fora", () => {
    const h = html({ grupos: [], telas: [], ocultas: ["bpo_painel_carteira"], ocultasGeral: ["agenda"] });
    const p = previa(h);
    // O contêiner da prévia é escondido do leitor de tela.
    expect(h.slice(0, h.indexOf("Como fica o menu de")).endsWith('<div aria-hidden="true" class="min-w-0 space-y-2"><p class="c41-rotulo">')).toBe(true);
    expect(p).toContain("Cadastros");
    expect(p).not.toMatch(/>Agenda</);
    // Relatórios com uma tela só vira a tela solta, como no menu: a própria
    // tela, que se chama "Relatórios" desde 06/12/2026 (MEL-1150).
    expect(p).toContain(">Relatórios<");
    expect(p).toContain("Fora do menu: Agenda e Painel da carteira.");
  });
});
