import { describe, it, expect } from "vitest";
import {
  HANDOFF_TEMPLATES,
  TAREFAS_POR_SETOR,
  TAREFA_MAXIMA,
  DICA_DA_DESCRICAO,
  assuntoParaGravar,
  detalhesDoModelo,
  detalhesParaGravar,
  getHandoffTemplate,
  lerDetalhes,
  modelosPorUso,
  setoresDoModelo,
  tarefasParaGravar,
} from "./handoffTemplates";

const modelo = getHandoffTemplate;
const matchSectorsForTemplate = (key: string, opcoes: { value: string; label: string }[]) => setoresDoModelo(modelo(key), opcoes).map((s) => s.setor);

describe("HANDOFF_TEMPLATES", () => {
  it("tem 17 modelos, todos com key e label únicos", () => {
    expect(HANDOFF_TEMPLATES).toHaveLength(17);
    expect(new Set(HANDOFF_TEMPLATES.map((t) => t.key)).size).toBe(17);
    expect(new Set(HANDOFF_TEMPLATES.map((t) => t.label)).size).toBe(17);
  });

  // O pedido de 16/11/2026 (melhoria-705): "as informações em […] não devem
  // aparecer para os usuários". O que ficava entre colchetes virou campo.
  it("nenhum texto de modelo tem colchete", () => {
    for (const t of HANDOFF_TEMPLATES) {
      const textos = [t.label, ...t.campos.flatMap((c) => [c.rotulo, ...(c.opcoes ?? [])]), ...t.setores.flatMap((s) => s.tarefas)];
      expect(textos.filter((x) => /[[\]]/.test(x))).toEqual([]);
    }
  });

  it("só o genérico deixa os setores para quem pede; os outros marcam setores com tarefas", () => {
    const semSetor = HANDOFF_TEMPLATES.filter((t) => t.setores.length === 0).map((t) => t.key);
    expect(semSetor).toEqual(["SOLICITACAO_MULTISSETORIAL"]);
    for (const t of HANDOFF_TEMPLATES) for (const s of t.setores) expect(s.tarefas.length).toBeGreaterThan(0);
  });

  it("chaves de campo únicas por modelo, opções só no seletor, e toda tarefa cabe na coluna", () => {
    for (const t of HANDOFF_TEMPLATES) {
      expect(new Set(t.campos.map((c) => c.chave)).size).toBe(t.campos.length);
      for (const c of t.campos) expect(Boolean(c.opcoes?.length)).toBe(c.tipo === "opcoes");
      for (const s of t.setores) for (const tarefa of s.tarefas) expect(tarefa.length).toBeLessThanOrEqual(TAREFA_MAXIMA);
    }
  });

  it("getHandoffTemplate encontra pelo key exato", () => {
    expect(getHandoffTemplate("ALTERACAO_CONTRATUAL")?.label).toBe("Alteração contratual");
    expect(getHandoffTemplate("nao-existe")).toBeUndefined();
  });
});

describe("setoresDoModelo", () => {
  const doEscritorio = [
    { value: "fiscal", label: "Fiscal" },
    { value: "contabil", label: "Contábil" },
    { value: "dp", label: "Departamento Pessoal" },
    { value: "societario", label: "Societário" },
    { value: "recrutamento", label: "Recrutamento" },
  ];

  it("marca os setores do modelo na ordem dele, com as tarefas de cada um", () => {
    const setores = setoresDoModelo(modelo("REGULARIZACAO_BAIXA"), doEscritorio);
    expect(setores.map((s) => s.setor)).toEqual(["fiscal", "contabil", "societario"]);
    expect(setores[0].tarefas[0]).toBe("Identificar as declarações omitidas e os períodos pendentes");
  });

  it("acha o setor pelo nome, sem acento e sem maiúscula, quando o código é outro", () => {
    const outros = [
      { value: "SOC", label: "Societário" },
      { value: "PESSOAL", label: "Depto. Pessoal" },
    ];
    expect(matchSectorsForTemplate("BAIXA_CNPJ", outros)).toEqual(["SOC", "PESSOAL"]);
  });

  it("setor que o escritório não tem fica de fora (o Financeiro do distrato)", () => {
    expect(matchSectorsForTemplate("DISTRATO_VARIAS_EMPRESAS", doEscritorio)).toEqual(["societario", "fiscal", "contabil", "dp"]);
  });

  it("o genérico e a chave desconhecida não marcam nada", () => {
    expect(matchSectorsForTemplate("SOLICITACAO_MULTISSETORIAL", doEscritorio)).toEqual([]);
    expect(setoresDoModelo(modelo("INEXISTENTE"), doEscritorio)).toEqual([]);
  });
});

