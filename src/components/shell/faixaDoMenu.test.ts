import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// A faixa de ícones do menu recolhido (14/10/2026). Sem navegador, o HTML do
// servidor — que é o da primeira pintura, com o cookie lido no layout: os
// itens só com ícone e com nome para o leitor de tela, o ativo igual ao da
// coluna aberta, os fios entre os blocos, o setor no topo e a faixa no Tab.

const rota = vi.hoisted(() => ({ atual: "/home" }));
vi.mock("next/navigation", () => ({
  usePathname: () => rota.atual,
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {}, prefetch: () => {}, back: () => {} }),
  useSearchParams: () => new URLSearchParams(),
}));

import { AppShell } from "./AppShell";
import { ToastProvider } from "@/components/ui/Toast";
import { classeDoItem, NavItem, ProvedorDaFaixa } from "./NavLink";
import { lerOrdemDoMenu } from "@/lib/menuDoSetor";

/** O texto sem as tags: repete até não sobrar tag (uma passada só deixaria "<scr<b>ipt" virar "<script"). */
function semTags(html: string): string {
  let antes: string;
  let texto = html;
  do {
    antes = texto;
    texto = texto.replace(/<[^>]*>/g, "");
  } while (texto !== antes);
  return texto;
}


beforeAll(() => vi.stubGlobal("React", React));
afterAll(() => vi.unstubAllGlobals());
beforeEach(() => {
  rota.atual = "/home";
});

const DP = { code: "dp", label: "DP", color: "#7C5CBF" };
const FISCAL = { code: "fiscal", label: "Fiscal", color: "#C5374B" };

type Props = React.ComponentProps<typeof AppShell>;

function casco(recolhido: boolean, extra: Partial<Props> = {}): string {
  const props: Props = {
    tenantId: "t1",
    accessibleTenants: [{ id: "t1", name: "41 Contábil", logoUrl: null }],
    sectors: [DP, FISCAL],
    activeSector: DP,
    // Duas telas reais do DP em temas diferentes (Pessoas e Jornada): pela regra
    // de 05/11/2026, grupo de uma tela só vira tela solta.
    activeSectorModules: [
      { code: "dp2_colaboradores", label: "Colaboradores", href: "/dp/colaboradores" },
      { code: "dp_horas_extras", label: "Horas extras", href: "/horas-extras" },
    ],
    telasNavegaveis: [],
    telasFixadas: [{ code: "fiscal_apuracao", label: "Apuração", href: "/sped-fiscal/motor/apuracao", setor: "Fiscal" }],
    appDomain: null,
    sectorHostSuffix: "",
    canOpenAdmin: true,
    unreadCount: 0,
    profileName: "Kauan",
    profileRoleLabel: "Administrador",
    profilePhotoUrl: null,
    menuRecolhidoInicial: recolhido,
    children: React.createElement("p", null, "conteúdo"),
    ...extra,
  };
  // Dentro do `ToastProvider`, como no layout do app: o sino avisa por toast
  // quando não consegue tirar uma notificação.
  return renderToStaticMarkup(React.createElement(ToastProvider, null, React.createElement(AppShell, props)));
}

/** Do `<aside` ao `</aside>`. */
function lateral(html: string): string {
  const inicio = html.indexOf("<aside");
  expect(inicio).toBeGreaterThanOrEqual(0);
  return html.slice(inicio, html.indexOf("</aside>", inicio) + "</aside>".length);
}

/** A tag de abertura do primeiro elemento com este `aria-label`. */
function tagCom(html: string, rotulo: string): string {
  const m = new RegExp(`<(a|button|span)[^>]*aria-label="${rotulo.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"[^>]*>`).exec(html);
  expect(m, `elemento "${rotulo}"`).not.toBeNull();
  return m![0];
}

/** A tag de abertura do link cujo texto visível é este. */
function tagDoLink(html: string, texto: string): string {
  const l = linksDoMenu(html).find((x) => x.texto === texto);
  expect(l, `link "${texto}"`).toBeDefined();
  return l!.tag;
}

/**
 * Os itens que abrem a janela ao lado (05/11/2026, opção C): a tag de abertura
 * do botão, o nome (na coluna, o texto; na faixa, o começo do aria-label), o
 * texto visível de dentro (sem as tags) e o número de telas — desde 26/11/2026
 * só no `data-telas`, que não aparece (a contagem saiu da linha e do nome).
 */
function botoesComJanela(html: string): { tag: string; nome: string; texto: string; telas: number | null }[] {
  const nav = html.slice(html.indexOf("<nav"), html.indexOf("</nav>"));
  return [...nav.matchAll(/(<button [^>]*aria-haspopup="menu"[^>]*>)([\s\S]*?)<\/button>/g)].map((m) => {
    const tag = m[1]!;
    const rotulo = /aria-label="([^"]*)"/.exec(tag)?.[1];
    const nome = rotulo ? rotulo.split(",")[0]! : (/<span class="truncate">([^<]*)<\/span>/.exec(m[2]!)?.[1] ?? "");
    const telas = /data-telas="(\d+)"/.exec(tag)?.[1];
    return { tag, nome, texto: semTags(m[2]!).trim(), telas: telas ? Number(telas) : null };
  });
}

/** O botão com janela deste nome. */
function botaoComJanela(html: string, nome: string) {
  const b = botoesComJanela(html).find((x) => x.nome === nome);
  expect(b, `botão "${nome}"`).toBeDefined();
  return b!;
}

/**
 * Os grupos do menu do setor: os botões com janela sem os do Geral, que
 * aparecem em todo setor — o Apoio, desde 10/11/2026 os Cadastros e desde
 * 26/11/2026 o Atendimento.
 */
function gruposDoSetor(html: string) {
  return botoesComJanela(html).filter((b) => !["Apoio", "Cadastros", "Atendimento"].includes(b.nome));
}

/** Os links do menu: tag de abertura e o texto visível de dentro (sem as tags). */
function linksDoMenu(html: string): { tag: string; texto: string }[] {
  const nav = html.slice(html.indexOf("<nav"), html.indexOf("</nav>"));
  return [...nav.matchAll(/(<a [^>]*>)([\s\S]*?)<\/a>/g)].map((m) => ({ tag: m[1]!, texto: semTags(m[2]!).trim() }));
}

