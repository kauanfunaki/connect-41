import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

// O salário restrito no DP (08/12/2026, decisão do Kauan): quem entra em DP ›
// Colaboradores só pelo "Também em…" (o Recrutamento, que a etapa 2 copiou do
// Quadro de pessoal) vê "Restrito" enquanto o "Ver salário" do setor estiver
// desligado (o padrão); ligado, vê quem também tem a permissão de salário. Na
// empresa do escritório, quem não tem a permissão vê "Restrito". Restrito não
// abre o contrato, a competência nem o holerite. Perfis simulados de um setor
// só, como pede a regra de teste de gate por setor (a conta do Kauan é admin e
// vê tudo).

const estado = vi.hoisted(() => ({
  permissaoDeSalario: false,
  doEscritorio: ["escritorio"] as string[],
  setores: {} as Record<string, string[] | null>,
  /** O "Ver salário" ligado, por tela. */
  veem: {} as Record<string, string[]>,
}));

vi.mock("@/lib/auth/sensitiveFields", () => ({ canViewSensitiveField: vi.fn(async () => estado.permissaoDeSalario) }));
vi.mock("@/lib/empresas/doEscritorioServidor", () => ({ empresasDoEscritorio: vi.fn(async () => estado.doEscritorio) }));
vi.mock("@/lib/modules", () => ({
  setoresDoModulo: vi.fn(async (_t: string, m: string) => estado.setores[m] ?? null),
  lerSetoresQueVeemSalario: vi.fn(async (_t: string, m: string) => new Set(estado.veem[m] ?? [])),
}));

const { entraSoPeloTambemEm, motivoDoSalarioRestrito, tambemEmLiberaOSalario, TELAS_COM_SALARIO } = await import("./salarioRestrito");
const { salarioRestrito, salarioRestritoNoModulo } = await import("./salarioRestritoServidor");
const { MODULE_CATALOG } = await import("@/lib/module-catalog");
const { resolverSetorDoModulo, resolverSetoresDoModulo } = await import("@/lib/modulo-setor");
import type { AuthContext } from "@/lib/auth/context";

/** Os setores da tela no escritório: o dono do catálogo e o "Também em…" pedido. */
const setoresDaTela = (code: string, tambemEm: string[] = []) => {
  const def = MODULE_CATALOG.find((m) => m.code === code)!;
  return resolverSetoresDoModulo(resolverSetorDoModulo(def.sectorCode, null), tambemEm);
};

function quem(setores: string[], role: AuthContext["role"] = "SECTOR_USER"): AuthContext {
  return { userId: "u1", tenantId: "t1", homeTenantId: "t1", role, sectors: setores, subscriptionReadOnly: false, canSelfRegularizeSubscription: false, activeSector: null } as AuthContext;
}

const COLABORADORES = setoresDaTela("dp2_colaboradores", ["recrutamento"]);
const SO_DO_RECRUTAMENTO = quem(["recrutamento"]);
const DO_DP = quem([COLABORADORES[0]]);
const ADMIN = quem([], "ADMIN");

beforeEach(() => {
  estado.permissaoDeSalario = false;
  estado.doEscritorio = ["escritorio"];
  estado.veem = {};
  estado.setores = { dp2_colaboradores: COLABORADORES, dp2_competencia: setoresDaTela("dp2_competencia", ["recrutamento"]), dp2_decimo: setoresDaTela("dp2_decimo") };
});