describe("tarefasParaGravar", () => {
  it("limpa espaços, tira vazias e repetidas (sem diferença de maiúscula)", () => {
    expect(tarefasParaGravar(["  Conferir   a folha ", "", null, "conferir a folha", "Fechar o mês"])).toEqual(["Conferir a folha", "Fechar o mês"]);
  });

  it("corta no tamanho da coluna e no teto por setor", () => {
    expect(tarefasParaGravar(["a".repeat(400)])[0]).toHaveLength(TAREFA_MAXIMA);
    expect(tarefasParaGravar(Array.from({ length: 50 }, (_, i) => `Tarefa ${i}`))).toHaveLength(TAREFAS_POR_SETOR);
  });
});

// As perguntas por modelo depois do estudo de 02/12/2026 (melhoria-959).
describe("Detalhes do pedido por modelo", () => {
  const rotulos = (key: string) => detalhesDoModelo(key ? modelo(key) : null).campos.map((c) => c.rotulo);

  it("nenhum modelo pergunta Quem pediu, nem copia a ficha da empresa ou a Descrição", () => {
    const saem = [
      "Quem pediu",
      "Regime tributário",
      "Contato do cliente",
      "Capital social",
      "Data de abertura",
      "Sobre o cliente",
      "O que ainda falta",
      "Particularidades da abertura",
      "Pendências da conciliação",
      "Responsável comercial",
      "Origem do cliente",
    ];
    for (const t of HANDOFF_TEMPLATES) expect(rotulos(t.key).filter((r) => saem.includes(r))).toEqual([]);
  });

  it("mantém Distrato, Fechamento BPO e Abertura de nova empresa", () => {
    expect(rotulos("DISTRATO_VARIAS_EMPRESAS")).toEqual(["Empresas incluídas (nome e CNPJ)", "Empresas a confirmar com o cliente"]);
    expect(rotulos("FECHAMENTO_MENSAL_BPO")).toEqual(["Competência (mês/ano)", "Acesso bancário"]);
    expect(rotulos("ABERTURA_NOVA_EMPRESA")).toEqual(["Ramo de atividade", "Sócios", "Endereço pretendido", "Nome empresarial pretendido", "Nome fantasia"]);
  });

  it("simplifica os nove indicados", () => {
    expect(rotulos("BAIXA_CNPJ")).toEqual(["Depois da baixa"]);
    expect(rotulos("REGULARIZACAO_BAIXA")).toEqual(["Situação da empresa", "Valor acordado", "Depois da baixa"]);
    expect(rotulos("ALTERACAO_CONTRATUAL")).toEqual(["O que muda"]);
    expect(rotulos("SETUP_MIGRACAO")).toEqual(["Início dos serviços", "Antigo contador (nome e contato)", "Funcionários ativos", "Pró-labores ativos", "Estabelecimentos"]);
    expect(rotulos("CONFIGURACAO_EMPRESA_NOVA")).toEqual(["Início dos serviços", "Procuração na Receita", "Acessos pendentes"]);
    expect(rotulos("INCLUSAO_CNAE")).toEqual(["CNAE a incluir (código e descrição)", "A atividade será"]);
    expect(rotulos("ALTERACAO_CNAES")).toEqual(["Atividades a incluir", "Atividades a excluir", "Atividade principal depois da alteração"]);
    expect(rotulos("ALTERACAO_ENDERECO_ATIVIDADES")).toEqual(["Novo endereço", "Atividades a incluir", "Atividades a excluir", "Empresa de referência"]);
    expect(rotulos("REGULARIZACAO_MUNICIPAL_ESTADUAL")).toEqual(["O que está bloqueado"]);
  });

  it("o Setup completo de abertura manda os dados da ficha para o cadastro e fica com as formas de atuação", () => {
    const setup = detalhesDoModelo(modelo("SETUP_ABERTURA"));
    expect(setup.campos.map((c) => c.rotulo)).toEqual(["Formas de atuação"]);
    expect(setup.notaDoCadastro).toContain("cadastro da empresa");
  });

  it("remove as perguntas de Novo cliente constituído, Encerramento e Multissetorial (e de Outro assunto)", () => {
    for (const key of ["NOVO_CLIENTE_CONSTITUIDO", "ENCERRAMENTO_EMPRESA", "SOLICITACAO_MULTISSETORIAL", null, "INEXISTENTE"]) {
      expect(detalhesDoModelo(key ? modelo(key) : null).campos).toEqual([]);
    }
  });

  it("a data-limite em texto virou o prazo nos quatro modelos que a pediam, e só neles", () => {
    const comPrazo = HANDOFF_TEMPLATES.filter((t) => detalhesDoModelo(t).prazo).map((t) => [t.key, t.prazo?.rotulo]);
    expect(comPrazo).toEqual([
      ["ENCERRAMENTO_EMPRESA", "Previsão de conclusão"],
      ["DISTRATO_VARIAS_EMPRESAS", "Último dia da prestação dos serviços"],
      ["REGULARIZACAO_MUNICIPAL_ESTADUAL", "Prazo para atualizar"],
      ["SOLICITACAO_MULTISSETORIAL", "Prazo"],
    ]);
    for (const t of HANDOFF_TEMPLATES) expect(t.campos.some((c) => /prazo|previs|[uú]ltimo dia/i.test(c.rotulo))).toBe(false);
  });

  it("o que repetia a Descrição virou a dica dela; sem dica própria, vale a de sempre", () => {
    expect(detalhesDoModelo(modelo("FECHAMENTO_MENSAL_BPO")).dicaDaDescricao).toContain("Pendências da conciliação");
    expect(detalhesDoModelo(modelo("BAIXA_CNPJ")).dicaDaDescricao).toBe(DICA_DA_DESCRICAO);
    expect(detalhesDoModelo(null).dicaDaDescricao).toBe(DICA_DA_DESCRICAO);
  });
});