describe("menu recolhido: a faixa de ícones", () => {
  // 04/12/2026 (MIG-1056, menu A): as áreas fiscais nos grupos da barra do SPED
  // Generator, cada um com a janela ao lado; acende o grupo da tela aberta.
  it("reúne as áreas fiscais nos grupos do SPED Generator, com as telas na janela; na faixa também", () => {
    rota.atual = "/sped-fiscal/motor/entregas";
    const modulos = [
      { code: "fiscal_classificacao", label: "Classificação", href: "/sped-fiscal/motor/classificacao" },
      { code: "fiscal_entregas", label: "SPED gerados", href: "/sped-fiscal/motor/entregas" },
      { code: "fiscal_operacao", label: "Executar", href: "/sped-fiscal/motor/operacao" },
    ];
    const aberto = lateral(casco(false, { telasFixadas: [], activeSector: FISCAL, activeSectorModules: modulos }));
    // Contribuições entra pelo Gerar arquivo, que é o Gerar SPED (fiscal_operacao). Desde o menu A
    // (06/12/2026, MEL-1132) o grupo Entrega está dentro do SPED: SPED gerados acende o SPED.
    expect(gruposDoSetor(aberto).map((g) => g.nome)).toEqual(["Dados", "SPED", "Contribuições", "Operação"]);
    const sped = botaoComJanela(aberto, "SPED");
    expect(sped.tag).toContain('aria-current="true"');
    expect(sped.telas).toBe(2);
    expect(botaoComJanela(aberto, "Operação").tag).not.toContain('aria-current="true"');
    // A janela começa fechada: as telas não estão no HTML.
    expect(aberto).not.toContain('href="/sped-fiscal/motor/entregas"');
    expect(aberto).not.toContain('href="/sped-fiscal/gerar"');

    const faixa = lateral(casco(true, { telasFixadas: [], activeSector: FISCAL, activeSectorModules: modulos }));
    expect(botaoComJanela(faixa, "SPED").tag).toContain('aria-current="true"');
    expect(faixa).not.toContain('href="/sped-fiscal/gerar"');
  });
  it("a lateral fica na tela e no Tab — sem `inert`, sem esconder do leitor de tela", () => {
    const aside = lateral(casco(true));
    const abertura = /<aside[^>]*>/.exec(aside)![0];
    expect(abertura).not.toMatch(/\sinert/);
    expect(abertura).not.toContain("aria-hidden");
    expect(abertura).toContain("lg:w-16");
    expect(aside).not.toContain('tabindex="-1"');
  });

  it("cada item é só o ícone, com o nome no aria-label e na dica à direita", () => {
    const aside = lateral(casco(true));
    const links = linksDoMenu(aside);
    // Cadastros é um grupo desde 10/11/2026: botão com a janela, e não link.
    expect(links.map((l) => /aria-label="([^"]*)"/.exec(l.tag)?.[1])).toEqual(["Início", "Meu dia", "Quadro de tarefas", "Transferências", "Agenda", "Apuração", "Colaboradores", "Horas extras"]);
    expect(botaoComJanela(aside, "Cadastros").telas).toBe(2);
    for (const l of links) {
      expect(l.texto).toBe("");
      const nome = /aria-label="([^"]*)"/.exec(l.tag)![1];
      expect(l.tag).toContain(`data-dica="${nome}"`);
      expect(l.tag).toContain('data-dica-lado="direita"');
    }
  });

  // 28/10/2026: cheio na cor da área de uso (`bg-grupo-solid`); o item sem
  // área ("marca") é a cor principal, pelo `data-grupo="marca"` do globals.css.
  it("o ativo é cheio na cor da área, com o ícone branco", () => {
    rota.atual = "/tarefas";
    const aside = lateral(casco(true));
    const ativo = tagCom(aside, "Meu dia");
    expect(ativo).toContain('aria-current="page"');
    expect(ativo).toContain('data-grupo="marca"');
    expect(ativo).toContain("text-on-brand bg-grupo-solid");
    // O portal segue com o desenho de antes.
    expect(classeDoItem(true)).toContain("text-on-brand bg-brand-solid");
    const outro = tagCom(aside, "Início");
    expect(outro).not.toContain("aria-current");
    expect(outro).not.toContain("bg-grupo-solid");
  });

  it("os títulos dos blocos viram fios — e o nome fica só para o leitor de tela", () => {
    const aside = lateral(casco(true));
    expect(aside).not.toContain("c41-rotulo");
    expect(aside.match(/data-separador/g)).toHaveLength(3); // Geral, Fixadas, DP
    for (const nome of ["Geral", "Fixadas", "DP"]) expect(aside).toContain(`<p class="sr-only">${nome}</p>`);
  });

  it("item com telas dentro (Cadastros) ganha o pontinho; os outros não", () => {
    const aside = lateral(casco(true));
    const cadastros = aside.slice(aside.indexOf('aria-label="Cadastros"'));
    expect(cadastros.slice(0, cadastros.indexOf("</button>"))).toContain('data-marca="telas"');
    const inicio = aside.slice(aside.indexOf('aria-label="Início"'));
    expect(inicio.slice(0, inicio.indexOf("</a>"))).not.toContain('data-marca="telas"');
  });

  // Ajustes de 15/10 (G1): no topo, a marca do Connect levando ao Início, como
  // a logo da coluna aberta. Era o setor ativo abrindo a troca de setor, que
  // continua no botão do cabeçalho.
  it("no topo, a marca do Connect, que leva ao Início — sem a troca de setor", () => {
    const aside = lateral(casco(true));
    expect(aside).not.toContain("logo-horizontal");
    const marca = tagCom(aside, "Ir para o Início");
    expect(marca).toMatch(/^<a /);
    expect(marca).toContain('href="/home"');
    expect(marca).toContain('data-dica="Início"');
    expect(aside).toContain("/brand/symbol-color.svg");
    expect(aside).not.toContain("Trocar setor ou escritório");
  });

  it("a busca vira a lupa, com o atalho na dica", () => {
    const aside = lateral(casco(true));
    const lupa = tagCom(aside, "Buscar empresas, pessoas, telas…");
    expect(lupa).toMatch(/^<button/);
    expect(lupa).toContain('data-dica="Buscar (Ctrl K)"');
    expect(aside).not.toContain('placeholder="Buscar…"');
  });

  // Sem a bolinha da cor do setor desde 28/10/2026 (redundante com a cor da área).
  it("em Todos os setores, cada setor é o ícone dele, sem a bolinha da cor", () => {
    const aside = lateral(casco(true, { activeSector: null, activeSectorModules: [] }));
    const fiscal = aside.slice(aside.indexOf('aria-label="Fiscal"'));
    expect(fiscal.slice(0, fiscal.indexOf("</button>"))).toContain("lucide-receipt-text");
    expect(fiscal.slice(0, fiscal.indexOf("</button>"))).not.toContain("#C5374B");
    // "Geral" abre a lista: sem fio em cima; "Fixadas" e "Meus Setores" com.
    expect(aside.match(/<span aria-hidden="true" class="block ml-2 w-6 h-px bg-border">/g)).toHaveLength(2);
  });

  it("a busca do topo continua só no celular (no computador, a lupa da faixa)", () => {
    const html = casco(true);
    const topo = html.slice(html.indexOf("<header"), html.indexOf("</header>"));
    expect(topo).toContain('class="flex-1 min-w-0 lg:hidden"');
  });
});

