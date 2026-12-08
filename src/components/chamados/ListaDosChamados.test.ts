import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: () => {}, refresh: () => {}, push: () => {} }), useSearchParams: () => new URLSearchParams(globalThis.__busca ?? ""), usePathname: () => "/chamados" }));
vi.mock("@/app/(app)/chamados/actions", () => ({ descartar: async () => ({ ok: true }), mudar: async () => ({ ok: true }) }));
declare global { var __busca: string | undefined; }

import { CartaoDoChamado } from "./CartaoDoChamado";
import { ControlesBuscaChamados, exemploDaBusca } from "./ControlesBuscaChamados";
import { RascunhosDoCabecalho } from "./RascunhosDoCabecalho";

beforeAll(() => vi.stubGlobal("React", React));
afterAll(() => vi.unstubAllGlobals());

const agora = new Date("2026-12-03T15:00:00.000Z");
const atividade = (id: string, texto: string, hora: string) => ({ id, texto, quando: new Date(`2026-12-03T${hora}:00.000Z`) });
const cartao = (atividades: ReturnType<typeof atividade>[]) => renderToStaticMarkup(React.createElement(CartaoDoChamado, {
  id: "t1", numero: 45, titulo: "Impressora do fiscal", status: "EM_ANDAMENTO", prioridade: "MEDIA", version: 0, criadoEm: agora,
  categoria: "Infraestrutura › Hardware", corCategoria: "#336699", setor: { rotulo: "Fiscal", cor: "#996633" }, responsaveis: [],
  atividades, ultimaAtividade: atividades[0]?.quando ?? agora, suaVez: false, agora,
}));

describe("CartaoDoChamado — situação e último acontecimento (MEL-1010)", () => {
  it("o painel mostra só o último acontecimento; os outros ficam na faixa fechada", () => {
    const h = cartao([atividade("e3", "Suporte comentou", "14:00"), atividade("e2", "Suporte assumiu o chamado", "13:00"), atividade("e1", "Requerente abriu o chamado", "12:00")]);
    expect(h).toContain("Suporte comentou");
    expect(h).toContain("Ver atividade (2)");
    expect(h).toContain('aria-expanded="false"');
    // A faixa existe, escondida até abrir.
    expect(h).toMatch(/<div id="[^"]+" hidden=""[^>]*md:col-span-2/);
    expect(h.indexOf("Suporte assumiu o chamado")).toBeGreaterThan(h.indexOf("Ver atividade (2)"));
  });
  it("com um acontecimento só, não há o que abrir", () => {
    const h = cartao([atividade("e1", "Requerente abriu o chamado", "12:00")]);
    expect(h).toContain("Requerente abriu o chamado");
    expect(h).not.toContain("Ver atividade");
  });
  // Notion 07/12, ponto 30: a data no texto secundário, e os dados do pé ocupando a largura.
  it("a data do acontecimento no texto secundário, e os dados do pé crescem por igual", () => {
    const h = cartao([atividade("e1", "Requerente abriu o chamado", "12:00")]);
    expect(h).toMatch(/<time[^>]*class="[^"]*text-helper text-fg-secondary tabular-nums"/);
    expect(h).toContain('class="flex min-w-max flex-1 flex-col gap-0.5"');
  });
  // Escolha A do tema 9 (MEL-1207): a data em 13 px com o relógio; a Equipe por último, à direita.
  it("a data com o relógio, e a Equipe no fim do pé, encostada à direita", () => {
    const h = cartao([atividade("e1", "Requerente abriu o chamado", "12:00")]);
    expect(h).toMatch(/<time[^>]*><svg[^>]*lucide-clock/);
    const pe = h.slice(h.indexOf("<dl"), h.indexOf("</dl>"));
    expect(pe.indexOf(">Prioridade<")).toBeLessThan(pe.indexOf(">Aberto em<"));
    expect(pe.indexOf(">Aberto em<")).toBeLessThan(pe.indexOf(">Equipe<"));
    expect(pe).toContain('class="flex min-w-max flex-1 flex-col gap-0.5 items-end text-right"><dt class="text-micro text-fg-muted">Equipe<');
  });
  it("sem acontecimento, diz isso", () => {
    expect(cartao([])).toContain("Nenhuma atividade registrada.");
  });
});

