import { describe, expect, it } from "vitest";
import type { UserRole } from "@/generated/prisma/enums";
import {
  TELAS_OCULTAS_POR_PADRAO,
  TODAS_AS_TELAS_DO_GERAL,
  alternarTelaOculta,
  definirLugarDaTela,
  desceAoSetorPorPadrao,
  gravarPreferenciasDoMenuGeral,
  lerPreferenciasDoMenuGeral,
  lugarDaTela,
  telasNoSetor,
  gravarTelasOcultas,
  lerTelasOcultas,
  podeConfigurarMenuGeral,
  semTelasDoGeralOcultas,
  setoresQueDecidemOGeral,
  telaDoGeralDoModulo,
  telasDoGeralVisiveis,
  type TelaDoGeral,
} from "./menuGeral";
import { tutorialDaEquipe, type OpcoesDaEquipe } from "./tutorial/tutoriais";
import { getModuleDef } from "./module-catalog";

// O que se testa: o menu Geral por setor (14/10/2026). Setor sem configuração
// vê tudo; quem está em mais de um setor vê a união; com setor escolhido, vale
// o dele; administrador em "Todos os setores" vê tudo; o conteúdo da coluna
// nunca derruba o menu; só Administrador e Super Admin configuram.

const TUDO = [...TODAS_AS_TELAS_DO_GERAL];
const sem = (...fora: TelaDoGeral[]) => TUDO.filter((t) => !fora.includes(t));
// O padrão: tudo menos o que nasce escondido (a Agenda, desde 25/11/2026, melhoria-843).
const PADRAO = TUDO.filter((t) => !TELAS_OCULTAS_POR_PADRAO.includes(t));
const padraoSem = (...fora: TelaDoGeral[]) => PADRAO.filter((t) => !fora.includes(t));

describe("lerTelasOcultas", () => {
  it("sem configuração, nada escondido", () => {
    expect(lerTelasOcultas(null)).toEqual([]);
    expect(lerTelasOcultas(undefined)).toEqual([]);
    expect(lerTelasOcultas("")).toEqual([]);
  });

  it("JSON quebrado ou que não é lista: nada escondido, sem lançar", () => {
    expect(lerTelasOcultas("{not json")).toEqual([]);
    expect(lerTelasOcultas('{"solicitacoes":true}')).toEqual([]);
    expect(lerTelasOcultas('"solicitacoes"')).toEqual([]);
  });

  it("chave desconhecida, repetida ou que não é texto cai fora; a ordem é a do menu", () => {
    expect(lerTelasOcultas('["agenda","inicio","meu-dia",42,null,"solicitacoes","agenda","conversas"]')).toEqual([
      "solicitacoes",
      "agenda",
    ]);
  });

  it("Início e Meu dia não são telas escondíveis", () => {
    expect(lerTelasOcultas('["inicio","home","tarefas","meu-dia"]')).toEqual([]);
  });
});

describe("gravarTelasOcultas e alternarTelaOculta", () => {
  it("grava só o que existe, sem repetição, na ordem do menu", () => {
    expect(gravarTelasOcultas(["transferencias", "lixo", "solicitacoes", "transferencias"])).toBe('["transferencias","solicitacoes"]');
    expect(gravarTelasOcultas([])).toBe("[]");
  });

  it("esconder acrescenta; mostrar tira; repetir não duplica", () => {
    expect(alternarTelaOculta([], "solicitacoes", false)).toEqual(["solicitacoes"]);
    expect(alternarTelaOculta(["solicitacoes"], "transferencias", false)).toEqual(["transferencias", "solicitacoes"]);
    expect(alternarTelaOculta(["solicitacoes"], "solicitacoes", false)).toEqual(["solicitacoes"]);
    expect(alternarTelaOculta(["transferencias", "solicitacoes"], "solicitacoes", true)).toEqual(["transferencias"]);
    expect(alternarTelaOculta([], "agenda", true)).toEqual([]);
  });
});

