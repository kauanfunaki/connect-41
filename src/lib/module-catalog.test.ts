import { describe, expect, it } from "vitest";
import {
  MODULE_CATALOG,
  MODULE_ROUTES,
  ORDEM_DOS_GRUPOS,
  ICONE_DO_GRUPO,
  agruparModulos,
  grupoDoSlug,
  slugDoGrupo,
  getModuleDef,
  getModulesForSector,
  MODULOS_DO_MENU_GERAL,
  MODULOS_DE_TODA_A_EQUIPE,
  MODULOS_FORA_DO_MENU,
  MODULOS_SEM_CONFIGURACAO,
  MODULOS_NAS_SOLICITACOES,
  FORA_DO_MENU_COM_SOLICITACOES,
  TELAS_DO_BPO_NAS_SOLICITACOES,
  ORDEM_DO_MENU_DO_SETOR,
  ORDEM_DAS_TELAS_DO_SETOR,
  ORDEM_DO_SETOR_VENCE_AS_CORES,
  MODULO_NO_LUGAR_DOS_QUADROS,
  chamadosNoMenuDoSetor,
} from "./module-catalog";
import { DEFAULT_SECTORS } from "./sector-constants";
import { telasDoMenuDoSetor } from "./telasDoMenuDoSetor";
import nextConfig from "../../next.config";

// O comentário do próprio `module-catalog.ts` conta o defeito que estes testes
// existem para impedir: "duas cópias de um de-para é como um módulo novo aparece
// no menu e não abre". O catálogo e as rotas são essas duas cópias.

