import { describe, expect, it } from "vitest";
import {
  DEFAULT_TASK_WIDGETS,
  LEGACY_TASK_WIDGETS,
  TASK_WIDGETS,
  TODAS_AS_CHAVES,
  blocosNasColunas,
  fixosGravados,
  lerBlocosGravados,
  ordemGravada,
  padraoDoSetor,
  parseTaskWidgets,
  serializeTaskWidgets,
  visibleTaskWidgets,
  type TaskWidgetKey,
} from "./taskWidgets";

/** As chaves que vieram em 10/11/2026 — antes não desligavam. */
const NOVAS = DEFAULT_TASK_WIDGETS.filter((k) => !LEGACY_TASK_WIDGETS.includes(k));

describe("catálogo do Meu dia", () => {
  it("tudo o que a tela monta desliga: as cinco origens e os três blocos ao lado (10/11/2026)", () => {
    expect(TASK_WIDGETS.filter((w) => w.grupo === "origem").map((w) => w.key).sort()).toEqual(
      ["cards-kanban", "pendencias", "processos", "solicitacoes", "transferencias"].sort(),
    );
    // Os três de 10/11 e os da galeria de 07/12/2026 (MEL-1185), estes fora do padrão.
    expect(TASK_WIDGETS.filter((w) => w.grupo === "bloco" && w.slot === "side").map((w) => w.key).sort()).toEqual(
      ["prazos-semana", "reunioes", "societario", "equipe-hoje", "chamados-abertos", "aniversarios-ausencias"].sort(),
    );
    for (const w of TASK_WIDGETS) expect(w.label.length && w.description.length).toBeGreaterThan(0);
  });

  // 02/12/2026 (FUN-948): as três listas de sempre e os blocos de ação do BPO e do Fiscal.
  it("as listas de sempre e os blocos de ação entram no catálogo, cada um com ícone", () => {
    const principais = TASK_WIDGETS.filter((w) => w.grupo === "bloco" && w.slot === "main").map((w) => w.key);
    expect(principais).toEqual([
      "agora",
      "bpo-contas-hoje",
      "bpo-conciliacao",
      "bpo-aprovacoes",
      "fiscal-obrigacoes",
      "fiscal-guias",
      "dp-admissoes",
      "dp-ferias",
      "dp-exames",
      "dp-desligamentos",
      "dp2-folha",
      "contabil-revisao",
      "contabil-transferencias",
      "societario-licencas",
      "societario-certidoes",
      "recrutamento-candidaturas",
      "recrutamento-vagas",
      "andamento",
      "fila",
      // A galeria (07/12/2026, MEL-1185).
      "feitos-semana",
      "solicitacoes-atrasadas",
      "carga-por-pessoa",
    ]);
    for (const w of TASK_WIDGETS.filter((x) => x.grupo === "bloco")) expect(w.icone).toBeTruthy();
    for (const k of ["bpo-contas-hoje", "bpo-conciliacao", "bpo-aprovacoes"]) expect(TASK_WIDGETS.find((w) => w.key === k)?.setores).toEqual(["bpo"]);
    expect(TASK_WIDGETS.find((w) => w.key === "fiscal-guias")?.setores).toEqual(["fiscal"]);
    // As obrigações da semana também no Contábil (18/12/2026, FUN-1465).
    expect(TASK_WIDGETS.find((w) => w.key === "fiscal-obrigacoes")?.setores).toEqual(["fiscal", "contabil"]);
    // 2C-2 (02/12/2026): o prefixo da chave é o setor do bloco — menos o
    // "dp2-folha", que é do DP desde 07/12/2026 (MIG-1173) e guardou a chave,
    // e as "Transferências a distribuir", que desde 07/12/2026 valem para os
    // setores que a pessoa coordena e guardam a chave antiga (gravada nas pessoas).
    for (const w of TASK_WIDGETS.filter((x) => /^(dp|dp2|contabil|societario|recrutamento)-/.test(x.key) && x.key !== "contabil-transferencias")) {
      expect(w.setores, w.key).toEqual([w.key === "dp2-folha" ? "dp" : w.key.split("-")[0]]);
    }
    const distribuir = TASK_WIDGETS.find((w) => w.key === "contabil-transferencias")!;
    expect(distribuir.setores).toBeUndefined();
    expect(distribuir.daCoordenacao).toBe(true);
  });

  it("o bloco fora do padrão só entra para quem liga", () => {
    expect(DEFAULT_TASK_WIDGETS).not.toContain("bpo-aprovacoes");
    expect(TODAS_AS_CHAVES).toContain("bpo-aprovacoes");
  });

  it("o padrão do setor que não usa reuniões vem sem Próximas reuniões", () => {
    expect(padraoDoSetor(true)).toEqual(DEFAULT_TASK_WIDGETS);
    expect(padraoDoSetor(false)).not.toContain("reunioes");
    expect(padraoDoSetor(false)).toHaveLength(DEFAULT_TASK_WIDGETS.length - 1);
  });
});

