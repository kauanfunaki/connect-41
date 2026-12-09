import { existsSync, readdirSync, statSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import {
  AREAS,
  localDaRota,
  menuDasConfiguracoes,
  podeAbrirInicio,
  trilhaDasConfiguracoes,
  type QuemConfigura,
} from "./areas";

const SUPER: QuemConfigura = { role: "SUPER_ADMIN", setores: 0, autoatendimento: false };
const ADMIN: QuemConfigura = { role: "ADMIN", setores: 0, autoatendimento: false };
const ADMIN_AUTO: QuemConfigura = { role: "ADMIN", setores: 0, autoatendimento: true };
const GESTOR: QuemConfigura = { role: "SECTOR_ADMIN", setores: 2, autoatendimento: false };
const GESTOR_SEM_SETOR: QuemConfigura = { role: "SECTOR_ADMIN", setores: 0, autoatendimento: false };
const COLABORADOR: QuemConfigura = { role: "SECTOR_USER", setores: 1, autoatendimento: false };
const LEITURA: QuemConfigura = { role: "READONLY", setores: 0, autoatendimento: false };

/** O menu como uma lista "área: tela, tela" — fácil de ler quando o teste falha. */
function telasDoMenu(quem: QuemConfigura): Record<string, string[]> {
  const menu = menuDasConfiguracoes(quem);
  if (!menu) return {};
  return Object.fromEntries(menu.areas.map((a) => [a.rotulo, a.telas.map((t) => t.rotulo)]));
}

describe("menu das configurações por papel", () => {
  it("Super Admin vê as seis áreas e a Plataforma, sem Minha assinatura", () => {
    const menu = telasDoMenu(SUPER);
    expect(Object.keys(menu)).toEqual([
      "Escritório",
      "Pessoas e acessos",
      "Setores e módulos",
      "Atendimento ao cliente",
      "Obrigações e cálculos",
      "Integrações e IA",
      "Plataforma",
    ]);
    expect(menu["Escritório"]).toEqual(["Dados do escritório", "Feriados"]);
    // "Clientes e planos" virou "Plataforma" em 09/12/2026, com o Backup (FUN-1296).
    expect(menu["Plataforma"]).toEqual(["Workspaces", "Assinaturas", "Planos", "Auditoria", "Backup"]);
    expect(menuDasConfiguracoes(SUPER)?.inicio).toBe(true);
  });

  it("Administrador vê as seis áreas, sem a Plataforma; Minha assinatura só em autoatendimento", () => {
    expect(Object.keys(telasDoMenu(ADMIN))).not.toContain("Plataforma");
    expect(Object.keys(telasDoMenu(ADMIN))).toHaveLength(6);
    expect(telasDoMenu(ADMIN)["Escritório"]).not.toContain("Minha assinatura");
    expect(telasDoMenu(ADMIN_AUTO)["Escritório"]).toEqual(["Dados do escritório", "Minha assinatura", "Feriados"]);
    // "Rotinas e cálculos" virou "Obrigações e cálculos" em 04/12/2026 (MEL-1058,
    // escolha B do ponto 18): cada tela foi para a área do assunto dela, e
    // continuam seis áreas.
    expect(telasDoMenu(ADMIN)["Obrigações e cálculos"]).toEqual([
      "Obrigações recorrentes",
      "Obrigações por regime",
      "Plano de contas",
    ]);
    expect(telasDoMenu(ADMIN)["Atendimento ao cliente"]).toEqual([
      "Atendimento",
      "Acessos ao portal",
      "Telas liberadas",
      "Assuntos das solicitações",
    ]);
    // Competências saiu daqui em 20/10/2026: é uma aba de Avaliações de
    // desempenho, de quem gere o módulo (escolha 8A).
    // Os 19 cartões do administrador em autoatendimento (levantamento de 14/10),
    // mais o Portal em duas telas (Acessos e Telas liberadas) e o atalho do
    // Horário da Agenda, que é um trecho de Setores e módulos — menos Competências,
    // que foi para Avaliações de desempenho; Módulos, que virou parte de
    // Setores e módulos; e Atendentes e vínculos, que foi para o painel do
    // usuário e para o Chatwoot em Integrações (8A, 4A e 3A, 20/10). Inclui
    // também o catálogo de Chamados internos e as Obrigações por regime (22/10),
    // e os Envios ao cliente do Portal (23/10).
    const total = Object.values(telasDoMenu(ADMIN_AUTO)).flat().length;
    // E o Atendimento, o WhatsApp do escritório (10/11/2026). Menos os Envios
    // ao cliente (campo da aba Acessos) e o Modelo de pastas (abre pelos
    // Arquivos), que saíram em 02/12/2026 (MEL-945).
    // E menos Campos customizados (saíram das telas) e Tags (foram para o
    // Quadro de tarefas do setor), também em 02/12/2026 (MEL-945).
    // E o WhatsApp, os números por uso com o custo (02/12/2026, FUN-966).
    // O Cálculo de rescisão do DP atual saiu na etapa 5 do DP único (07/12/2026, MIG-1173).
    // E menos a Inteligência artificial, que foi para a tela Ceci da Tech
    // (08/12/2026, tema 18B, MEL-1194).
    expect(total).toBe(19 + 1 + 1 - 3 + 1 + 1 + 1 + 1 - 2 - 2 + 1 - 1 - 1);
    expect(telasDoMenu(ADMIN)["Integrações e IA"]).toEqual(["Integrações", "WhatsApp"]);
    // O Horário da Agenda mora em Setores e módulos desde 02/12/2026 (MEL-944).
    // Os Chamados internos, desde 04/12/2026 (MEL-1058).
    expect(telasDoMenu(ADMIN)["Setores e módulos"]).toEqual(["Setores e módulos", "Horário da Agenda", "Chamados internos"]);
  });

  it("nenhuma tela mudou de endereço com a troca de área de 04/12/2026", () => {
    expect(localDaRota("/admin/feriados")).toMatchObject({ area: { chave: "escritorio" }, tela: { chave: "feriados" } });
    expect(localDaRota("/admin/modulos/helpdesk")).toMatchObject({ area: { chave: "setores" }, tela: { chave: "helpdesk" } });
    // O Atendimento foi para /admin/atendimento em 07/12/2026 (MEL-1211); o endereço antigo redireciona.
    expect(localDaRota("/admin/atendimento")).toMatchObject({ area: { chave: "portal" }, tela: { chave: "atendimento" } });
    const telas = AREAS.flatMap((a) => a.telas.map((t) => t.chave));
    expect(new Set(telas).size).toBe(telas.length);
  });

  it("gestor de setor vê só o que abre hoje: obrigações por regime e integrações — sem Plano de contas (dava 404)", () => {
    expect(telasDoMenu(GESTOR)).toEqual({
      "Obrigações e cálculos": ["Obrigações por regime"],
      "Integrações e IA": ["Integrações"],
    });
    expect(menuDasConfiguracoes(GESTOR)?.inicio).toBe(true);
  });

  it("o cartão de Integrações do gestor fala só das reuniões; o do administrador, de tudo que a tela tem", () => {
    const doGestor = menuDasConfiguracoes(GESTOR)!.areas.flatMap((a) => a.telas).find((t) => t.chave === "integracoes")!;
    const doAdmin = menuDasConfiguracoes(ADMIN)!.areas.flatMap((a) => a.telas).find((t) => t.chave === "integracoes")!;
    expect(doGestor.descricao).toMatch(/reuni/);
    expect(doGestor.descricao).not.toMatch(/Serpro/);
    for (const nome of ["Serpro", "Omie", "WhatsApp", "IA", "reuniões"]) expect(doAdmin.descricao).toContain(nome);
    // O Chatwoot saiu da tela de Integrações em 02/12/2026 (MEL-945).
    expect(doAdmin.descricao).not.toMatch(/Chatwoot/);
  });

  it("gestor sem setor só tem Integrações e não abre o início", () => {
    expect(telasDoMenu(GESTOR_SEM_SETOR)).toEqual({ "Integrações e IA": ["Integrações"] });
    expect(menuDasConfiguracoes(GESTOR_SEM_SETOR)?.inicio).toBe(false);
    expect(podeAbrirInicio(GESTOR_SEM_SETOR)).toBe(false);
  });

  it("colaborador e Somente leitura ficam sem menu — só a própria conta", () => {
    expect(menuDasConfiguracoes(COLABORADOR)).toBeNull();
    expect(menuDasConfiguracoes(LEITURA)).toBeNull();
    expect(podeAbrirInicio(COLABORADOR)).toBe(false);
  });
});

// ─── Toda tela de /admin tem área ────────────────────────────────────────────

const APP = path.join(process.cwd(), "src", "app", "(app)");

/** As rotas de página debaixo de um diretório, com `[id]` trocado por um valor. */
function rotasDasPaginas(dir: string, base: string, out: string[] = []): string[] {
  for (const nome of readdirSync(dir)) {
    const p = path.join(dir, nome);
    if (statSync(p).isDirectory()) {
      // Grupo de rota "(x)" não entra no endereço; "[id]" vira um valor qualquer.
      const segmento = nome.startsWith("(") ? "" : nome.startsWith("[") ? "x1" : nome;
      rotasDasPaginas(p, segmento ? `${base}/${segmento}` : base, out);
    } else if (nome === "page.tsx") out.push(base);
  }
  return out;
}

describe("toda tela de configuração cai numa área", () => {
  const rotas = rotasDasPaginas(path.join(APP, "admin"), "/admin");

  it("a varredura acha as telas de /admin", () => {
    expect(rotas).toContain("/admin");
    expect(rotas).toContain("/admin/usuarios/x1/editar");
    expect(rotas.length).toBeGreaterThan(30);
  });

  // Endereços antigos que só redirecionam: não têm tela, então não têm área.
  // /admin/tags vai para o Quadro de tarefas do setor da tag (02/12/2026,
  // MEL-945): o destino depende do banco, não cabe no next.config.
  // /admin/permissoes-sensiveis vai para Permissões › Dados sensíveis (6C-2).
  // Os assuntos viraram aba do Portal e o Atendimento foi para /admin/atendimento
  // em 07/12/2026 (MEL-1212, MEL-1211); /admin/ia vai para a aba correspondente
  // da Ceci, da Tech (08/12/2026, tema 18B, MEL-1194): os endereços antigos só
  // redirecionam.
  const SO_REDIRECIONAM = [
    "/admin/tags",
    "/admin/permissoes-sensiveis",
    "/admin/assuntos",
    "/admin/assuntos/novo",
    "/admin/assuntos/x1/editar",
    "/admin/modulos/atendimento",
    "/admin/ia",
  ];

  it("cada página de /admin (fora o início) tem área — tela nova sem área quebra este teste", () => {
    const semArea = rotas.filter((r) => r !== "/admin" && !SO_REDIRECIONAM.includes(r) && !localDaRota(r));
    expect(semArea).toEqual([]);
  });

  it("Campos sensíveis virou Permissões, em /admin/permissoes (6C-2); o endereço antigo só redireciona", () => {
    expect(localDaRota("/admin/permissoes")).toMatchObject({ area: { chave: "pessoas" }, tela: { chave: "sensiveis", rotulo: "Permissões" } });
    expect(telasDoMenu(ADMIN)["Pessoas e acessos"]).toEqual(["Usuários", "Permissões"]);
    for (const r of SO_REDIRECIONAM) expect(rotas).toContain(r);
  });

  it("cada tela do catálogo existe de verdade", () => {
    const rotasDoCatalogo = AREAS.flatMap((a) => a.telas).flatMap((t) => (t.rota ? [t.rota] : []));
    const faltando = rotasDoCatalogo.filter((r) => !existsSync(path.join(APP, ...r.split("/").filter(Boolean), "page.tsx")));
    expect(faltando).toEqual([]);
    expect(existsSync(path.join(APP, "configuracoes", "page.tsx"))).toBe(true);
  });

  it("as obrigações por regime são uma tela própria dentro de /admin/obrigacoes", () => {
    expect(localDaRota("/admin/obrigacoes/regime")).toMatchObject({ tela: { chave: "obrigacoes-por-regime" }, dentro: false });
    expect(localDaRota("/admin/obrigacoes")).toMatchObject({ tela: { chave: "obrigacoes" } });
  });

  it("as telas de dentro herdam a área e a tela da lista", () => {
    expect(localDaRota("/admin/usuarios/novo")).toMatchObject({ area: { chave: "pessoas" }, tela: { chave: "usuarios" }, dentro: true });
    expect(localDaRota("/admin/workspaces/abc")).toMatchObject({ area: { chave: "plataforma" }, tela: { chave: "workspaces" } });
    expect(localDaRota("/admin/usuarios")).toMatchObject({ dentro: false });
    expect(localDaRota("/admin")).toBeNull();
    expect(localDaRota("/empresas")).toBeNull();
  });

  it("no Portal, a aba decide a tela", () => {
    expect(localDaRota("/admin/portal")?.tela.chave).toBe("portal-acessos");
    expect(localDaRota("/admin/portal", "acessos")?.tela.chave).toBe("portal-acessos");
    expect(localDaRota("/admin/portal", "telas")?.tela.chave).toBe("portal-telas");
    // Os assuntos das solicitações são aba do Portal desde 07/12/2026 (MEL-1212).
    expect(localDaRota("/admin/portal", "assuntos")?.tela.chave).toBe("assuntos");
  });

  it("o WhatsApp e a página de um número ficam em Integrações e IA, só para o administrador", () => {
    expect(localDaRota("/admin/whatsapp")).toMatchObject({ area: { chave: "integracoes" }, tela: { chave: "whatsapp" }, dentro: false });
    expect(localDaRota("/admin/whatsapp/abc")).toMatchObject({ tela: { chave: "whatsapp" }, dentro: true });
    expect(telasDoMenu(GESTOR)["Integrações e IA"]).not.toContain("WhatsApp");
  });

  it("Minha assinatura fica em Escritório", () => {
    expect(localDaRota("/assinatura")?.area.chave).toBe("escritorio");
  });
});

describe("trilha das configurações", () => {
  it("tela de uma área: Configurações › área, com links para o início", () => {
    expect(trilhaDasConfiguracoes("/admin/usuarios", null, ADMIN)).toEqual([
      { rotulo: "Configurações", href: "/admin" },
      { rotulo: "Pessoas e acessos", href: "/admin#area-pessoas" },
    ]);
  });

  it("tela de dentro ganha o nome da tela, com link para a lista", () => {
    // Era a edição de uma tag, que saiu das Configurações em 02/12/2026 (MEL-945).
    expect(trilhaDasConfiguracoes("/admin/usuarios/x1/editar", null, ADMIN)).toEqual([
      { rotulo: "Configurações", href: "/admin" },
      { rotulo: "Pessoas e acessos", href: "/admin#area-pessoas" },
      { rotulo: "Usuários", href: "/admin/usuarios" },
    ]);
  });

  it("a auditoria e o backup ficam na Plataforma", () => {
    expect(trilhaDasConfiguracoes("/admin/auditoria", null, SUPER).map((i) => i.rotulo)).toEqual(["Configurações", "Plataforma"]);
    expect(trilhaDasConfiguracoes("/admin/backup", null, SUPER).map((i) => i.rotulo)).toEqual(["Configurações", "Plataforma"]);
    expect(menuDasConfiguracoes(ADMIN)?.areas.flatMap((a) => a.telas.map((t) => t.chave))).not.toContain("backup");
  });

  it("Telas liberadas do Portal", () => {
    expect(trilhaDasConfiguracoes("/admin/portal", "telas", ADMIN).map((i) => i.rotulo)).toEqual(["Configurações", "Atendimento ao cliente"]);
  });

  it("o início não tem trilha; a conta tem", () => {
    expect(trilhaDasConfiguracoes("/admin", null, ADMIN)).toEqual([]);
    expect(trilhaDasConfiguracoes("/configuracoes", null, ADMIN)).toEqual([
      { rotulo: "Configurações", href: "/admin" },
      { rotulo: "Sua conta" },
    ]);
  });

  it("quem não abre o início vê a trilha sem link", () => {
    expect(trilhaDasConfiguracoes("/admin/integracoes", null, GESTOR_SEM_SETOR)).toEqual([
      { rotulo: "Configurações", href: undefined },
      { rotulo: "Integrações e IA", href: undefined },
    ]);
  });
});