describe("Topo da lista (MEL-1011)", () => {
  it("“Atribuídos a mim” mora no Filtros, e não numa pílula", () => {
    globalThis.__busca = "";
    const h = renderToStaticMarkup(React.createElement(ControlesBuscaChamados, { atribuidos: true, escopos: ["chamado", "responsavel"] }));
    expect(h).toContain("Filtros");
    expect(h).not.toContain("aria-pressed");
    expect(h).toContain('aria-label="Buscar chamados"');
  });
  // Notion 07/12, ponto 30: sem o seletor "Buscar em"; a caixa procura em tudo e o exemplo diz onde.
  it("a busca não tem mais o seletor de onde procurar", () => {
    globalThis.__busca = "em=setor";
    const h = renderToStaticMarkup(React.createElement(ControlesBuscaChamados, { atribuidos: true, escopos: ["chamado", "solicitante", "setor", "responsavel"] }));
    expect(h).not.toContain("Buscar em");
    expect(h).not.toContain("<select");
    expect(h).toContain('placeholder="Título, CHA-45, pessoa ou setor"');
  });
  it("o exemplo da busca segue o que o papel alcança", () => {
    expect(exemploDaBusca(["chamado"])).toBe("Título, descrição ou CHA-45");
    expect(exemploDaBusca(["chamado", "solicitante"])).toBe("Título, CHA-45 ou pessoa");
    expect(exemploDaBusca(["chamado", "solicitante", "setor", "responsavel"])).toBe("Título, CHA-45, pessoa ou setor");
  });
  it("com “Atribuídos a mim” ligado, o Filtros mostra a contagem", () => {
    globalThis.__busca = "meus=1";
    expect(renderToStaticMarkup(React.createElement(ControlesBuscaChamados, { atribuidos: true, escopos: ["chamado"] }))).toContain("Filtros, 1 ligado");
  });
  it("quem só pede não tem Filtros vazio", () => {
    globalThis.__busca = "";
    expect(renderToStaticMarkup(React.createElement(ControlesBuscaChamados, { atribuidos: false, escopos: ["chamado"] }))).not.toContain("Filtros");
  });
  it("“Rascunhos (N)” só aparece com rascunho", () => {
    expect(renderToStaticMarkup(React.createElement(RascunhosDoCabecalho, { rascunhos: [] }))).toBe("");
    const h = renderToStaticMarkup(React.createElement(RascunhosDoCabecalho, { rascunhos: [{ id: "r1", titulo: "Acesso ao sistema", salvoEm: "03/12/2026 10:00" }, { id: "r2", titulo: "Novo chamado", salvoEm: "02/12/2026 09:00" }] }));
    expect(h).toContain("Rascunhos (2)");
    expect(h).toContain('aria-expanded="false"');
  });
});

describe("Chamados trazidos do Hub (MIG-1189)", () => {
  it("o cartão do chamado do Hub tem a marca discreta da origem", () => {
    const comOrigem = renderToStaticMarkup(React.createElement(CartaoDoChamado, {
      id: "t2", numero: 46, titulo: "VPN caiu", status: "RESOLVIDO", prioridade: "MEDIA", version: 0, criadoEm: agora,
      categoria: "Infraestrutura › VPN", corCategoria: "#336699", setor: { rotulo: "Fiscal", cor: "#996633" }, responsaveis: [],
      atividades: [], ultimaAtividade: agora, suaVez: false, agora, origem: "Hub",
    }));
    expect(comOrigem).toContain("Origem: </span>Hub");
    expect(comOrigem).toContain('data-dica="Trazido do Hub"');
    expect(cartao([])).not.toContain("Origem:");
  });
  it("o Filtros ganha a Origem só para quem vê chamado do Hub", () => {
    globalThis.__busca = "";
    expect(renderToStaticMarkup(React.createElement(ControlesBuscaChamados, { atribuidos: false, escopos: ["chamado"], doHub: true }))).toContain("Filtros");
    globalThis.__busca = "origem=hub";
    expect(renderToStaticMarkup(React.createElement(ControlesBuscaChamados, { atribuidos: true, escopos: ["chamado"], doHub: true }))).toContain("Filtros, 1 ligado");
    globalThis.__busca = "";
    expect(renderToStaticMarkup(React.createElement(ControlesBuscaChamados, { atribuidos: false, escopos: ["chamado"], doHub: false }))).not.toContain("Filtros");
  });
});