describe("parseTaskWidgets", () => {
  it("cai no padrão quando não há configuração", () => {
    expect(parseTaskWidgets(null)).toEqual(DEFAULT_TASK_WIDGETS);
    expect(parseTaskWidgets(undefined)).toEqual(DEFAULT_TASK_WIDGETS);
    expect(parseTaskWidgets("")).toEqual(DEFAULT_TASK_WIDGETS);
    expect(parseTaskWidgets(null, padraoDoSetor(false))).toEqual(padraoDoSetor(false));
  });

  it("cai no padrão em JSON quebrado ou de outro formato", () => {
    expect(parseTaskWidgets("{{")).toEqual(DEFAULT_TASK_WIDGETS);
    expect(parseTaskWidgets('{"a":1}')).toEqual(DEFAULT_TASK_WIDGETS);
  });

  // Lista vazia é escolha legítima ("este setor não usa nenhum destes blocos")
  // e NÃO pode virar o padrão — senão não haveria como esvaziar a tela.
  it("respeita a lista vazia gravada de propósito", () => {
    expect(parseTaskWidgets(serializeTaskWidgets([]))).toEqual([]);
  });

  // A lista gravada antes de 10/11/2026 só falava das três chaves de então:
  // as que vieram depois ficam no padrão, como a pessoa as via (fixas).
  it("a lista antiga decide só as três chaves de antes; as novas seguem o padrão", () => {
    expect(parseTaskWidgets("[]")).toEqual(NOVAS);
    expect(parseTaskWidgets('["reunioes"]')).toEqual(TASK_WIDGETS.filter((w) => w.key === "reunioes" || NOVAS.includes(w.key)).map((w) => w.key));
    expect(parseTaskWidgets("[]", ["processos"])).toEqual(["processos"]);
  });

  it("descarta chave desconhecida e duplicada", () => {
    expect(lerBlocosGravados('["reunioes","fantasma","reunioes"]')?.visiveis).toEqual(["reunioes"]);
    expect(lerBlocosGravados('{"visiveis":["processos","fantasma","processos"],"conhecidas":["processos","fantasma"]}')).toEqual({
      visiveis: ["processos"],
      conhecidas: ["processos"],
      fixos: [],
      ordem: [],
    });
  });

  it("a chave que a configuração não conhece segue o padrão de baixo", () => {
    const gravado = JSON.stringify({ visiveis: ["processos"], conhecidas: ["processos", "reunioes"] });
    // reunioes: conhecida e desligada; as outras: o padrão (aqui, só transferências).
    expect(parseTaskWidgets(gravado, ["transferencias", "reunioes"])).toEqual(["processos", "transferencias"]);
  });
});

describe("serializeTaskWidgets", () => {
  it("remove duplicata e chave inválida, e grava todas as chaves de hoje como conhecidas", () => {
    const sujo = ["reunioes", "reunioes", "fantasma"] as TaskWidgetKey[];
    expect(JSON.parse(serializeTaskWidgets(sujo))).toEqual({ visiveis: ["reunioes"], conhecidas: TODAS_AS_CHAVES });
  });

  it("com as conhecidas do painel, o resto segue o padrão de baixo (02/12/2026)", () => {
    const gravado = serializeTaskWidgets(["agora"], { conhecidas: ["agora", "andamento"] });
    expect(parseTaskWidgets(gravado, ["andamento", "bpo-contas-hoje"])).toEqual(["agora", "bpo-contas-hoje"]);
  });

  it("faz ida e volta", () => {
    expect(parseTaskWidgets(serializeTaskWidgets(DEFAULT_TASK_WIDGETS))).toEqual(DEFAULT_TASK_WIDGETS);
    expect(parseTaskWidgets(serializeTaskWidgets(["processos", "reunioes"]), [])).toEqual(["processos", "reunioes"]);
  });
});