describe("catálogo de módulos", () => {
  // A Academia (10/11/2026): de toda a equipe, administrada pela Tech, com o
  // chapéu no topo — fora do menu de qualquer setor.
  it("Academia: fixa no Tech, nasce desligada, de toda a equipe e fora do menu do setor", () => {
    expect(getModuleDef("academia")).toMatchObject({ sectorCode: "tech", fixedSector: true, defaultEnabled: false, icon: "GraduationCap" });
    expect(MODULE_ROUTES.academia).toBe("/academia");
    expect(MODULOS_DE_TODA_A_EQUIPE.has("academia")).toBe(true);
    expect(MODULOS_DO_MENU_GERAL.has("academia")).toBe(true);
    const estados = [{ code: "academia", label: "Academia", enabled: true, sectorCodes: ["tech"] }];
    expect(telasDoMenuDoSetor(estados, "tech", { chamadosNoSetor: true, solicitacoesLigadas: true, semMenu: new Set() })).toEqual([]);
  });

  it("GitHub é exclusivo do Tech e nasce desligado", () => {
    expect(getModuleDef("tech_github_contributions")).toMatchObject({ sectorCode: "tech", fixedSector: true, defaultEnabled: false });
    expect(MODULE_ROUTES.tech_github_contributions).toBe("/produtividade");
  });
  // 16/11/2026 (melhoria-706): as Entregas da Tech viraram uma visão do
  // Controle interno. O código saiu do catálogo e das rotas: não liga, não
  // desliga, não entra em menu, busca nem fixadas, e o endereço é do Controle interno.
  it("as Entregas da Tech não são mais módulo: o endereço é do Controle interno", () => {
    expect(getModuleDef("tech_entregas")).toBeUndefined();
    expect(MODULE_ROUTES.tech_entregas).toBeUndefined();
    expect(Object.values(MODULE_ROUTES)).not.toContain("/controle-interno/entregas");
    expect(MODULE_ROUTES.tech_controle_interno).toBe("/controle-interno");
  });

  it("todo módulo tem rota", () => {
    const semRota = MODULE_CATALOG.filter((m) => !MODULE_ROUTES[m.code]).map((m) => m.code);
    expect(semRota).toEqual([]);
  });

  it("toda rota pertence a um módulo do catálogo", () => {
    const orfas = Object.keys(MODULE_ROUTES).filter((code) => !getModuleDef(code));
    expect(orfas).toEqual([]);
  });

  it("código de módulo não se repete", () => {
    const codes = MODULE_CATALOG.map((m) => m.code);
    expect(new Set(codes).size).toBe(codes.length);
  });

  // Módulo apontando para setor inexistente some da sidebar sem erro nenhum:
  // `getModulesForSector` só devolve lista vazia.
  it("todo módulo aponta para um setor que existe", () => {
    const setores = new Set(DEFAULT_SECTORS.map((s) => s.code));
    const forasteiros = MODULE_CATALOG.filter((m) => !setores.has(m.sectorCode)).map(
      (m) => `${m.code} -> ${m.sectorCode}`
    );
    expect(forasteiros).toEqual([]);
  });

  // Uma tela em mais de um setor (21/10/2026) continua com um endereço só: o
  // menu de cada setor leva à mesma rota, e o favorito, o link do sino e o link
  // copiado valem em qualquer um. Duas telas na mesma rota quebrariam isso.
  it("cada tela tem um endereço só, sem dividir com outra", () => {
    const porRota = new Map<string, string[]>();
    for (const [code, rota] of Object.entries(MODULE_ROUTES)) porRota.set(rota, [...(porRota.get(rota) ?? []), code]);
    const divididas = [...porRota].filter(([, codes]) => codes.length > 1).map(([rota, codes]) => `${rota}: ${codes.join(", ")}`);
    expect(divididas).toEqual([]);
  });

  it("as telas do menu Geral e as sem menu são do catálogo", () => {
    const fora = [...MODULOS_DO_MENU_GERAL, ...MODULOS_FORA_DO_MENU].filter((code) => !getModuleDef(code));
    expect(fora).toEqual([]);
  });

  it("as telas do BPO nas Solicitações são módulos do BPO, com a rota da aba", () => {
    // 21/10/2026: saem do menu do BPO e viram abas de /solicitacoes.
    for (const t of TELAS_DO_BPO_NAS_SOLICITACOES) {
      expect(getModuleDef(t.modulo)?.sectorCode).toBe("bpo");
      expect(MODULE_ROUTES[t.modulo]).toBe(t.href);
      expect(MODULOS_DO_MENU_GERAL.has(t.modulo)).toBe(false);
    }
    expect([...MODULOS_NAS_SOLICITACOES]).toEqual(["bpo_pendencias", "bpo_aprovacoes"]);
    // A Conversa sai junto: ela levava ao mesmo /solicitacoes do menu Geral.
    expect([...FORA_DO_MENU_COM_SOLICITACOES].sort()).toEqual(["bpo_aprovacoes", "bpo_comunicacao", "bpo_pendencias"]);
  });

  // 26/10/2026: Chamados no Geral para todos, menos no setor que os atende.
  it("Chamados vai para o menu do setor só no setor que atende os chamados", () => {
    expect(MODULOS_DO_MENU_GERAL.has("helpdesk")).toBe(true);
    expect(chamadosNoMenuDoSetor("tech", "tech")).toBe(true);
    expect(chamadosNoMenuDoSetor("bpo", "tech")).toBe(false);
    // Em "Todos os setores" não há menu de setor: fica no Geral.
    expect(chamadosNoMenuDoSetor(null, "tech")).toBe(false);
    // Transferido no escritório, vale o setor que opera, e não a Tech.
    expect(chamadosNoMenuDoSetor("controladoria", "controladoria")).toBe(true);
    expect(chamadosNoMenuDoSetor("tech", "controladoria")).toBe(false);
  });

  it("rota começa com barra", () => {
    const tortas = Object.entries(MODULE_ROUTES).filter(([, r]) => !r.startsWith("/"));
    expect(tortas).toEqual([]);
  });

  it("Documentos Fiscais entrou no setor fiscal", () => {
    const fiscais = getModulesForSector("fiscal").map((m) => m.code);
    expect(fiscais).toContain("fiscal_documentos");
  });

  // As telas novas derivam o setor do catálogo (`getModuleDef(MODULE).sectorCode`)
  // em vez de cravar "societario": se o módulo sumir ou mudar de setor, é aqui
  // que precisa quebrar primeiro, e não num `!` em produção.
  it("as visões do Societário estão no catálogo, no setor societário", () => {
    for (const code of ["societario_minha_area", "societario_prazos", "societario_relatorios"]) {
      expect(getModuleDef(code)?.sectorCode).toBe("societario");
    }
  });

  // Nasce desligado de propósito: a tela é a etapa 3 e o acervo depende da
  // ponte com o SPED. Ligar antes entregaria uma rota que ainda não existe.
  // A conciliação é BPO operacional, ligada por padrão como contas e fluxo:
  // sem ela o fluxo de caixa continua sem saldo bancário para ancorar.
  it("Conciliação bancária está no BPO, em /conciliacao, ligada por padrão", () => {
    expect(getModuleDef("bpo_conciliacao")).toMatchObject({ sectorCode: "bpo", defaultEnabled: true });
    expect(MODULE_ROUTES.bpo_conciliacao).toBe("/conciliacao");
  });

  // As duas primeiras telas em que o cliente escreve pelo portal. Ligadas por
  // padrão: sem alçada cadastrada nada entra em aprovação, e pendência só existe
  // quando alguém abre uma.
  it("Pendências e Aprovações estão no BPO, com rota, ligadas por padrão", () => {
    expect(getModuleDef("bpo_pendencias")).toMatchObject({ sectorCode: "bpo", defaultEnabled: true });
    expect(getModuleDef("bpo_aprovacoes")).toMatchObject({ sectorCode: "bpo", defaultEnabled: true });
    expect(MODULE_ROUTES.bpo_pendencias).toBe("/pendencias");
    expect(MODULE_ROUTES.bpo_aprovacoes).toBe("/aprovacoes");
  });

  // A régua de e-mail é que nasce desligada (por tenant); a fila só lê vencidos.
  it("Cobrança está no BPO, em /cobranca, ligada por padrão", () => {
    expect(getModuleDef("bpo_cobranca")).toMatchObject({ sectorCode: "bpo", defaultEnabled: true, label: "Cobrança" });
    expect(MODULE_ROUTES.bpo_cobranca).toBe("/cobranca");
  });

  // Entrega de DRE como a econômica e as análises: nasce desligada.
  it("Orçamento está no BPO, em /dre/orcamento, desligado por padrão", () => {
    expect(getModuleDef("dre_orcamento")).toMatchObject({ sectorCode: "bpo", defaultEnabled: false, label: "Orçamento" });
    expect(MODULE_ROUTES.dre_orcamento).toBe("/dre/orcamento");
  });

  // A ficha "Quero ser cliente" do portal entrega aqui (05/10/2026). É o que
  // faz o Comercial aparecer na sidebar: setor sem módulo ligado não aparece.
  it("Leads é o módulo do Comercial, em /leads, ligado por padrão", () => {
    expect(getModuleDef("comercial_leads")).toMatchObject({ sectorCode: "comercial", defaultEnabled: true, label: "Leads", group: "Prospecção" });
    expect(MODULE_ROUTES.comercial_leads).toBe("/leads");
    expect(slugDoGrupo("Prospecção")).toBe("prospeccao");
  });

  it("Documentos Fiscais nasce desligado", () => {
    expect(getModuleDef("fiscal_documentos")?.defaultEnabled).toBe(false);
  });
});