describe("menu aberto: igual a antes", () => {
  it("a coluna de 240px com a logo, a busca, os títulos e os nomes à vista", () => {
    rota.atual = "/tarefas";
    const aside = lateral(casco(false));
    const abertura = /<aside[^>]*>/.exec(aside)![0];
    expect(abertura).toContain("w-[240px]");
    expect(abertura).not.toContain("lg:w-16");
    expect(abertura).not.toMatch(/\sinert/);
    expect(aside).toContain("logo-horizontal");
    expect(aside).toContain('placeholder="Buscar…"');
    expect(aside).toContain("c41-rotulo");
    expect(aside).not.toContain("data-separador");
    expect(aside).not.toContain("data-dica-lado");
    const links = linksDoMenu(aside);
    expect(links.find((l) => l.texto === "Meu dia")?.tag).toContain('aria-current="page"');
  });

  it("a gaveta do celular é a mesma marcação: fora da tela até abrir, com o fechar", () => {
    const aside = lateral(casco(false));
    expect(/<aside[^>]*>/.exec(aside)![0]).toContain("-translate-x-full");
    expect(aside).toContain('aria-label="Fechar menu"');
  });
});

describe("os itens na faixa, um a um", () => {
  const naFaixa = (filho: React.ReactElement) => renderToStaticMarkup(React.createElement(ProvedorDaFaixa, { value: true }, filho));

  // Sem a contagem de telas no nome desde 26/11/2026 (pedido do Kauan).
  it("o item com janela tem só o nome no aria-label e ganha o pontinho", () => {
    const html = naFaixa(
      React.createElement(NavItem, {
        label: "Contas",
        href: "/setor/bpo/grupo/contas",
        icon: React.createElement("svg"),
        comTelas: true,
        ativo: true,
        menu: { aberto: false, onClick: () => {}, painelId: "p1", telas: 2 },
      })
    );
    expect(html).toContain('aria-label="Contas"');
    expect(html).toContain('data-telas="2"');
    expect(html).toContain('aria-haspopup="menu"');
    expect(html).toContain('aria-current="true"');
    expect(html).toContain('data-marca="telas"');
    expect(semTags(html)).toBe("");
  });

  it("um item de uma tela só não tem o pontinho; com `comTelas`, tem", () => {
    const simples = naFaixa(React.createElement(NavItem, { href: "/agenda", icon: React.createElement("svg"), label: "Agenda" }));
    expect(simples).not.toContain("data-marca");
    const painel = naFaixa(React.createElement(NavItem, { href: "/gestao", icon: React.createElement("svg"), label: "Painel de Gestão", comTelas: true }));
    expect(painel).toContain('data-marca="telas"');
  });

  it("fora da faixa, o item é o de sempre, com o nome à vista", () => {
    const html = renderToStaticMarkup(React.createElement(NavItem, { href: "/agenda", icon: React.createElement("svg"), label: "Agenda" }));
    expect(html).not.toContain("aria-label");
    expect(semTags(html)).toBe("Agenda");
  });
});