describe("setoresQueDecidemOGeral", () => {
  it("com setor escolhido, vale o dele — para qualquer papel", () => {
    expect(setoresQueDecidemOGeral("recrutamento", ["recrutamento", "dp"], false)).toEqual(["recrutamento"]);
    expect(setoresQueDecidemOGeral("recrutamento", [], true)).toEqual(["recrutamento"]);
  });

  it("em Todos os setores, os setores da pessoa", () => {
    expect(setoresQueDecidemOGeral(null, ["recrutamento", "dp"], false)).toEqual(["recrutamento", "dp"]);
  });

  it("administrador em Todos os setores: ninguém recorta", () => {
    expect(setoresQueDecidemOGeral(null, ["bpo"], true)).toBeNull();
    expect(setoresQueDecidemOGeral(null, [], true)).toBeNull();
  });
});

describe("telasDoGeralVisiveis", () => {
  const recrutamentoSemSolicitacoes = { recrutamento: ["solicitacoes", "transferencias"] as TelaDoGeral[] };

  it("sem recorte ou setor: nenhuma tela fica escondida por padrão", () => {
    expect(telasDoGeralVisiveis(null, recrutamentoSemSolicitacoes)).toEqual(PADRAO);
    expect(telasDoGeralVisiveis([], recrutamentoSemSolicitacoes)).toEqual(PADRAO);
  });

  it("setor sem configuração: aplica o padrão", () => {
    expect(telasDoGeralVisiveis(["dp"], {})).toEqual(PADRAO);
    expect(telasDoGeralVisiveis(["dp"], recrutamentoSemSolicitacoes)).toEqual(PADRAO);
  });

  it("um setor: o que ele escondeu sai", () => {
    expect(telasDoGeralVisiveis(["recrutamento"], recrutamentoSemSolicitacoes)).toEqual(padraoSem("solicitacoes", "transferencias"));
  });

  it("mais de um setor: a união — some só o que todos esconderam", () => {
    const config = {
      recrutamento: ["solicitacoes", "transferencias"] as TelaDoGeral[],
      comercial: ["transferencias", "agenda"] as TelaDoGeral[],
    };
    expect(telasDoGeralVisiveis(["recrutamento", "comercial"], config)).toEqual(padraoSem("transferencias"));
    // Com um setor sem configuração na conta, volta o padrão.
    expect(telasDoGeralVisiveis(["recrutamento", "dp"], config)).toEqual(PADRAO);
  });

  it("a Agenda nasce escondida, e o setor pode trazê-la de volta (melhoria-843)", () => {
    expect(telasDoGeralVisiveis(["dp"], {})).not.toContain("agenda");
    expect(telasDoGeralVisiveis(["dp"], {}, { dp: ["agenda"] })).toContain("agenda");
    expect(telasDoGeralVisiveis(null, {})).not.toContain("agenda");
  });

  it("um setor pode esconder todas — Início e Meu dia não entram nesta conta", () => {
    expect(telasDoGeralVisiveis(["recrutamento"], { recrutamento: TUDO })).toEqual([]);
  });

  it("o caso do Recrutamento, de ponta a ponta", () => {
    const config = { recrutamento: ["solicitacoes", "transferencias"] as TelaDoGeral[] };
    // A recrutadora (um setor só fica sempre nele).
    expect(telasDoGeralVisiveis(setoresQueDecidemOGeral("recrutamento", ["recrutamento"], false), config)).not.toContain(
      "solicitacoes",
    );
    // Quem é do Recrutamento e do DP: em Todos os setores, a soma — vê; dentro do Recrutamento, não vê.
    expect(telasDoGeralVisiveis(setoresQueDecidemOGeral(null, ["recrutamento", "dp"], false), config)).toContain("solicitacoes");
    expect(telasDoGeralVisiveis(setoresQueDecidemOGeral("recrutamento", ["recrutamento", "dp"], false), config)).not.toContain(
      "transferencias",
    );
    // O administrador em Todos vê tudo; dentro do Recrutamento, confere o que o setor vê.
    expect(telasDoGeralVisiveis(setoresQueDecidemOGeral(null, [], true), config)).toEqual(PADRAO);
    expect(telasDoGeralVisiveis(setoresQueDecidemOGeral("recrutamento", [], true), config)).toEqual(padraoSem("solicitacoes", "transferencias"));
  });
});