// Grupo fora da ordem não aparece na sidebar nem no hub do setor: `agruparModulos`
// percorre `ORDEM_DOS_GRUPOS`, então o item cairia num grupo que ninguém desenha.
// É a mesma classe de defeito das duas cópias do de-para, uma casa adiante.
describe("grupos dos módulos", () => {
  it("todo grupo usado está na ordem de exibição", () => {
    const fora = MODULE_CATALOG.filter((m) => !ORDEM_DOS_GRUPOS.includes(m.group)).map((m) => `${m.code} -> ${m.group}`);
    expect(fora).toEqual([]);
  });

  it("agrupar não perde módulo, e respeita a ordem dos grupos", () => {
    for (const setor of new Set(MODULE_CATALOG.map((m) => m.sectorCode))) {
      const modulos = getModulesForSector(setor);
      const grupos = agruparModulos(modulos);
      expect(grupos.flatMap((g) => g.itens.map((i) => i.code)).sort()).toEqual(modulos.map((m) => m.code).sort());
      const posicoes = grupos.map((g) => ORDEM_DOS_GRUPOS.indexOf(g.grupo));
      expect(posicoes).toEqual([...posicoes].sort((a, b) => a - b));
    }
  });

  it("código fora do catálogo não desaparece do menu", () => {
    const grupos = agruparModulos([{ code: "modulo_que_nao_existe" }]);
    expect(grupos).toEqual([{ grupo: "Apoio", itens: [{ code: "modulo_que_nao_existe" }] }]);
  });

  // O slug do grupo é segmento de rota (`/setor/bpo/grupo/banco-e-caixa`): dois
  // grupos com o mesmo slug fariam um deles abrir a tela do outro.
  it("o slug do grupo vai e volta, sem acento, espaço nem repetição", () => {
    const slugs = ORDEM_DOS_GRUPOS.map(slugDoGrupo);
    expect(new Set(slugs).size).toBe(slugs.length);
    expect(slugs.filter((s) => !/^[a-z0-9-]+$/.test(s))).toEqual([]);
    for (const grupo of ORDEM_DOS_GRUPOS) {
      expect(grupoDoSlug(slugDoGrupo(grupo))).toBe(grupo);
    }
    expect(slugDoGrupo("Vendas e notas")).toBe("vendas-e-notas");
    expect(slugDoGrupo("Finanças")).toBe("financas");
    expect(grupoDoSlug("operacao")).toBe("Operação");
    expect(grupoDoSlug("grupo-que-nao-existe")).toBeNull();
    expect(grupoDoSlug(null)).toBeNull();
  });

  it("todo grupo tem ícone", () => {
    const sem = ORDEM_DOS_GRUPOS.filter((g) => !ICONE_DO_GRUPO[g]);
    expect(sem).toEqual([]);
  });

  // Desde 05/12/2026 (MIG-1084, menu A) a Prévia de fechamento vem antes, solta, no grupo só dela.
  // Desde 06/12/2026 (MEL-1150, menu A do paralelo com o Omie), os grupos são os módulos do Omie.
  it("o BPO abre pela Prévia de fechamento e por Finanças, e os grupos são os módulos do Omie", () => {
    const blocos = agruparModulos(getModulesForSector("bpo"));
    const grupos = blocos.map((g) => g.grupo);
    expect(grupos.slice(0, 2)).toEqual(["Fechamento", "Finanças"]);
    expect(blocos[0].itens.map((m) => m.code)).toEqual(["bpo_previa_fechamento"]);
    // A Produção (08/12/2026, FUN-1227) logo depois do Estoque, como no Omie.
    expect(ORDEM_DO_MENU_DO_SETOR.bpo).toEqual(["Fechamento", "Finanças", "Vendas e notas", "Compras", "Estoque", "Produção", "Relatórios", "Cliente", "Cadastros"]);
    expect(ORDEM_DO_SETOR_VENCE_AS_CORES.has("bpo")).toBe(true);
    // O Finanças do Omie num grupo só: contas, conciliação, fluxo e DRE.
    const financas = getModulesForSector("bpo").filter((m) => m.group === "Finanças").map((m) => m.code);
    expect(financas).toEqual(expect.arrayContaining(["bpo_contas_pagar", "bpo_contas_receber", "bpo_lancamentos", "bpo_cobranca", "bpo_conciliacao", "bpo_fluxo_caixa", "bpo_dre"]));
    expect(getModuleDef("bpo_emitir_nfse")?.group).toBe("Vendas e notas");
    // A ordem das telas do BPO só tem telas do BPO, cada uma uma vez.
    const ordemDasTelas = ORDEM_DAS_TELAS_DO_SETOR.bpo;
    expect(new Set(ordemDasTelas).size).toBe(ordemDasTelas.length);
    for (const c of ordemDasTelas) expect(getModuleDef(c)?.sectorCode, c).toBe("bpo");
  });

  it("os endereços dos grupos antigos do BPO levam a Finanças", async () => {
    const regra = ((await nextConfig.redirects?.()) ?? []).find((r) => r.source.startsWith("/setor/bpo/grupo/:grupo"));
    expect(regra?.destination).toBe(`/setor/bpo/grupo/${slugDoGrupo("Finanças")}`);
    for (const antigo of ["contas", "banco-e-caixa", "resultado"]) expect(regra?.source).toContain(antigo);
  });
});