describe("detalhesParaGravar", () => {
  it("grava as respostas na ordem do modelo, com o rótulo; o que fica em branco sai", () => {
    expect(detalhesParaGravar(modelo("REGULARIZACAO_BAIXA"), { depois: "Abrir MEI", situacao: "Inapta", valor: "  R$ 1.800  " })).toEqual([
      { rotulo: "Situação da empresa", valor: "Inapta" },
      { rotulo: "Valor acordado", valor: "R$ 1.800" },
      { rotulo: "Depois da baixa", valor: "Abrir MEI" },
    ]);
  });

  it("pergunta que saiu do modelo não é gravada, mesmo que chegue no envio", () => {
    expect(detalhesParaGravar(modelo("BAIXA_CNPJ"), { quemPediu: "Ana", novaEmpresa: "Nada" })).toEqual([{ rotulo: "Depois da baixa", valor: "Nada" }]);
    expect(detalhesParaGravar(modelo("SETUP_MIGRACAO"), { regime: "Simples Nacional" })).toEqual([]);
  });

  it("opção que não é do seletor é ignorada; a data vira DD/MM/AAAA", () => {
    expect(detalhesParaGravar(modelo("INCLUSAO_CNAE"), { tipo: "Terciária" })).toEqual([]);
    expect(detalhesParaGravar(modelo("SETUP_MIGRACAO"), { inicio: "2026-11-17", estabelecimentos: "  Matriz  " })).toEqual([
      { rotulo: "Início dos serviços", valor: "17/11/2026" },
      { rotulo: "Estabelecimentos", valor: "Matriz" },
    ]);
    expect(detalhesParaGravar(modelo("CONFIGURACAO_EMPRESA_NOVA"), { inicio: "17/11" })).toEqual([]);
  });

  it("sem modelo não há dados", () => {
    expect(detalhesParaGravar(null, { quemPediu: "Ana" })).toEqual([]);
    expect(detalhesParaGravar(modelo("INEXISTENTE"), { quemPediu: "Ana" })).toEqual([]);
  });
});