// A regra do menu de 05/11/2026 (opção C, "o jeito do BPO para todos"): todo
// grupo e toda tela com filhas é uma linha com o número de telas e o "›", e a
// janela abre ao lado, com o mouse ou o clique.
describe("menu do setor: grupos e telas com filhas abrem a janela ao lado", () => {
  const SOCIETARIO = { code: "societario", label: "Societário", color: "#D44A3C" };
  const TECH = { code: "tech", label: "Tech", color: "#1A84C2" };
  // Na ordem do catálogo, como o layout entrega.
  const soc = [
    { code: "societario_licencas", label: "Licenças", href: "/licencas" },
    { code: "societario_certidoes", label: "Certidões", href: "/certidoes" },
    { code: "societario_processos", label: "Processos", href: "/processos" },
    { code: "societario_painel", label: "Painel", href: "/processos/painel" },
    { code: "societario_prazos", label: "Exigências e prazos", href: "/exigencias" },
  ];
  /** Onde o item (link ou grupo) deste nome aparece na lateral aberta. */
  const posicao = (html: string, nome: string) => {
    const i = html.indexOf(`>${nome}<`);
    expect(i, `item "${nome}"`).toBeGreaterThanOrEqual(0);
    return i;
  };

  it("cada grupo é um botão com o número de telas; acende o da tela aberta", () => {
    rota.atual = "/processos/painel";
    const aside = lateral(casco(false, { telasFixadas: [], activeSector: SOCIETARIO, activeSectorModules: soc }));
    const grupos = gruposDoSetor(aside);
    expect(grupos.map((g) => g.nome)).toEqual(["Operação", "Regularização"]);
    const operacao = botaoComJanela(aside, "Operação");
    // Processos e Painel; Exigências e prazos fica avulsa desde 09/11/2026.
    expect(operacao.telas).toBe(2);
    expect(operacao.tag).toContain('aria-current="true"');
    expect(operacao.tag).toContain('aria-expanded="false"');
    expect(botaoComJanela(aside, "Regularização").tag).not.toContain("aria-current");
    // Nada recuado nem aberto no lugar: as telas ficam na janela.
    expect(aside).not.toContain("data-recuado");
    expect(aside).not.toContain('href="/processos/painel"');
    expect(aside).not.toContain('href="/licencas"');
    expect(tagDoLink(aside, "Exigências e prazos")).toContain('href="/exigencias"');
  });

  // O pedido do Kauan de 09/11/2026, na ordem dele.
  it("Societário: Operação (3), Regularização (2), Exigências e prazos, Relatórios e Hub de robôs", () => {
    const todas = [
      ...soc.slice(0, 2),
      { code: "societario_robo", label: "Hub de robôs", href: "/robo" },
      ...soc.slice(2, 4),
      { code: "societario_orgaos", label: "Órgãos", href: "/processos/orgaos" },
      soc[4]!,
      { code: "societario_relatorios", label: "Relatórios", href: "/processos/relatorios" },
    ];
    const aside = lateral(casco(false, { telasFixadas: [], activeSector: SOCIETARIO, activeSectorModules: todas }));
    expect(gruposDoSetor(aside).map((g) => [g.nome, g.telas])).toEqual([["Operação", 3], ["Regularização", 2]]);
    // Sem a contagem de telas na linha (26/11/2026, pedido do Kauan): o nome e o "›".
    expect(gruposDoSetor(aside).map((g) => g.texto)).toEqual(["Operação›", "Regularização›"]);
    const ordem = ["Operação", "Regularização", "Exigências e prazos", "Relatórios", "Hub de robôs"].map((n) => posicao(aside, n));
    expect(ordem).toEqual([...ordem].sort((a, b) => a - b));
    expect(tagDoLink(aside, "Hub de robôs")).toContain('href="/robo"');
  });

  // O Tech de 09/11/2026: tudo avulso; o Orquestrador também desde 06/12/2026
  // (MEL-1144). Sem as Entregas da Tech desde 16/11/2026 (melhoria-706): são
  // uma visão do Controle interno.
  it("Tech: Orquestrador, Produtividade, Ceci, Chamados e Certificados digitais", () => {
    const tech = [
      { code: "tech_controle_interno", label: "Controle interno", href: "/controle-interno" },
      { code: "tech_ceci", label: "Ceci", href: "/ceci" },
      { code: "tech_github_contributions", label: "Produtividade", href: "/produtividade" },
      { code: "tech_ops_center", label: "Orquestrador", href: "/ops" },
      { code: "helpdesk", label: "Chamados", href: "/chamados" },
      { code: "tech_certificados", label: "Certificados digitais", href: "/certificados" },
    ];
    const aside = lateral(casco(false, { telasFixadas: [], activeSector: TECH, activeSectorModules: tech }));
    expect(gruposDoSetor(aside)).toEqual([]);
    const doSetor = aside.slice(aside.indexOf('href="/setor/tech/telas"'));
    const ordem = ["Orquestrador", "Produtividade", "Ceci", "Chamados", "Certificados digitais"].map((n) => posicao(doSetor, n));
    expect(ordem).toEqual([...ordem].sort((a, b) => a - b));
    // O Controle interno não está entre as telas do Tech: fica no Geral.
    expect(doSetor).not.toContain('href="/controle-interno"');
    expect(aside).not.toContain("Entregas da Tech");
    expect(aside).not.toContain('href="/controle-interno/entregas"');
  });

  // A Produtividade (09/11/2026): uma tela só, com as abas Pessoas e GitHub dentro.
  it("a Produtividade é um link direto, aceso em qualquer aba dela", () => {
    const modulos = [{ code: "tech_github_contributions", label: "Produtividade", href: "/produtividade" }];
    for (const caminho of ["/produtividade/pessoas", "/produtividade/pessoas/times", "/produtividade/github/repositorios"]) {
      rota.atual = caminho;
      const aside = lateral(casco(false, { telasFixadas: [], activeSector: TECH, activeSectorModules: modulos }));
      expect(gruposDoSetor(aside)).toEqual([]);
      const link = tagDoLink(aside, "Produtividade");
      expect(link).toContain('href="/produtividade"');
      expect(link).toContain('aria-current="page"');
    }
  });

  // O Orquestrador numa tela só (06/12/2026, MEL-1144): um item só no menu, com
  // Robôs, Sites e Apps em abas na tela. Era só o título de uma janela com os três
  // (05/11/2026). As abas só mudam a query, e o item segue aceso.
  it("o Orquestrador é um link direto, aceso em qualquer aba dela", () => {
    for (const caminho of ["/ops"]) {
      rota.atual = caminho;
      const aside = lateral(casco(false, { telasFixadas: [], activeSector: TECH, activeSectorModules: [{ code: "tech_ops_center", label: "Orquestrador", href: "/ops" }] }));
      expect(gruposDoSetor(aside)).toEqual([]);
      const link = tagDoLink(aside, "Orquestrador");
      expect(link).toContain('href="/ops"');
      expect(link).toContain('aria-current="page"');
    }
  });

  it("tela sem filhas continua um link direto", () => {
    rota.atual = "/exigencias";
    const aside = lateral(casco(false, { telasFixadas: [], activeSector: SOCIETARIO, activeSectorModules: [soc[4]!, soc[0]!] }));
    expect(gruposDoSetor(aside)).toEqual([]);
    expect(tagDoLink(aside, "Exigências e prazos")).toContain('aria-current="page"');
  });
});

/**
 * Os itens do Geral na ordem do menu: o nome de cada link e de cada botão com
 * janela (Cadastros, Apoio), do "Meu dia" até o título do setor.
 */
function itensDoGeral(html: string, setor: string): string[] {
  const nav = html.slice(html.indexOf("<nav"), html.indexOf("</nav>"));
  const trecho = nav.slice(nav.indexOf('href="/tarefas"'), nav.indexOf(`href="/setor/${setor}/telas"`));
  // O trecho começa no meio da tag do Meu dia: o primeiro casamento já é o primeiro item do Geral.
  return [...trecho.matchAll(/<(a|button) [^>]*>([\s\S]*?)<\/\1>/g)]
    .map((m) => (/<span class="truncate">([^<]*)<\/span>/.exec(m[2]!)?.[1] ?? semTags(m[2]!)).trim());
}