// A Gestão (05/12/2026, MEL-1126): o Painel de Gestão e os Indicadores de RH
// soltos no alto, sem o grupo "Relatórios" de duas telas.
describe("o menu da Gestão", () => {
  it("o Painel de Gestão e os Indicadores de RH ficam cada um num grupo só dele, nesta ordem", () => {
    const daGestao = getModulesForSector("gestao");
    const doGrupo = (g: string) => daGestao.filter((m) => m.group === g).map((m) => m.code);
    expect(doGrupo("Relatórios")).toEqual(["gestao_painel"]);
    expect(doGrupo("Pessoas")).toEqual(["gestao_indicadores_rh"]);
    expect(ORDEM_DO_MENU_DO_SETOR.gestao).toEqual(["Relatórios", "Pessoas"]);
  });
});

// O menu do Tech e do Societário (09/11/2026, pedido do Kauan).
describe("o menu do Tech e do Societário", () => {
  it("a ordem de cada setor só tem grupos que existem, cada um uma vez, e usados pelo setor", () => {
    for (const [setor, grupos] of Object.entries(ORDEM_DO_MENU_DO_SETOR)) {
      expect(new Set(grupos).size).toBe(grupos.length);
      for (const g of grupos) {
        expect(ORDEM_DOS_GRUPOS).toContain(g);
        expect(MODULE_CATALOG.some((m) => m.group === g && m.sectorCode === setor), `${setor}: ${g}`).toBe(true);
      }
    }
  });

  it("no Tech, cada tela do menu tem um grupo só dela — todas avulsas, menos o Controle interno, que vai para o Geral", () => {
    // Os módulos da API (07/12/2026) não são tela do menu: ficam fora da conta.
    const doMenu = getModulesForSector("tech").filter((m) => m.code !== MODULO_NO_LUGAR_DOS_QUADROS && !MODULOS_FORA_DO_MENU.has(m.code));
    expect(new Set(doMenu.map((m) => m.group)).size).toBe(doMenu.length);
    expect(getModuleDef(MODULO_NO_LUGAR_DOS_QUADROS)?.label).toBe("Controle interno");
  });

  it("os nomes novos: Orquestrador e Tarefas automáticas; nenhuma tela do Tech ou do Societário recuada", () => {
    expect(getModuleDef("tech_ops_center")?.label).toBe("Orquestrador");
    expect(getModuleDef("societario_robo")?.label).toBe("Tarefas automáticas");
    expect(MODULE_ROUTES.societario_robo).toBe("/robo");
    expect(MODULE_CATALOG.filter((m) => (m.sectorCode === "tech" || m.sectorCode === "societario") && m.telaMae).map((m) => m.code)).toEqual([]);
  });

  it("o grupo Licenças virou Regularização, e o endereço antigo do grupo leva ao novo", async () => {
    expect(grupoDoSlug("licencas")).toBeNull();
    expect(grupoDoSlug("regularizacao")).toBe("Regularização");
    const regra = ((await nextConfig.redirects?.()) ?? []).find((r) => r.source === "/setor/:code/grupo/licencas");
    expect(regra?.destination).toBe(`/setor/:code/grupo/${slugDoGrupo("Regularização")}`);
  });
});