describe("semTelasDoGeralOcultas", () => {
  const telas = [{ code: "portal_solicitacoes" }, { code: "arquivos" }, { code: "recrutamento_vagas" }, { code: "bpo_comunicacao" }];

  it("tira só as telas de módulo que são do Geral e estão escondidas", () => {
    expect(semTelasDoGeralOcultas(telas, sem("solicitacoes")).map((t) => t.code)).toEqual(["arquivos", "recrutamento_vagas", "bpo_comunicacao"]);
    expect(semTelasDoGeralOcultas(telas, []).map((t) => t.code)).toEqual(["recrutamento_vagas", "bpo_comunicacao"]);
    expect(semTelasDoGeralOcultas(telas, TUDO)).toEqual(telas);
  });

  it("o de-para de módulo para tela do Geral", () => {
    expect(telaDoGeralDoModulo("helpdesk")).toBe("chamados");
    expect(telaDoGeralDoModulo("portal_solicitacoes")).toBe("solicitacoes");
    expect(telaDoGeralDoModulo("arquivos")).toBe("arquivos");
    expect(telaDoGeralDoModulo("recrutamento_vagas")).toBeNull();
  });

  it("Chamados nasce com o módulo desativado, mas seu atalho não é ocultado ao ativar", () => {
    expect(getModuleDef("helpdesk")?.defaultEnabled).toBe(false);
    for (const setores of [null, [], ["tech"], ["fiscal"], ["tech", "fiscal"]]) {
      const visiveis = telasDoGeralVisiveis(setores, {});
      expect(semTelasDoGeralOcultas([{ code: "helpdesk" }], visiveis)).toEqual([{ code: "helpdesk" }]);
    }
    // Uma personalização explícita do administrador continua sendo respeitada.
    expect(semTelasDoGeralOcultas([{ code: "helpdesk" }], telasDoGeralVisiveis(["tech"], { tech: ["chamados"] }))).toEqual([]);
  });
});

describe("podeConfigurarMenuGeral", () => {
  const papeis: [UserRole, boolean][] = [
    ["SUPER_ADMIN", true],
    ["ADMIN", true],
    ["SECTOR_ADMIN", false],
    ["SECTOR_USER", false],
    ["READONLY", false],
  ];
  for (const [role, pode] of papeis) {
    it(`${role}: ${pode ? "configura" : "não configura"}`, () => {
      expect(podeConfigurarMenuGeral({ role, subscriptionReadOnly: false })).toBe(pode);
    });
  }

  it("assinatura em somente leitura bloqueia até o Super Admin", () => {
    expect(podeConfigurarMenuGeral({ role: "SUPER_ADMIN", subscriptionReadOnly: true })).toBe(false);
  });
});

describe("tutorial da equipe × telas escondidas", () => {
  // Montado a partir de um tutorial de verdade, para o teste não depender do
  // nome de cada opção — só do que esta mudança acrescentou.
  const base = { role: "SECTOR_ADMIN", escritorio: "41", setoresNoMenu: 1, avisosNoCelular: false } as OpcoesDaEquipe;
  const itensDoGestor = (o: Partial<OpcoesDaEquipe>) =>
    tutorialDaEquipe({ ...base, ...o }).passos.find((p) => p.chave === "gestor")?.itens ?? [];
  const falaDeTransferencias = (itens: string[]) => itens.some((i) => i.includes("Transferências"));

  it("sem a lista, ou com Transferências no menu, o gestor aprende onde transferir", () => {
    expect(falaDeTransferencias(itensDoGestor({}))).toBe(true);
    expect(falaDeTransferencias(itensDoGestor({ telasDoGeral: TUDO }))).toBe(true);
  });

  it("com Transferências escondida, o passo não manda para ela — e o resto do passo fica", () => {
    const itens = itensDoGestor({ telasDoGeral: sem("transferencias") });
    expect(falaDeTransferencias(itens)).toBe(false);
    expect(itens.length).toBeGreaterThan(0);
  });
});