// O Apoio do Geral (05/11/2026): Senhas, Manuais e os outros repositórios num
// grupo do Geral, para todo setor. Até 25/11/2026 os Quadros também ficavam
// nele; agora o Quadro de tarefas é item próprio (melhoria-842).
describe("o Apoio no Geral", () => {
  const TECH = { code: "tech", label: "Tech", color: "#1A84C2" };

  // Desde 02/12/2026 (melhoria-949) o Apoio é uma tela com abas: um link só,
  // sem a janela do grupo, aceso em qualquer aba.
  it("o Apoio é um link só para /apoio, aceso numa aba dele; o Quadro de tarefas fora dele", () => {
    rota.atual = "/apoio/senhas";
    const aside = lateral(casco(false, { telasFixadas: [], apoioLigado: { senhas: true, manuais: true } }));
    expect(botoesComJanela(aside).map((b) => b.nome)).not.toContain("Apoio");
    expect(tagDoLink(aside, "Apoio")).toContain('href="/apoio"');
    expect(tagDoLink(aside, "Apoio")).toContain('aria-current="page"');
    expect(aside).not.toContain('href="/senhas"');
    expect(tagDoLink(aside, "Quadro de tarefas")).toContain('href="/setor/dp"');
  });

  // 25/11/2026 (melhoria-842, pedido do Kauan): Cadastros, logo depois o
  // Quadro de tarefas, e o Apoio por último no Geral.
  it("a ordem do Geral: Cadastros, Quadro de tarefas, … e o Apoio no fim", () => {
    const aside = lateral(casco(false, { telasFixadas: [], apoioLigado: { senhas: true, manuais: true }, chamadosLigados: true, solicitacoesLigadas: true, arquivosLigados: true }));
    const geral = itensDoGeral(aside, "dp");
    // Os Arquivos logo depois dos Cadastros desde 17/12/2026 (MEL-1418).
    expect(geral.slice(0, 3)).toEqual(["Cadastros", "Arquivos", "Quadro de tarefas"]);
    expect(geral.at(-1)).toBe("Apoio");
    // Os outros seguem com as cores juntas, entre os dois — Solicitações solta,
    // sem o Atendimento ligado para formar o grupo.
    expect(geral).toContain("Solicitações");
    expect(geral.indexOf("Solicitações")).toBeLessThan(geral.indexOf("Apoio"));
  });

  it("com uma aba só no Apoio, o item continua \"Apoio\", no fim do Geral", () => {
    const geral = itensDoGeral(lateral(casco(false, { telasFixadas: [], apoioLigado: { senhas: true, manuais: false } })), "dp");
    expect(geral.slice(0, 2)).toEqual(["Cadastros", "Quadro de tarefas"]);
    expect(geral.at(-1)).toBe("Apoio");
  });

  it("com o Apoio desligado, o Quadro de tarefas continua solto, logo depois de Cadastros", () => {
    const aside = lateral(casco(false, { telasFixadas: [] }));
    expect(botoesComJanela(aside).map((b) => b.nome)).not.toContain("Apoio");
    expect(tagDoLink(aside, "Quadro de tarefas")).toContain('href="/setor/dp"');
    expect(itensDoGeral(aside, "dp").slice(0, 2)).toEqual(["Cadastros", "Quadro de tarefas"]);
  });

  it("aceso na própria tela, nos espaços e nas listas; apagado nas telas do setor", () => {
    for (const caminho of ["/setor/dp", "/setor/dp/espacos/e1", "/kanban/l1"]) {
      rota.atual = caminho;
      expect(tagDoLink(lateral(casco(false, { telasFixadas: [] })), "Quadro de tarefas"), caminho).toContain('aria-current="page"');
    }
    rota.atual = "/setor/dp/telas";
    expect(tagDoLink(lateral(casco(false, { telasFixadas: [] })), "Quadro de tarefas")).not.toContain("aria-current");
  });

  it("escondido no Geral do setor, some do menu", () => {
    const aside = lateral(casco(false, { telasFixadas: [], telasDoGeral: ["cadastros", "transferencias", "agenda"] }));
    expect(linksDoMenu(aside).map((l) => l.texto)).not.toContain("Quadro de tarefas");
  });

  // A ordem gravada no organizador antes de 25/11/2026 não conhece o item do
  // Geral: ele entra logo depois de Cadastros, e o Apoio fica onde o setor o pôs.
  it("com a ordem do Geral gravada antes da mudança, sai do Apoio e entra depois de Cadastros", () => {
    const ordemDoMenu = { grupos: [], telas: [], geral: ["apoio", "cadastros", "transferencias", "agenda"], dentro: { apoio: ["quadros", "senhas", "manuais"] } };
    const aside = lateral(casco(false, { telasFixadas: [], apoioLigado: { senhas: true, manuais: true }, ordemDoMenu: lerOrdemDoMenu(JSON.stringify(ordemDoMenu)) }));
    expect(itensDoGeral(aside, "dp")).toEqual(["Apoio", "Cadastros", "Quadro de tarefas", "Transferências", "Agenda"]);
    expect(tagDoLink(aside, "Apoio")).toContain('href="/apoio"');
  });

  it("escondido pelo olho dentro do Apoio, na ordem antiga, continua fora do menu", () => {
    const ordemDoMenu = lerOrdemDoMenu(JSON.stringify({ grupos: [], telas: [], ocultasDentro: { apoio: ["quadros"] } }));
    const aside = lateral(casco(false, { telasFixadas: [], ordemDoMenu }));
    expect(linksDoMenu(aside).map((l) => l.texto)).not.toContain("Quadro de tarefas");
  });

  // 09/11/2026 (pedido do Kauan): o item do Geral é o próprio Controle interno,
  // e ele sai da lista do Tech.
  describe("na Tech, o Controle interno fica no lugar do Quadro de tarefas", () => {
    const tech = [{ code: "tech_controle_interno", label: "Controle interno", href: "/controle-interno" }];
    const naTech = (extra: Partial<Props> = {}) =>
      lateral(casco(false, { telasFixadas: [], activeSector: TECH, apoioLigado: { senhas: false, manuais: false }, activeSectorModules: tech, ...extra }));

    it("no Geral, com o nome dele, uma vez só, e aceso na tela dele", () => {
      rota.atual = "/controle-interno";
      const aside = naTech();
      expect(linksDoMenu(aside).map((l) => l.texto)).not.toContain("Quadro de tarefas");
      const controle = tagDoLink(aside, "Controle interno");
      expect(controle).toContain('href="/controle-interno"');
      expect(controle).toContain('aria-current="page"');
      expect(aside.split('href="/controle-interno"')).toHaveLength(2);
      // No Geral: antes do título do Tech, que abre as telas do setor.
      expect(aside.indexOf('href="/controle-interno"')).toBeLessThan(aside.indexOf('href="/setor/tech/telas"'));
    });

    // 16/11/2026 (melhoria-706): as Entregas são uma visão do Controle interno,
    // sem item próprio. Antes (PR #458) acendiam só o item "Entregas da Tech".
    it("aceso em todas as visões: Histórico, Entregas, Resumo e o item aberto", () => {
      for (const caminho of ["/controle-interno/historico", "/controle-interno/entregas", "/controle-interno/resumo", "/controle-interno/bug-1"]) {
        rota.atual = caminho;
        const aside = naTech();
        expect(tagDoLink(aside, "Controle interno"), caminho).toContain('aria-current="page"');
        expect(aside, caminho).not.toContain("Entregas da Tech");
      }
    });

    it("com o Quadro de tarefas escondido no Geral do setor, o Controle interno continua no menu", () => {
      const aside = naTech({ telasDoGeral: ["cadastros", "transferencias", "agenda"] });
      expect(tagDoLink(aside, "Controle interno")).toContain('href="/controle-interno"');
    });

    // Até 25/11/2026 entrava na janela do Apoio; agora fica solto, depois de Cadastros (melhoria-842).
    it("com o Apoio ligado, fica solto logo depois de Cadastros, fora da janela do Apoio", () => {
      rota.atual = "/controle-interno";
      const aside = naTech({ apoioLigado: { senhas: true, manuais: true } });
      expect(tagDoLink(aside, "Apoio")).not.toContain("aria-current");
      expect(tagDoLink(aside, "Controle interno")).toContain('aria-current="page"');
      const geral = itensDoGeral(aside, "tech");
      expect(geral.slice(0, 2)).toEqual(["Cadastros", "Controle interno"]);
      expect(geral.at(-1)).toBe("Apoio");
    });
  });

  // As regras do setor (04/12/2026, MEL-1063): no Recrutamento, o Atendimento
  // do Geral abre o WhatsApp do número dele, e o WhatsApp sai do bloco do setor.
  describe("no Recrutamento, o WhatsApp fica no lugar do Atendimento", () => {
    const REC = { code: "recrutamento", label: "Recrutamento", color: "#1E8E5A" };
    const rec = [
      { code: "recrutamento_vagas", label: "Vagas", href: "/vagas" },
      { code: "recrutamento_whatsapp", label: "WhatsApp", href: "/whatsapp" },
    ];
    const noRec = (extra: Partial<Props> = {}) =>
      lateral(casco(false, { telasFixadas: [], activeSector: REC, atendimentoLigado: true, activeSectorModules: rec, ...extra }));

    it("um atendimento só: o WhatsApp no Geral, com o nome dele, e fora do bloco do setor", () => {
      const aside = noRec();
      expect(aside).toContain('href="/whatsapp"');
      expect(aside.split('href="/whatsapp"')).toHaveLength(2);
      expect(aside).not.toContain('href="/atendimento"');
    });

    it("tirada a troca, volta o Atendimento e o WhatsApp volta ao bloco do setor", () => {
      const aside = noRec({ trocasDoGeral: [] });
      expect(aside).toContain('href="/atendimento"');
      expect(aside).toContain('href="/whatsapp"');
    });
  });

  it("o número dos Chamados aparece no item do Geral", () => {
    const aside = lateral(casco(false, { telasFixadas: [], chamadosLigados: true, chamadosNovos: 3 }));
    const chamados = linksDoMenu(aside).find((l) => l.texto.startsWith("Chamados"));
    expect(chamados?.texto).toContain("3");
  });
});