describe("Conversas fora do menu e de Setores e módulos (04/12/2026, MEL-1060)", () => {
  it("o módulo segue no catálogo, mas sai do menu e da lista de módulos", () => {
    expect(getModuleDef("controladoria_conversas")).toBeDefined();
    expect(MODULOS_FORA_DO_MENU.has("controladoria_conversas")).toBe(true);
    expect(MODULOS_SEM_CONFIGURACAO.has("controladoria_conversas")).toBe(true);
  });

  it("módulo sem configuração também está fora do menu", () => {
    for (const code of MODULOS_SEM_CONFIGURACAO) expect(MODULOS_FORA_DO_MENU.has(code), code).toBe(true);
  });
});

// A API do Connect (07/12/2026, FUN-1161): a leitura vem em todo plano, a
// escrita nasce desligada; nenhuma das duas é tela do menu nem faz o Tech
// aparecer na troca de setor.
describe("módulos da API", () => {
  it("leitura ligada e em todo plano; escrita desligada; os dois fora do menu, na tela das chaves", async () => {
    const { MODULOS_DA_API, MODULOS_EM_TODO_PLANO } = await import("./module-catalog");
    expect(getModuleDef("api_leitura")).toMatchObject({ sectorCode: "tech", defaultEnabled: true, fixedSector: true });
    expect(getModuleDef("api_escrita")).toMatchObject({ sectorCode: "tech", defaultEnabled: false, fixedSector: true });
    expect([...MODULOS_DA_API]).toEqual(["api_leitura", "api_escrita"]);
    expect([...MODULOS_EM_TODO_PLANO]).toEqual(["api_leitura"]);
    for (const code of MODULOS_DA_API) expect(MODULOS_FORA_DO_MENU.has(code)).toBe(true);
    expect(MODULE_ROUTES.api_leitura).toBe("/admin/integracoes/api");
  });
});