describe("lerDetalhes", () => {
  it("lê de volta só o que tem a forma certa", () => {
    expect(lerDetalhes([{ rotulo: "A", valor: "1" }, { rotulo: "B" }, "x", null])).toEqual([{ rotulo: "A", valor: "1" }]);
    expect(lerDetalhes(null)).toEqual([]);
  });

  it("a transferência de antes continua mostrando as perguntas que saíram do modelo", () => {
    const antiga = [
      { rotulo: "Quem pediu", valor: "Ana" },
      { rotulo: "Regime tributário", valor: "Simples Nacional" },
      { rotulo: "Previsão de conclusão", valor: "17/12/2026" },
    ];
    expect(lerDetalhes(antiga)).toEqual(antiga);
  });
});

// A ordem dos blocos de assunto e o assunto gravado (10/11/2026).
describe("modelosPorUso", () => {
  it("sem uso nenhum, abre com os seis do desenho escolhido e depois a ordem da lista", () => {
    const ordem = modelosPorUso(HANDOFF_TEMPLATES, {}).map((t) => t.key);
    expect(ordem.slice(0, 6)).toEqual([
      "BAIXA_CNPJ",
      "ALTERACAO_CONTRATUAL",
      "ABERTURA_NOVA_EMPRESA",
      "INCLUSAO_CNAE",
      "SETUP_MIGRACAO",
      "REGULARIZACAO_MUNICIPAL_ESTADUAL",
    ]);
    expect(ordem).toHaveLength(17);
    expect(new Set(ordem).size).toBe(17);
  });

  it("o mais usado no escritório vem primeiro; empate segue a ordem padrão", () => {
    const ordem = modelosPorUso(HANDOFF_TEMPLATES, { FECHAMENTO_MENSAL_BPO: 9, INCLUSAO_CNAE: 2, BAIXA_CNPJ: 2 }).map((t) => t.key);
    expect(ordem.slice(0, 3)).toEqual(["FECHAMENTO_MENSAL_BPO", "BAIXA_CNPJ", "INCLUSAO_CNAE"]);
  });
});

describe("assuntoParaGravar", () => {
  it("com um modelo, grava o rótulo dele e a chave — o texto livre não entra", () => {
    expect(assuntoParaGravar("qualquer coisa", modelo("BAIXA_CNPJ"))).toEqual({ subject: "Baixa de CNPJ", templateKey: "BAIXA_CNPJ" });
  });

  it("sem modelo, grava o texto de Outro assunto, limpo, sem chave", () => {
    expect(assuntoParaGravar("  Troca do   contador ", null)).toEqual({ subject: "Troca do contador", templateKey: null });
  });

  it("chave que não é modelo vale como sem modelo", () => {
    expect(assuntoParaGravar("Outro", modelo("NAO_EXISTE"))).toEqual({ subject: "Outro", templateKey: null });
  });

  it("sem modelo e sem texto não há assunto (é obrigatório)", () => {
    expect(assuntoParaGravar("   ", null)).toBeNull();
    expect(assuntoParaGravar(null, undefined)).toBeNull();
  });

  it("corta no tamanho da coluna", () => {
    expect(assuntoParaGravar("a".repeat(300), null, 160)?.subject).toHaveLength(160);
  });
});

// 17/12/2026 (MEL-1438): onde entra um cliente ou um CNPJ novo.
describe("o contrato de prestação de serviço", () => {
  it("é exigido na abertura, na migração, na filial e na empresa nova, e só nelas", () => {
    expect(HANDOFF_TEMPLATES.filter((t) => t.exigeContrato).map((t) => t.key)).toEqual([
      "SETUP_MIGRACAO",
      "ABERTURA_NOVA_EMPRESA",
      "SETUP_ABERTURA",
      "CONFIGURACAO_EMPRESA_NOVA",
      "NOVO_CLIENTE_CONSTITUIDO",
      "ABERTURA_FILIAL",
    ]);
  });
});