// Cadastros como grupo do Geral (10/11/2026, pedido do Kauan): era um link para
// a última aba, e só o mouse parado mostrava as outras telas. Agora é a janela
// ao lado, como o Apoio — no clique, no toque e na faixa de ícones também.
describe("Cadastros no Geral", () => {
  const CADASTROS_FINANCEIROS = { code: "bpo_cadastros", label: "Cadastros financeiros", href: "/fornecedores-e-sacados", setor: "BPO" };

  // Pessoas virou Contatos em 06/12/2026 (MEL-1141).
  it("Empresas e Contatos na janela de Cadastros, acesa em qualquer tela delas", () => {
    for (const caminho of ["/empresas", "/empresas/e1/cargos", "/contatos"]) {
      rota.atual = caminho;
      const aside = lateral(casco(false, { telasFixadas: [] }));
      const cadastros = botaoComJanela(aside, "Cadastros");
      expect(cadastros.telas, caminho).toBe(2);
      expect(cadastros.tag, caminho).toContain('aria-current="true"');
      expect(cadastros.tag).toContain('aria-expanded="false"');
      // As telas ficam na janela, que começa fechada.
      expect(aside).not.toContain('href="/empresas"');
      expect(aside).not.toContain('href="/contatos"');
    }
  });

  // 26/11/2026 (pedido do Kauan): nenhum grupo do Geral mostra quantas telas
  // tem — só o nome e o "›"; o número do que é novo continua (ver Atendimento).
  it("os grupos do Geral sem a contagem de telas, na coluna e no nome da faixa", () => {
    const comTudo = { telasFixadas: [], solicitacoesLigadas: true, atendimentoLigado: true, arquivosLigados: true, apoioLigado: { senhas: true, manuais: true } };
    const aberto = botoesComJanela(lateral(casco(false, comTudo)));
    // O Apoio é link desde 02/12/2026 (melhoria-949): sem janela, sem "›".
    expect(aberto.map((b) => [b.nome, b.texto])).toEqual([["Cadastros", "Cadastros›"], ["Atendimento", "Atendimento›"]]);
    const faixa = botoesComJanela(lateral(casco(true, comTudo)));
    expect(faixa.map((b) => /aria-label="([^"]*)"/.exec(b.tag)?.[1])).toEqual(["Cadastros", "Atendimento"]);
  });

  it("fora das telas de Cadastros, o grupo fica apagado", () => {
    rota.atual = "/agenda";
    expect(botaoComJanela(lateral(casco(false, { telasFixadas: [] })), "Cadastros").tag).not.toContain("aria-current");
  });

  // De 21/10/2026 a 04/12/2026 quem via o BPO tinha Fornecedores e sacados
  // nesta janela. Desde 04/12/2026 (MEL-1065) a tela é Cadastros financeiros,
  // no menu do BPO: a janela do Geral fica só com Empresas e Pessoas.
  it("Cadastros financeiros não entra na janela do Geral, nem para quem vê o BPO", () => {
    rota.atual = "/fornecedores-e-sacados";
    const doBpo = botaoComJanela(lateral(casco(false, { telasFixadas: [], telasNavegaveis: [CADASTROS_FINANCEIROS] })), "Cadastros");
    expect(doBpo.telas).toBe(2);
    expect(doBpo.tag).not.toContain("aria-current");
  });

  it("na faixa de ícones também é o botão da janela, só com o nome", () => {
    rota.atual = "/contatos";
    const cadastros = botaoComJanela(lateral(casco(true, { telasFixadas: [] })), "Cadastros");
    expect(cadastros.tag).toContain('aria-label="Cadastros"');
    expect(cadastros.tag).toContain('aria-current="true"');
  });

  it("escondido no Geral do setor, some do menu", () => {
    const aside = lateral(casco(false, { telasFixadas: [], telasDoGeral: ["transferencias", "agenda"] }));
    expect(botoesComJanela(aside).map((b) => b.nome)).not.toContain("Cadastros");
  });
});