describe("salário restrito: a regra", () => {
  it("o dono da tela é o DP, e o Recrutamento está no \"Também em…\"", () => {
    expect(COLABORADORES[0]).not.toBe("recrutamento");
    expect(COLABORADORES).toContain("recrutamento");
  });

  it("só pelo \"Também em…\": quem não é do setor dono nem vê todos os setores", () => {
    expect(entraSoPeloTambemEm(SO_DO_RECRUTAMENTO, COLABORADORES)).toBe(true);
    expect(entraSoPeloTambemEm(DO_DP, COLABORADORES)).toBe(false);
    expect(entraSoPeloTambemEm(quem(["recrutamento", COLABORADORES[0]]), COLABORADORES)).toBe(false);
    expect(entraSoPeloTambemEm(ADMIN, COLABORADORES)).toBe(false);
    expect(entraSoPeloTambemEm(quem([], "SUPER_ADMIN"), COLABORADORES)).toBe(false);
    expect(entraSoPeloTambemEm(quem([], "READONLY"), COLABORADORES)).toBe(false);
  });

  it("pelo \"Também em…\": a opção do setor primeiro, depois a permissão; fora dele, a equipe pede a permissão", () => {
    const m = (temPermissaoDeSalario: boolean, soPeloTambemEm: boolean, tambemEmLiberado: boolean, daEquipe: boolean) =>
      motivoDoSalarioRestrito({ temPermissaoDeSalario, soPeloTambemEm, tambemEmLiberado, daEquipe });
    expect(m(true, true, false, false)).toBe("tambem-em");
    expect(m(false, true, false, true)).toBe("tambem-em");
    expect(m(false, true, true, false)).toBe("sem-permissao");
    expect(m(true, true, true, true)).toBeNull();
    expect(m(false, false, false, true)).toBe("equipe");
    expect(m(true, false, false, true)).toBeNull();
    expect(m(false, false, false, false)).toBeNull();
  });

  it("basta um setor da pessoa no \"Também em…\" com a opção ligada; o dono não conta", () => {
    const tela = [COLABORADORES[0], "recrutamento", "comercial"];
    expect(tambemEmLiberaOSalario(quem(["recrutamento"]), tela, new Set())).toBe(false);
    expect(tambemEmLiberaOSalario(quem(["recrutamento"]), tela, new Set(["recrutamento"]))).toBe(true);
    expect(tambemEmLiberaOSalario(quem(["recrutamento", "comercial"]), tela, new Set(["comercial"]))).toBe(true);
    expect(tambemEmLiberaOSalario(quem(["comercial"]), tela, new Set(["recrutamento"]))).toBe(false);
    expect(tambemEmLiberaOSalario(quem(["recrutamento"]), tela, new Set([COLABORADORES[0]]))).toBe(false);
  });

  it("as telas com a opção: Colaboradores, a competência, o 13º, o Painel do DP (Indicadores), Férias e Rescisões (BUG-1273)", () => {
    expect([...TELAS_COM_SALARIO].sort()).toEqual(["dp2_colaboradores", "dp2_competencia", "dp2_decimo", "dp2_ferias", "dp2_painel", "dp2_rescisoes"]);
  });

  it("Férias e Rescisões pelo \"Também em…\" ou na equipe sem a permissão: restrito (decisão de 08/12/2026, BUG-1273)", async () => {
    for (const tela of ["dp2_ferias", "dp2_rescisoes"]) {
      estado.setores[tela] = setoresDaTela(tela, ["recrutamento"]);
      expect(await salarioRestritoNoModulo(SO_DO_RECRUTAMENTO, tela, "cliente"), tela).toBe("tambem-em");
      expect(await salarioRestritoNoModulo(DO_DP, tela, "cliente"), tela).toBeNull();
      expect(await salarioRestritoNoModulo(DO_DP, tela, "escritorio"), tela).toBe("equipe");
    }
  });

  it("Painel do DP pelo \"Também em…\": restrito sem a opção; o DP vê na cliente e, sem a permissão, não na equipe (BUG-1273)", async () => {
    const PAINEL = setoresDaTela("dp2_painel", ["recrutamento"]);
    estado.setores.dp2_painel = PAINEL;
    expect(await salarioRestritoNoModulo(SO_DO_RECRUTAMENTO, "dp2_painel", "cliente")).toBe("tambem-em");
    expect(await salarioRestritoNoModulo(DO_DP, "dp2_painel", "cliente")).toBeNull();
    expect(await salarioRestritoNoModulo(DO_DP, "dp2_painel", "escritorio")).toBe("equipe");
    estado.veem = { dp2_painel: ["recrutamento"] };
    estado.permissaoDeSalario = true;
    expect(await salarioRestritoNoModulo(SO_DO_RECRUTAMENTO, "dp2_painel", "cliente")).toBeNull();
  });
});