describe("visibleTaskWidgets", () => {
  // 02/12/2026: sem os blocos de setor — a carteira de quem não é do setor é vazia.
  it("usa o padrão sem os blocos de setor para quem não é de setor nenhum (visão global)", () => {
    const global = visibleTaskWidgets([], { fiscal: [] });
    expect(global).toEqual(DEFAULT_TASK_WIDGETS.filter((k) => !TASK_WIDGETS.find((w) => w.key === k)!.setores));
    expect(global).toContain("agora");
    expect(global).not.toContain("bpo-contas-hoje");
  });

  it("usa o padrão para setor ainda não configurado", () => {
    expect(visibleTaskWidgets(["fiscal"], {})).toEqual(DEFAULT_TASK_WIDGETS);
  });

  it("o padrão de cada setor pode depender do setor (usa reuniões ou não)", () => {
    const padrao = (code: string) => padraoDoSetor(code !== "fiscal");
    expect(visibleTaskWidgets(["fiscal"], {}, padrao)).not.toContain("reunioes");
    // Quem também é de um setor que usa reuniões vê o bloco: a soma.
    expect(visibleTaskWidgets(["fiscal", "bpo"], {}, padrao)).toContain("reunioes");
  });

  it("respeita a configuração do setor", () => {
    expect(visibleTaskWidgets(["bpo"], { bpo: ["cards-kanban"] })).toEqual(["cards-kanban"]);
  });

  it("soma os blocos de quem está em mais de um setor", () => {
    const config = { fiscal: ["transferencias"], bpo: ["cards-kanban"] } as Record<string, TaskWidgetKey[]>;
    expect(visibleTaskWidgets(["fiscal", "bpo"], config)).toEqual(["cards-kanban", "transferencias"]);
  });

  // Um setor sem nenhum bloco não pode apagar o que o outro setor precisa ver.
  it("um setor vazio não subtrai os blocos do outro", () => {
    const config = { fiscal: ["transferencias"], bpo: [] } as Record<string, TaskWidgetKey[]>;
    expect(visibleTaskWidgets(["fiscal", "bpo"], config)).toEqual(["transferencias"]);
  });

  it("entrega sempre na ordem do catálogo, não na ordem dos setores", () => {
    const config = { a: ["reunioes"], b: ["transferencias"] } as Record<string, TaskWidgetKey[]>;
    expect(visibleTaskWidgets(["a", "b"], config)).toEqual(["transferencias", "reunioes"]);
  });

  it("devolve vazio quando todos os setores do usuário estão vazios", () => {
    expect(visibleTaskWidgets(["a", "b"], { a: [], b: [] })).toEqual([]);
  });
});

// O cadeado do padrão do setor (02/12/2026, FUN-948): no mesmo JSON, sem migration.
describe("fixos do padrão do setor", () => {
  it("o formato de antes lê sem fixos", () => {
    expect(fixosGravados('["reunioes"]')).toEqual([]);
    expect(fixosGravados(JSON.stringify({ visiveis: ["processos"], conhecidas: ["processos"] }))).toEqual([]);
    expect(fixosGravados(null)).toEqual([]);
  });

  it("grava os fixos e os deixa visíveis; sem fixo, o JSON fica como antes", () => {
    const gravado = serializeTaskWidgets(["processos"], { fixos: ["fiscal-obrigacoes"] });
    expect(JSON.parse(gravado)).toMatchObject({ visiveis: ["processos", "fiscal-obrigacoes"], fixos: ["fiscal-obrigacoes"] });
    expect(JSON.parse(serializeTaskWidgets(["processos"]))).not.toHaveProperty("fixos");
  });

  it("origem das listas não fixa", () => {
    expect(fixosGravados(serializeTaskWidgets([], { fixos: ["processos", "agora"] }))).toEqual(["agora"]);
  });

  it("o fixo vale mesmo que a lista gravada o tenha desligado", () => {
    const raw = JSON.stringify({ visiveis: [], conhecidas: TODAS_AS_CHAVES, fixos: ["agora"] });
    expect(parseTaskWidgets(raw)).toEqual(["agora"]);
  });
});

// O Meu dia arrumado na tela (07/12/2026, Notion 07/12, ponto 5 · A, MEL-1185).
describe("a ordem arrumada no modo de edição", () => {
  it("grava a ordem dos blocos junto, e a leitura devolve só blocos que existem", () => {
    const raw = serializeTaskWidgets(["prazos-semana", "agora", "processos"], { ordem: ["prazos-semana", "fantasma" as TaskWidgetKey, "processos", "agora"] });
    expect(JSON.parse(raw).ordem).toEqual(["prazos-semana", "agora"]);
    expect(ordemGravada(raw)).toEqual(["prazos-semana", "agora"]);
    // Sem ordem, o JSON fica como antes.
    expect(JSON.parse(serializeTaskWidgets(["agora"]))).not.toHaveProperty("ordem");
    expect(ordemGravada(null)).toEqual([]);
    expect(ordemGravada('["reunioes"]')).toEqual([]);
  });

  it("cada coluna na ordem arrumada; o que não foi arrumado vai no fim, na do catálogo", () => {
    const colunas = blocosNasColunas(["agora", "andamento", "fila", "reunioes", "prazos-semana", "processos"], ["fila", "agora", "prazos-semana"]);
    expect(colunas.main).toEqual(["fila", "agora", "andamento"]);
    expect(colunas.side).toEqual(["prazos-semana", "reunioes"]);
  });

  it("sem ordem, a do catálogo; a origem das listas não entra em coluna", () => {
    expect(blocosNasColunas(["fila", "agora", "cards-kanban"], [])).toEqual({ main: ["agora", "fila"], side: [] });
  });

  it("os blocos da galeria nascem fora do padrão: quem já usa o Meu dia não vê nada mudar", () => {
    for (const k of ["feitos-semana", "solicitacoes-atrasadas", "carga-por-pessoa", "equipe-hoje", "chamados-abertos", "aniversarios-ausencias"] as const) {
      expect(TODAS_AS_CHAVES, k).toContain(k);
      expect(DEFAULT_TASK_WIDGETS, k).not.toContain(k);
    }
    expect(TASK_WIDGETS.filter((w) => w.comFontes).map((w) => w.key)).toEqual(["agora", "andamento", "fila", "feitos-semana"]);
  });
});