// Atendimento no Geral (26/11/2026, melhoria-871, pedido do Kauan; era
// "Atendimento ao cliente" e virou só "Atendimento" no mesmo dia):
// Solicitações, Atendimento e Arquivos, que eram itens soltos, num grupo só,
// no mesmo lugar do Geral, com a regra dos outros grupos.
describe("Atendimento no Geral", () => {
  const TODAS = { solicitacoesLigadas: true, atendimentoLigado: true, arquivosLigados: true } as const;

  it("as duas na janela do grupo, depois dos azuis e antes do Apoio; os Arquivos soltos, depois dos Cadastros", () => {
    const aside = lateral(casco(false, { telasFixadas: [], ...TODAS, chamadosLigados: true, apoioLigado: { senhas: true, manuais: true } }));
    expect(itensDoGeral(aside, "dp")).toEqual(["Cadastros", "Arquivos", "Quadro de tarefas", "Transferências", "Chamados", "Agenda", "Atendimento", "Apoio"]);
    expect(botaoComJanela(aside, "Atendimento").telas).toBe(2);
    // As telas ficam na janela, que começa fechada.
    for (const href of ["/solicitacoes", "/atendimento"]) expect(aside).not.toContain(`href="${href}"`);
    expect(aside).toContain('href="/arquivos"');
  });

  it("aceso na tela de qualquer uma das duas, e nas telas do BPO que moram nas Solicitações", () => {
    for (const caminho of ["/solicitacoes", "/atendimento", "/pendencias"]) {
      rota.atual = caminho;
      expect(botaoComJanela(lateral(casco(false, { telasFixadas: [], ...TODAS })), "Atendimento").tag, caminho).toContain('aria-current="true"');
    }
    rota.atual = "/agenda";
    expect(botaoComJanela(lateral(casco(false, { telasFixadas: [], ...TODAS })), "Atendimento").tag).not.toContain("aria-current");
  });

  it("o grupo mostra a soma dos números das telas; na faixa, o ponto e a soma no nome", () => {
    const aberto = lateral(casco(false, { telasFixadas: [], ...TODAS, solicitacoesNovas: 2, atendimentoNovos: 3 }));
    const html = aberto.slice(aberto.indexOf(botaoComJanela(aberto, "Atendimento").tag));
    expect(html.slice(0, html.indexOf("</button>"))).toContain(", 5 novas");

    const faixa = botaoComJanela(lateral(casco(true, { telasFixadas: [], ...TODAS, solicitacoesNovas: 2, atendimentoNovos: 3 })), "Atendimento");
    expect(faixa.tag).toContain('aria-label="Atendimento, 5 novas"');
  });

  // 26/11/2026 (pedido do Kauan): o grupo tem o mesmo nome da tela de dentro, e a
  // linha não mostra mais quantas telas há — só o "›" e o número do que é novo.
  it("o grupo se chama Atendimento, como a tela de dentro, e a linha não conta as telas", () => {
    const aberto = botaoComJanela(lateral(casco(false, { telasFixadas: [], ...TODAS })), "Atendimento");
    expect(aberto.texto).toBe("Atendimento›");
    expect(aberto.telas).toBe(2);
    const comNovas = botaoComJanela(lateral(casco(false, { telasFixadas: [], ...TODAS, atendimentoNovos: 4 })), "Atendimento");
    expect(comNovas.texto).toBe("Atendimento4, 4 novas›");
    const faixa = botaoComJanela(lateral(casco(true, { telasFixadas: [], ...TODAS })), "Atendimento");
    expect(faixa.tag).toContain('aria-label="Atendimento"');
  });

  it("com uma tela só, ela fica solta, com o número dela", () => {
    const aside = lateral(casco(false, { telasFixadas: [], atendimentoLigado: true, atendimentoNovos: 4 }));
    expect(botoesComJanela(aside).map((b) => b.nome)).not.toContain("Atendimento");
    expect(tagDoLink(aside, "Atendimento4, 4 novas")).toContain('href="/atendimento"');
  });

  it("o que o setor escondeu no Geral sai do grupo; sem nenhuma, o grupo some", () => {
    const umaSo = lateral(casco(false, { telasFixadas: [], ...TODAS, telasDoGeral: ["cadastros", "transferencias", "arquivos"] }));
    expect(botoesComJanela(umaSo).map((b) => b.nome)).not.toContain("Atendimento");
    expect(tagDoLink(umaSo, "Arquivos")).toContain('href="/arquivos"');

    const nenhuma = lateral(casco(false, { telasFixadas: [], ...TODAS, telasDoGeral: ["cadastros", "transferencias"] }));
    expect(itensDoGeral(nenhuma, "dp")).toEqual(["Cadastros", "Transferências"]);
    // Sem o módulo ligado, também não entra.
    expect(itensDoGeral(lateral(casco(false, { telasFixadas: [] })), "dp")).not.toContain("Atendimento");
  });

  // A ordem gravada antes de 26/11/2026, com as três soltas: o grupo entra no
  // lugar da primeira, e a escondida pelo olho continua escondida.
  it("com a ordem do Geral gravada antes da mudança, o grupo fica no lugar da primeira das três", () => {
    const gravada = { grupos: [], telas: [], geral: ["solicitacoes", "cadastros", "quadros", "transferencias", "atendimento", "arquivos", "agenda"], ocultasGeral: ["arquivos"] };
    const aside = lateral(casco(false, { telasFixadas: [], ...TODAS, ordemDoMenu: lerOrdemDoMenu(JSON.stringify(gravada)) }));
    expect(itensDoGeral(aside, "dp")).toEqual(["Atendimento", "Cadastros", "Quadro de tarefas", "Transferências", "Agenda"]);
    expect(botaoComJanela(aside, "Atendimento").telas).toBe(2);
  });
});

