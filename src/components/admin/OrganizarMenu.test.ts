import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { MODULE_CATALOG, MODULE_ROUTES } from "@/lib/module-catalog";
import type { OrdemDoMenu } from "@/lib/menuDoSetor";

vi.mock("@/components/ui/Toast", () => ({ useToast: () => ({ error: vi.fn(), success: vi.fn() }) }));

import { OrganizarMenu } from "./OrganizarMenu";

beforeAll(() => ((globalThis as { React?: typeof React }).React = React));
afterAll(() => delete (globalThis as { React?: typeof React }).React);

// "Ordem no menu" num seletor só (07/12/2026, Notion 07/12, ponto 4): o menu
// como fica, com as setas (Posição) e o olho (No menu) em cada linha; saíram a
// caixa "Geral · só mostrar ou esconder" e a prévia ao lado.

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
const tem = (h: string, nome: string) => h.includes(`aria-label="${nome}"`);
const desabilitado = (h: string, nome: string) => / disabled=""/.test(botao(h, nome));
/** Uma lista pelo `aria-label`, até o fim dela (sem listas de mesmo nível dentro). */
function lista(h: string, nome: string): string {
  const ini = h.indexOf(`<ul aria-label="${nome}"`);
  if (ini < 0) throw new Error(`sem a lista "${nome}"`);
  let fundo = 0;
  for (const m of h.slice(ini).matchAll(/<\/?ul\b/g)) {
    fundo += m[0] === "<ul" ? 1 : -1;
    if (fundo === 0) return h.slice(ini, ini + m.index! + 5);
  }
  throw new Error(`lista "${nome}" sem fim`);
}

describe("OrganizarMenu — um seletor só", () => {
  it("o menu com as partes Geral e do setor, as duas colunas e sem a prévia à parte", () => {
    const h = html();
    expect(h).not.toContain("só mostrar ou esconder");
    expect(h).not.toContain("Telas de BPO");
    expect(h).not.toContain("Como fica o menu de");
    expect(h).not.toContain('aria-hidden="true" class="min-w-0 space-y-2"');
    expect(h).toContain(">Geral<");
    expect(h).toContain(">BPO<");
    expect(h).toContain("Posição");
    expect(h).toContain("No menu");
    // O Geral antes do bloco do setor, como no menu.
    expect(h.indexOf('aria-label="Geral"')).toBeLessThan(h.indexOf('aria-label="Menu de BPO"'));
  });

  it("o grupo sobe e desce pela própria linha, sem olho; a linha de pé saiu", () => {
    const h = html();
    expect(h).not.toMatch(/Grupo Finanças<!-- --> no menu|Grupo Finanças no menu/);
    expect(botao(h, "Subir o grupo Finanças")).toBeTruthy();
    expect(botao(h, "Descer o grupo Relatórios")).toBeTruthy();
    expect(tem(h, "Esconder Finanças do menu")).toBe(false);
  });

  it("o Geral só tem o olho: sem setas", () => {
    const g = lista(html(), "Geral");
    expect(g).not.toContain("Subir");
    expect(g).not.toContain("Descer");
    expect(botao(g, "Esconder Cadastros do menu")).toBeTruthy();
    expect(botao(g, "Esconder Empresas do menu")).toBeTruthy();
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
    expect(h).not.toContain("DRE econômica");
  });

  it("sem o banco, tudo travado", () => {
    const h = html(undefined, false);
    expect(desabilitado(h, "Descer o grupo Finanças")).toBe(true);
    expect(desabilitado(h, "Esconder Contas a pagar do menu")).toBe(true);
    expect(desabilitado(h, "Esconder Agenda do menu")).toBe(true);
  });

  it("o olho em toda tela; a escondida fica no lugar, apagada e com o selo", () => {
    const h = html({ grupos: [], telas: [], ocultas: ["bpo_painel_carteira"], ocultasGeral: ["agenda"] });
    expect(botao(h, "Esconder Contas a pagar do menu")).toBeTruthy();
    expect(botao(h, "Mostrar Painel da carteira no menu")).toBeTruthy();
    expect(botao(h, "Mostrar Agenda no menu")).toBeTruthy();
    expect(botao(h, "Esconder Empresas do menu")).toBeTruthy();
    expect(h.match(/>Escondida</g)).toHaveLength(2);
    // Sem a frase "Fora do menu": a escondida está à vista, no lugar.
    expect(h).not.toContain("Fora do menu:");
    expect(lista(h, "Grupo Relatórios")).toContain("Painel da carteira");
  });

  it("o ícone na linha do menu; dentro do grupo, sem ícone", () => {
    const h = html();
    // O do grupo Finanças na linha dele; o recibo de Contas a pagar, não.
    expect(lista(h, "Menu de BPO")).toContain("lucide-landmark");
    expect(lista(h, "Grupo Finanças")).not.toContain("lucide-receipt");
  });

  // Escolha 19.1 do Kauan (07/12): as telas de dentro já estão logo abaixo; o "N ›" do menu repetia.
  it("sem o “N ›” ao lado do grupo", () => {
    const h = html();
    for (const parte of [lista(h, "Geral"), lista(h, "Menu de BPO")]) {
      expect(parte).not.toContain("lucide-chevron-right");
      expect(parte).not.toContain("tabular-nums");
    }
  });

  // Escolha 19.2 do Kauan (07/12): no menu real o grupo com uma tela só visível vira tela solta;
  // aqui ele segue como grupo, para a escondida ficar à vista e voltar com um clique.
  it("grupo com uma tela escondida continua como grupo no seletor", () => {
    const h = html({ grupos: [], telas: [], ocultas: ["bpo_painel_carteira"] });
    expect(botao(h, "Subir o grupo Relatórios")).toBeTruthy();
    const grupo = lista(h, "Grupo Relatórios");
    // A tela "Relatórios" (a tabela dinâmica) e a escondida, as duas dentro do grupo.
    expect(grupo).toContain(">Relatórios<");
    expect(grupo).toContain("Painel da carteira");
    expect(botao(grupo, "Mostrar Painel da carteira no menu")).toBeTruthy();
  });

  it("grupo com todas as telas escondidas fica apagado, como some do menu", () => {
    const h = html({ grupos: [], telas: [], ocultas: ["bpo_painel_carteira", "bpo_tabela_dinamica"] });
    const i = h.indexOf(">Relatórios<");
    expect(h.slice(h.lastIndexOf("<span", i), i)).toContain("text-fg-muted");
  });
});