// ─── Onde a tela aparece: Geral, o setor ou Fora (04/12/2026, MEL-1062) ──────

describe("lugarDaTela", () => {
  const vazio = lerPreferenciasDoMenuGeral(null);

  it("sem escolha: tudo no Geral, a Agenda fora e os Chamados no setor que os atende", () => {
    expect(lugarDaTela("atendimento", vazio)).toBe("geral");
    expect(lugarDaTela("agenda", vazio)).toBe("fora");
    expect(lugarDaTela("chamados", vazio, true)).toBe("setor");
    expect(lugarDaTela("chamados", vazio, false)).toBe("geral");
  });

  it("o Atendimento e a Agenda descem para a Controladoria", () => {
    let p = definirLugarDaTela(vazio, "atendimento", "setor");
    p = definirLugarDaTela(p, "agenda", "setor");
    expect(lugarDaTela("atendimento", p)).toBe("setor");
    expect(lugarDaTela("agenda", p)).toBe("setor");
    expect(telasNoSetor(p)).toEqual(["atendimento", "agenda"]);
    // Gravado e lido de volta, dá o mesmo.
    const lido = lerPreferenciasDoMenuGeral(gravarPreferenciasDoMenuGeral(p.ocultas, p.visiveis, p));
    expect(telasNoSetor(lido)).toEqual(["atendimento", "agenda"]);
  });

  it("na Tech, os Chamados podem voltar ao Geral ou sair do menu", () => {
    const geral = definirLugarDaTela(vazio, "chamados", "geral", true);
    expect(geral.noGeral).toEqual(["chamados"]);
    expect(lugarDaTela("chamados", geral, true)).toBe("geral");
    const fora = definirLugarDaTela(geral, "chamados", "fora", true);
    expect(lugarDaTela("chamados", fora, true)).toBe("fora");
    expect(fora.noGeral).toEqual([]);
    // De volta ao setor, o padrão: nada a gravar.
    const setor = definirLugarDaTela(fora, "chamados", "setor", true);
    expect(setor).toMatchObject({ ocultas: [], noSetor: [], noGeral: [] });
  });

  it("Cadastros, Transferências e Quadro de tarefas não descem", () => {
    for (const tela of ["cadastros", "transferencias", "espacos"] as const) {
      const p = definirLugarDaTela(vazio, tela, "setor");
      expect(lugarDaTela(tela, p)).toBe("geral");
      expect(p.noSetor).toEqual([]);
    }
  });

  it("guardado antigo (só as escondidas, em lista) continua valendo", () => {
    const p = lerPreferenciasDoMenuGeral(JSON.stringify(["solicitacoes"]));
    expect(lugarDaTela("solicitacoes", p)).toBe("fora");
    expect(p.noSetor).toEqual([]);
  });

  it("sem lugar escolhido, a gravação é a mesma de antes", () => {
    expect(gravarPreferenciasDoMenuGeral(["solicitacoes"], [])).toBe('["solicitacoes"]');
    expect(gravarPreferenciasDoMenuGeral([], ["agenda"], { noSetor: [], noGeral: [] })).toBe('{"ocultas":[],"visiveis":["agenda"]}');
  });
});

describe("desceAoSetorPorPadrao", () => {
  const donos = { chamados: ["tech"], atendimento: ["controladoria"] };
  it("os Chamados na Tech e o Atendimento na Controladoria; o resto não", () => {
    expect(desceAoSetorPorPadrao("chamados", "tech", donos)).toBe(true);
    expect(desceAoSetorPorPadrao("atendimento", "controladoria", donos)).toBe(true);
    expect(desceAoSetorPorPadrao("atendimento", "tech", donos)).toBe(false);
    expect(desceAoSetorPorPadrao("agenda", "controladoria", donos)).toBe(false);
  });
});