// Organizar menu (05/11/2026): a ordem do super admin vale no menu. Desde
// 02/12/2026 (melhoria-944) ela se escolhe só em Admin › Setores e módulos.
describe("a ordem do menu escolhida", () => {
  const SOCIETARIO = { code: "societario", label: "Societário", color: "#D44A3C" };
  const soc = [
    { code: "societario_licencas", label: "Licenças", href: "/licencas" },
    { code: "societario_certidoes", label: "Certidões", href: "/certidoes" },
    { code: "societario_processos", label: "Processos", href: "/processos" },
    { code: "societario_painel", label: "Painel", href: "/processos/painel" },
    { code: "societario_prazos", label: "Exigências e prazos", href: "/exigencias" },
  ];
  const ordemDosGrupos = (html: string) => gruposDoSetor(html).map((b) => b.nome);

  it("os grupos saem na ordem escolhida", () => {
    const padrao = lateral(casco(false, { telasFixadas: [], activeSector: SOCIETARIO, activeSectorModules: soc }));
    expect(ordemDosGrupos(padrao)).toEqual(["Operação", "Regularização"]);
    const escolhida = lateral(casco(false, { telasFixadas: [], activeSector: SOCIETARIO, activeSectorModules: soc, ordemDoMenu: { grupos: ["Regularização"], telas: [] } }));
    expect(ordemDosGrupos(escolhida)).toEqual(["Regularização", "Operação"]);
  });

  // 02/12/2026 (melhoria-944): o "Organizar menu" do rodapé da lateral
  // (09/11/2026) saiu; a ordem se configura em Admin › Setores e módulos.
  it("“Organizar menu” não está mais na lateral", () => {
    expect(lateral(casco(false, { telasFixadas: [], activeSector: SOCIETARIO, activeSectorModules: soc }))).not.toContain("Organizar menu");
    expect(lateral(casco(true, { telasFixadas: [], activeSector: SOCIETARIO, activeSectorModules: soc }))).not.toContain("Organizar menu");
  });

  it("o Geral segue a ordem escolhida, só entre os itens dele", () => {
    const padrao = linksDoMenu(lateral(casco(false, { telasFixadas: [], activeSector: SOCIETARIO, activeSectorModules: soc }))).map((l) => l.texto);
    expect(padrao.indexOf("Agenda")).toBeGreaterThan(padrao.indexOf("Transferências"));
    const aside = lateral(casco(false, { telasFixadas: [], activeSector: SOCIETARIO, activeSectorModules: soc, ordemDoMenu: { grupos: [], telas: [], geral: ["agenda", "transferencias"] } }));
    const textos = linksDoMenu(aside).map((l) => l.texto);
    expect(textos.indexOf("Agenda")).toBeLessThan(textos.indexOf("Transferências"));
    // As telas do setor não entram no Geral, e o Geral não sai do lugar dele.
    expect(textos.indexOf("Agenda")).toBeGreaterThan(textos.indexOf("Meu dia"));
  });

  it("com a ordem escolhida, Chamados sai do fim se foi colocado em cima (09/11/2026)", () => {
    const comChamados = [...soc, { code: "helpdesk", label: "Chamados", href: "/chamados" }];
    const padrao = lateral(casco(false, { telasFixadas: [], activeSector: SOCIETARIO, activeSectorModules: comChamados }));
    expect(padrao.lastIndexOf(">Chamados<")).toBeGreaterThan(padrao.indexOf('aria-label="Operação'));
    const escolhida = lateral(casco(false, { telasFixadas: [], activeSector: SOCIETARIO, activeSectorModules: comChamados, ordemDoMenu: { grupos: ["Atendimento", "Operação", "Regularização"], telas: [] } }));
    expect(escolhida.indexOf('href="/chamados"')).toBeLessThan(escolhida.search(/aria-label="Operação|>Operação</));
  });

  it("o item do Geral escondido pelo olho sai do Geral deste setor", () => {
    const aside = lateral(casco(false, { telasFixadas: [], activeSector: SOCIETARIO, activeSectorModules: soc, ordemDoMenu: { grupos: [], telas: [], ocultasGeral: ["agenda"] } }));
    expect(linksDoMenu(aside).map((l) => l.texto)).not.toContain("Agenda");
    expect(linksDoMenu(aside).map((l) => l.texto)).toContain("Transferências");
  });

  it("dentro do Apoio, o olho esconde abas; com todas escondidas, o Apoio sai do menu", () => {
    // As telas do Apoio são abas desde 02/12/2026 (melhoria-949): o olho vale nas abas (ver lib/apoio/abas).
    const apoio = { senhas: true, manuais: true, fluxos: true };
    const semSenhas = lateral(casco(false, { telasFixadas: [], activeSector: SOCIETARIO, activeSectorModules: soc, apoioLigado: apoio, ordemDoMenu: { grupos: [], telas: [], ocultasDentro: { apoio: ["senhas"] } } }));
    expect(tagDoLink(semSenhas, "Apoio")).toContain('href="/apoio"');
    const nenhuma = lateral(casco(false, { telasFixadas: [], activeSector: SOCIETARIO, activeSectorModules: soc, apoioLigado: apoio, ordemDoMenu: { grupos: [], telas: [], ocultasDentro: { apoio: ["senhas", "manuais", "fluxos"] } } }));
    expect(linksDoMenu(nenhuma).map((l) => l.texto)).not.toContain("Apoio");
  });

  // Os Cadastros são grupo do Geral como o Apoio (10/11/2026): o olho vale dentro deles.
  it("dentro de Cadastros, a tela escondida sai; sobrando uma, ela fica solta", () => {
    const semContatos = lateral(casco(false, { telasFixadas: [], activeSector: SOCIETARIO, activeSectorModules: soc, ordemDoMenu: { grupos: [], telas: [], ocultasDentro: { cadastros: ["contatos"] } } }));
    expect(botoesComJanela(semContatos).map((b) => b.nome)).not.toContain("Cadastros");
    expect(tagDoLink(semContatos, "Empresas")).toContain('href="/empresas"');
    expect(semContatos).not.toContain('href="/contatos"');
  });

  // A chave mudou de "pessoas" para "contatos" (06/12/2026, MEL-1141): o setor
  // que tinha escondido Pessoas passa a ver Contatos — é cadastro de todos.
  it("a chave antiga escondida (pessoas) não esconde os Contatos", () => {
    const antigo = lateral(casco(false, { telasFixadas: [], activeSector: SOCIETARIO, activeSectorModules: soc, ordemDoMenu: { grupos: [], telas: [], ocultasDentro: { cadastros: ["pessoas"] } } }));
    expect(botaoComJanela(antigo, "Cadastros").telas).toBe(2);
  });

  it("a tela escondida pelo olho sai do menu do setor", () => {
    // Sem Certidões, Regularização fica com uma tela só e deixa de ser grupo.
    const aside = lateral(casco(false, { telasFixadas: [], activeSector: SOCIETARIO, activeSectorModules: soc, ordemDoMenu: { grupos: [], telas: [], ocultas: ["societario_certidoes"] } }));
    expect(ordemDosGrupos(aside)).toEqual(["Operação"]);
    expect(tagDoLink(aside, "Licenças")).toContain('href="/licencas"');
  });
});