describe("salário restrito: os perfis em DP › Colaboradores", () => {
  it("Recrutamento pelo \"Também em…\", opção desligada (o padrão): restrito em toda empresa, mesmo com a permissão", async () => {
    expect(await salarioRestrito(SO_DO_RECRUTAMENTO, "dp2_colaboradores", COLABORADORES, "cliente")).toBe("tambem-em");
    expect(await salarioRestrito(SO_DO_RECRUTAMENTO, "dp2_colaboradores", COLABORADORES, "escritorio")).toBe("tambem-em");
    estado.permissaoDeSalario = true;
    expect(await salarioRestrito(SO_DO_RECRUTAMENTO, "dp2_colaboradores", COLABORADORES, "cliente")).toBe("tambem-em");
  });

  it("opção ligada + pessoa com a permissão de salário: vê (também a equipe do escritório)", async () => {
    estado.veem = { dp2_colaboradores: ["recrutamento"] };
    estado.permissaoDeSalario = true;
    expect(await salarioRestrito(SO_DO_RECRUTAMENTO, "dp2_colaboradores", COLABORADORES, "cliente")).toBeNull();
    expect(await salarioRestrito(SO_DO_RECRUTAMENTO, "dp2_colaboradores", COLABORADORES, "escritorio")).toBeNull();
  });

  it("opção ligada + pessoa sem a permissão de salário: restrito", async () => {
    estado.veem = { dp2_colaboradores: ["recrutamento"] };
    expect(await salarioRestrito(SO_DO_RECRUTAMENTO, "dp2_colaboradores", COLABORADORES, "cliente")).toBe("sem-permissao");
    expect(await salarioRestrito(SO_DO_RECRUTAMENTO, "dp2_colaboradores", COLABORADORES, "escritorio")).toBe("sem-permissao");
  });

  it("a opção é da tela: ligada em Colaboradores não abre a competência", async () => {
    estado.veem = { dp2_colaboradores: ["recrutamento"] };
    estado.permissaoDeSalario = true;
    expect(await salarioRestrito(SO_DO_RECRUTAMENTO, "dp2_competencia", estado.setores.dp2_competencia!, "cliente")).toBe("tambem-em");
  });

  it("usuário do DP sem a permissão de salário: vê nas clientes, restrito na empresa do escritório", async () => {
    expect(await salarioRestrito(DO_DP, "dp2_colaboradores", COLABORADORES, "cliente")).toBeNull();
    expect(await salarioRestrito(DO_DP, "dp2_colaboradores", COLABORADORES, "escritorio")).toBe("equipe");
  });

  it("usuário do DP com a permissão de salário vê tudo", async () => {
    estado.permissaoDeSalario = true;
    expect(await salarioRestrito(DO_DP, "dp2_colaboradores", COLABORADORES, "cliente")).toBeNull();
    expect(await salarioRestrito(DO_DP, "dp2_colaboradores", COLABORADORES, "escritorio")).toBeNull();
  });

  it("admin: vê nas clientes; na empresa do escritório, só com a permissão (o grant é explícito)", async () => {
    expect(await salarioRestrito(ADMIN, "dp2_colaboradores", COLABORADORES, "cliente")).toBeNull();
    expect(await salarioRestrito(ADMIN, "dp2_colaboradores", COLABORADORES, "escritorio")).toBe("equipe");
    estado.permissaoDeSalario = true;
    expect(await salarioRestrito(ADMIN, "dp2_colaboradores", COLABORADORES, "escritorio")).toBeNull();
  });
});

describe("salário restrito: a competência e o holerite (a competência serve ao 13º)", () => {
  const COMPETENCIA = ["dp2_competencia", "dp2_decimo"];

  it("o DP sem a permissão não baixa holerite da empresa do escritório; das clientes, baixa", async () => {
    expect(await salarioRestritoNoModulo(DO_DP, COMPETENCIA, "escritorio")).toBe("equipe");
    expect(await salarioRestritoNoModulo(DO_DP, COMPETENCIA, "cliente")).toBeNull();
  });

  it("o DP com a permissão e o admin com a permissão baixam", async () => {
    estado.permissaoDeSalario = true;
    expect(await salarioRestritoNoModulo(DO_DP, COMPETENCIA, "escritorio")).toBeNull();
    expect(await salarioRestritoNoModulo(ADMIN, COMPETENCIA, "escritorio")).toBeNull();
  });

  it("quem chega à competência só pelo \"Também em…\" fica restrito; com o \"Ver salário\" da competência e a permissão, baixa", async () => {
    expect(await salarioRestritoNoModulo(SO_DO_RECRUTAMENTO, COMPETENCIA, "cliente")).toBe("tambem-em");
    estado.veem = { dp2_competencia: ["recrutamento"] };
    estado.permissaoDeSalario = true;
    expect(await salarioRestritoNoModulo(SO_DO_RECRUTAMENTO, COMPETENCIA, "cliente")).toBeNull();
  });
});

describe("salário restrito: onde a regra vale", () => {
  const RAIZ = process.cwd();
  const ler = (...p: string[]) => readFileSync(path.join(RAIZ, ...p), "utf8");

  it("a tela de Colaboradores, o contrato e as abas com valores", () => {
    // Desde 09/12/2026 (MEL-1280) a tela é uma pasta: uma aba por arquivo.
    const pasta = path.join(RAIZ, "src", "app", "(app)", "dp2", "colaboradores");
    const arquivo = (nome: string) => readFileSync(path.join(pasta, nome), "utf8");
    expect(readdirSync(pasta).length).toBeGreaterThan(3);
    const pagina = arquivo("page.tsx");
    expect(pagina).toMatch(/const restrito = await salarioRestrito\(tela\.ctx, "dp2_colaboradores", tela\.setores, tela\.empresa\.id\)/);
    // O contrato: só grava sem a restrição, e restrito nenhum valor vai para a tela.
    const contrato = arquivo("ContratoDoColaborador.tsx");
    expect(contrato).toMatch(/acao=\{tela\.podeAgir && !escondeSalario \? salvarVinculoAction : undefined\}/);
    expect(contrato).toMatch(/if \(restrito !== null \|\| !tela\.podeAgir\) \{/);
    // O simulador, as ações em lote de salário, a convocação e a resilição, os documentos e o histórico salarial.
    expect(pagina).toMatch(/params\.simular === "1" && !escondeSalario && <SimularCusto/);
    expect(pagina).toMatch(/\{!escondeSalario && <ItemDoMenu href=\{hrefDaTela\(params, \{ simular: "1" \}\)\}>Simular custo/);
    const lista = arquivo("AbaColaboradores.tsx");
    expect(lista).toMatch(/if \(!escondeSalario\)\s+acoesEmLote\.push\(\{\s+chave: "reajuste"/);
    expect(lista).toMatch(/salario: !v \? null : escondeSalario \? "Restrito"/);
    expect(arquivo("AbaOcorrencias.tsx")).toMatch(/escondeSalario\s+\? Promise\.resolve\(\[\]\)\s+: prisma\.dp2Convocacao/);
    const documentos = arquivo("AbaDocumentos.tsx");
    expect(documentos).toMatch(/\{escondeSalario \? \(\s+<VazioDeSecao>\{TEXTO_DO_SALARIO_RESTRITO/);
    expect(documentos).toMatch(/const historico = escondeSalario\s+\? \[\]/);
    // A Transparência salarial (agora em components/dp2) não mostra nada com a restrição.
    expect(ler("src", "components", "dp2", "TransparenciaSalarial.tsx")).toMatch(/if \(escondeSalario\) return null;/);
  });

  it("as ações que gravam ou mostram o salário", () => {
    const acoes = ler("src", "app", "(app)", "dp2", "actions.ts");
    for (const nome of ["salvarVinculoAction", "reajusteColetivoAction", "aplicarNiveisAction", "reajusteDaHoraAulaAction", "guardarDocumentoAction"]) {
      const corpo = acoes.slice(acoes.indexOf(`export async function ${nome}(`)).slice(0, 2000);
      expect(corpo, nome).toMatch(/salarioRestritoNoModulo\(a\.ctx, "dp2_colaboradores"/);
    }
  });

  it("a competência, a lista de competências e as rotas de arquivo", () => {
    expect(ler("src", "app", "(app)", "dp2", "competencia", "[id]", "page.tsx")).toMatch(/salarioRestrito\(ctx, modulo, setor, comp\.companyId\)/);
    expect(ler("src", "components", "dp2", "TelaDeCompetencias.tsx")).toMatch(/salarioRestrito\(tela\.ctx, modulo, tela\.setores, tela\.empresa\.id\)/);
    expect(ler("src", "lib", "dp2", "saidas.ts")).toMatch(/salarioRestritoNoModulo\(ctx, MODULOS_DA_COMPETENCIA, comp\.companyId\)/);
    for (const rota of ["documentos", "quitacao", "ficha-financeira", "informe-rendimentos", "cadastrais"]) {
      expect(ler("src", "app", "api", "dp2", rota, "route.ts"), rota).toMatch(/salarioRestritoNoModulo\(ctx, "dp2_colaboradores"/);
    }
  });

  it("Férias e Rescisões: a tela esconde a simulação e os valores, e a gravação recusa (BUG-1273, item 13)", () => {
    for (const [tela, pasta] of [["dp2_ferias", "ferias"], ["dp2_rescisoes", "rescisoes"]] as const) {
      const pagina = ler("src", "app", "(app)", "dp2", pasta, "page.tsx");
      expect(pagina, tela).toContain(`const restrito = await salarioRestrito(tela.ctx, "${tela}", tela.setores, tela.empresa.id);`);
      expect(pagina, tela).toMatch(/if \(!restrito && pessoa\?\.dp2Vinculo && /);
      // Desde 09/12/2026 (MEL-1280, X16) a simulação é a janela de "+ Programar férias" / "+ Nova rescisão": restrito, ela não abre.
      expect(pagina, tela).toMatch(/const pode(Programar|Simular) = tela\.podeAgir && !restrito && /);
      expect(pagina, tela).toMatch(/restrito \? <span className="text-fg-muted">Restrito<\/span> : brl\(Number\(g\.liquido\)\)/);
    }
    const acoes = ler("src", "app", "(app)", "dp2", "actions.ts");
    for (const [nome, tela] of [["gravarFeriasAction", "dp2_ferias"], ["gravarRescisaoAction", "dp2_rescisoes"]]) {
      const corpo = acoes.slice(acoes.indexOf(`export async function ${nome}(`)).slice(0, 1200);
      expect(corpo, nome).toContain(`salarioRestritoNoModulo(a.ctx, "${tela}", companyId)`);
    }
  });

  it("os Indicadores e o relatório montado, na tela e nas planilhas (BUG-1273)", () => {
    const tela = ler("src", "app", "(app)", "dp2", "indicadores", "page.tsx");
    expect(tela).toMatch(/const restrito = await salarioRestrito\(tela\.ctx, "dp2_painel", tela\.setores, empresaId\)/);
    expect(tela).toMatch(/restrito \? pedidoSemValores\(lerPedido\(params\)\)/);
    expect(tela).toMatch(/restrito \? \[\] : indicadoresDaEmpresa/);
    expect(ler("src", "lib", "dp2", "indicadoresServidor.ts")).toMatch(/salarioRestritoNoModulo\(ctx, "dp2_painel", empresa\.id\)/);
    expect(ler("src", "app", "api", "dp2", "relatorio-montado", "route.ts")).toMatch(/acesso\.restrito \? pedidoSemValores/);
    expect(ler("src", "app", "api", "dp2", "indicadores", "route.ts")).toMatch(/if \(acesso\.restrito\) return NextResponse\.json\(\{ error: TEXTO_DO_SALARIO_RESTRITO\[acesso\.restrito\] \}, \{ status: 403 \}\)/);
    // O "Exportar ▾" das abas (09/12/2026, MEL-1280): custos recusados, relatório sem os valores.
    const exportar = ler("src", "app", "(app)", "dp2", "indicadores", "exportar", "route.ts");
    expect(exportar).toMatch(/if \(acesso\.restrito\) return NextResponse\.json\(\{ error: TEXTO_DO_SALARIO_RESTRITO\[acesso\.restrito\] \}, \{ status: 403 \}\)/);
    expect(exportar).toMatch(/acesso\.restrito \? pedidoSemValores\(lerPedido\(parametros\)\)/);
  });
});
