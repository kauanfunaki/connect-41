// Os modelos de fábrica da nova transferência. Desde 17/12/2026 (FUN-1439) a
// Controladoria cria, edita e exclui os do escritório em Painel da Controladoria
// › Modelos de transferência (tabela `handoff_templates`), por cima destes:
// quem precisa dos modelos que valem lê `modelosDoEscritorio`
// (src/lib/transferencias/modelosServidor.ts), e não a lista daqui.
//
// Desde 17/11/2026 (melhoria-705, escolha "A · Tarefas marcáveis e a
// coordenação como responsável" do Kauan) cada modelo é dado, e não texto:
// - `setores`: os setores que recebem e, por setor, as tarefas dele, que viram
//   itens marcáveis na parte do setor;
// - `campos`: o que o modelo precisa saber de quem pede (situação, valor,
//   datas…). Era o que ficava entre colchetes no texto, e aparecia cru para
//   quem pedia e para quem recebia.
// Empresa e CNPJ já vêm da transferência.
//
// Desde 02/12/2026 (melhoria-959, decisões 38 e 39 do Kauan) as perguntas
// moram no passo "Detalhes do pedido" e ficaram só as específicas do assunto:
// saiu "Quem pediu" de todos (conflitava com "Pedida pelo setor" e com quem
// abriu), saíram os campos que copiavam a ficha da empresa (regime, contato,
// capital, data de abertura — o `deCadastro` acabou) e os que repetiam a
// Descrição (viraram a dica dela, `dicaDaDescricao`). A data-limite que quatro
// modelos pediam em texto virou o prazo de verdade da transferência
// (`prazo`, coluna `handoffs.prazo`), que avisa quando está perto de vencer.
// As transferências já enviadas guardam o rótulo e o valor de cada resposta
// (`handoffs.details`) e continuam mostrando o que tinham.
//
// Os setores e as tarefas são a proposta de 17/11/2026, para as coordenações
// validarem. As transferências já enviadas guardam as tarefas delas
// (HandoffSectorTask) e não mudam quando o modelo muda.
//
// `exigeContrato` (17/12/2026, MEL-1438): o contrato de prestação de serviço é
// obrigatório nos modelos em que entra um cliente ou um CNPJ novo.

export type ChaveDeFabrica =
  | "BAIXA_CNPJ"
  | "REGULARIZACAO_BAIXA"
  | "ALTERACAO_CONTRATUAL"
  | "SETUP_MIGRACAO"
  | "ABERTURA_NOVA_EMPRESA"
  | "SETUP_ABERTURA"
  | "CONFIGURACAO_EMPRESA_NOVA"
  | "INCLUSAO_CNAE"
  | "ALTERACAO_CNAES"
  | "ALTERACAO_ENDERECO_ATIVIDADES"
  | "NOVO_CLIENTE_CONSTITUIDO"
  | "ENCERRAMENTO_EMPRESA"
  | "DISTRATO_VARIAS_EMPRESAS"
  | "REGULARIZACAO_MUNICIPAL_ESTADUAL"
  | "SOLICITACAO_MULTISSETORIAL"
  | "FECHAMENTO_MENSAL_BPO"
  | "ABERTURA_FILIAL";

/** Uma pergunta do modelo. `longo` é texto de várias linhas; `opcoes`, um seletor. */
export type CampoDoModelo = {
  chave: string;
  rotulo: string;
  tipo: "texto" | "longo" | "opcoes" | "data";
  opcoes?: string[];
};

/**
 * Um setor do modelo e as tarefas dele. No de fábrica, `setor` são as palavras
 * que acham o setor do escritório; no do escritório, o código exato do setor.
 */
export type SetorDoModelo = { setor: string | string[]; tarefas: string[] };

export type HandoffTemplate = {
  key: string;
  label: string;
  campos: CampoDoModelo[];
  setores: SetorDoModelo[];
  /**
   * O modelo tem data-limite (02/12/2026, melhoria-959): o "Detalhes do pedido"
   * mostra o campo de data com este rótulo, e a data vai para o prazo da
   * transferência (`handoffs.prazo`), não para o texto.
   */
  prazo?: { rotulo: string };
  /** O texto de exemplo da Descrição, com o que antes era um campo que a repetia. */
  dicaDaDescricao?: string;
  /** Aviso no "Detalhes do pedido" sobre o que fica no cadastro da empresa, e não na transferência. */
  notaDoCadastro?: string;
  /** Só envia com o contrato de prestação de serviço anexado (17/12/2026, MEL-1438). */
  exigeContrato?: boolean;
};

// As palavras de cada setor, comparadas sem acento com o código e o nome do
// setor do escritório (que são livres por tenant).
const SOCIETARIO = ["societario"];
const FISCAL = ["fiscal"];
const CONTABIL = ["contabil"];
const DP = ["dp", "pessoal"];
const FINANCEIRO = ["financeiro"];

const VALOR: CampoDoModelo = { chave: "valor", rotulo: "Valor acordado", tipo: "texto" };

// As perguntas de cada modelo seguem a recomendação do estudo de 02/12/2026
// (melhoria-959): manter, simplificar, mover para o cadastro ou remover.
export const HANDOFF_TEMPLATES: (HandoffTemplate & { key: ChaveDeFabrica })[] = [
  {
    key: "BAIXA_CNPJ",
    label: "Baixa de CNPJ",
    campos: [{ chave: "novaEmpresa", rotulo: "Depois da baixa", tipo: "opcoes", opcoes: ["Nada", "Abrir outra empresa", "Abrir MEI", "Ainda não sabe"] }],
    setores: [
      { setor: SOCIETARIO, tarefas: ["Iniciar a baixa nos órgãos", "Acompanhar o encerramento até a conclusão", "Guardar os documentos finais na ficha"] },
      { setor: FISCAL, tarefas: ["Levantar as pendências fiscais", "Entregar as declarações em atraso e as de encerramento"] },
      { setor: CONTABIL, tarefas: ["Levantar o balanço de encerramento", "Entregar as obrigações contábeis pendentes"] },
      { setor: DP, tarefas: ["Conferir funcionários e pró-labores ativos", "Fazer as rescisões e encerrar a folha"] },
    ],
  },
  {
    key: "REGULARIZACAO_BAIXA",
    label: "Regularização seguida de baixa de CNPJ",
    campos: [
      { chave: "situacao", rotulo: "Situação da empresa", tipo: "opcoes", opcoes: ["Inapta", "Suspensa", "Com declarações omitidas", "Outra"] },
      VALOR,
      { chave: "depois", rotulo: "Depois da baixa", tipo: "opcoes", opcoes: ["Nada", "Abrir outra empresa", "Abrir MEI"] },
    ],
    setores: [
      {
        setor: FISCAL,
        tarefas: ["Identificar as declarações omitidas e os períodos pendentes", "Transmitir as obrigações em atraso", "Levantar os débitos e emitir as guias", "Acompanhar a regularização cadastral"],
      },
      { setor: CONTABIL, tarefas: ["Conferir as declarações contábeis pendentes", "Pedir os documentos que faltam", "Fechar balanços e demonstrativos pendentes"] },
      { setor: SOCIETARIO, tarefas: ["Iniciar a baixa depois da regularização", "Acompanhar o encerramento nos órgãos", "Abrir a nova empresa ou o MEI, se combinado"] },
    ],
  },
  {
    key: "ALTERACAO_CONTRATUAL",
    label: "Alteração contratual",
    campos: [{ chave: "mudancas", rotulo: "O que muda", tipo: "longo" }],
    setores: [
      {
        setor: SOCIETARIO,
        tarefas: ["Conferir os documentos dos sócios", "Redigir a alteração contratual", "Registrar na Junta e atualizar a Receita", "Guardar o contrato registrado na ficha"],
      },
      { setor: FISCAL, tarefas: ["Atualizar o cadastro fiscal depois do registro"] },
      { setor: CONTABIL, tarefas: ["Atualizar o capital social e o quadro de sócios na contabilidade"] },
    ],
  },
  {
    key: "SETUP_MIGRACAO",
    label: "Setup de migração de cliente",
    exigeContrato: true,
    campos: [
      { chave: "inicio", rotulo: "Início dos serviços", tipo: "data" },
      { chave: "antigoContador", rotulo: "Antigo contador (nome e contato)", tipo: "texto" },
      { chave: "funcionarios", rotulo: "Funcionários ativos", tipo: "texto" },
      { chave: "proLabores", rotulo: "Pró-labores ativos", tipo: "texto" },
      { chave: "estabelecimentos", rotulo: "Estabelecimentos", tipo: "texto" },
    ],
    dicaDaDescricao: "Sobre o cliente: o que os setores precisam saber da migração. Digite @ para chamar um colega.",
    setores: [
      {
        setor: CONTABIL,
        tarefas: ["Confirmar com o antigo contador o que já foi entregue no ano", "Pedir balanços e demonstrações anteriores", "Orientar o cliente sobre o envio dos documentos"],
      },
      { setor: FISCAL, tarefas: ["Levantar débitos e pendências fiscais", "Confirmar as obrigações já transmitidas", "Orientar o cliente sobre o envio das notas"] },
      { setor: SOCIETARIO, tarefas: ["Conferir alterações cadastrais pendentes", "Confirmar as procurações", "Conferir inscrições, licenças e cadastros"] },
      { setor: DP, tarefas: ["Confirmar funcionários e pró-labores ativos", "Conferir admissões, rescisões e afastamentos", "Conferir folhas e obrigações pendentes"] },
    ],
  },
  {
    key: "ABERTURA_NOVA_EMPRESA",
    label: "Abertura de nova empresa",
    exigeContrato: true,
    campos: [
      { chave: "atividade", rotulo: "Ramo de atividade", tipo: "texto" },
      { chave: "socios", rotulo: "Sócios", tipo: "texto" },
      { chave: "endereco", rotulo: "Endereço pretendido", tipo: "texto" },
      { chave: "nome", rotulo: "Nome empresarial pretendido", tipo: "texto" },
      { chave: "fantasia", rotulo: "Nome fantasia", tipo: "texto" },
    ],
    dicaDaDescricao: "O que ainda falta para abrir a empresa. Digite @ para chamar um colega.",
    setores: [
      {
        setor: SOCIETARIO,
        tarefas: ["Consultar a viabilidade do endereço", "Validar as atividades", "Confirmar os dados dos sócios", "Pedir as informações que faltam", "Iniciar a abertura"],
      },
    ],
  },
  {
    key: "SETUP_ABERTURA",
    label: "Setup completo de abertura",
    exigeContrato: true,
    // Os dados da ficha (nome, fantasia, regime, capital, CNAEs, endereço,
    // responsável legal) moram no cadastro da empresa, que já tem todos esses
    // campos; na transferência fica só "Formas de atuação" (melhoria-959).
    campos: [{ chave: "atuacao", rotulo: "Formas de atuação", tipo: "longo" }],
    notaDoCadastro:
      "Nome, nome fantasia, regime, capital social, CNAEs, endereço e responsável legal ficam no cadastro da empresa: confira lá antes de enviar.",
    setores: [
      { setor: SOCIETARIO, tarefas: ["Registrar a empresa na Junta e na Receita", "Tirar as inscrições municipal e estadual", "Tirar o alvará e as licenças"] },
      { setor: FISCAL, tarefas: ["Enquadrar o regime tributário", "Liberar a emissão de notas"] },
      { setor: CONTABIL, tarefas: ["Abrir a contabilidade da empresa", "Lançar o capital social"] },
    ],
  },
  {
    key: "CONFIGURACAO_EMPRESA_NOVA",
    label: "Configuração e parametrização de empresa nova",
    exigeContrato: true,
    campos: [
      { chave: "inicio", rotulo: "Início dos serviços", tipo: "data" },
      { chave: "procuracao", rotulo: "Procuração na Receita", tipo: "opcoes", opcoes: ["Ativa", "Pendente", "Não sei"] },
      { chave: "acessos", rotulo: "Acessos pendentes", tipo: "texto" },
    ],
    setores: [
      { setor: SOCIETARIO, tarefas: ["Confirmar a procuração na Receita", "Conseguir os acessos municipal e estadual"] },
      { setor: FISCAL, tarefas: ["Cadastrar a empresa no sistema fiscal", "Conferir as obrigações do ano", "Orientar o cliente sobre o envio das notas"] },
      { setor: CONTABIL, tarefas: ["Cadastrar a empresa na contabilidade", "Conferir documentos e movimentos anteriores", "Orientar o cliente sobre o envio dos documentos"] },
      { setor: DP, tarefas: ["Confirmar se há funcionários e pró-labore", "Cadastrar a folha, quando houver"] },
    ],
  },
  {
    key: "INCLUSAO_CNAE",
    label: "Inclusão de CNAE",
    campos: [
      { chave: "cnae", rotulo: "CNAE a incluir (código e descrição)", tipo: "texto" },
      { chave: "tipo", rotulo: "A atividade será", tipo: "opcoes", opcoes: ["Principal", "Secundária"] },
    ],
    setores: [
      { setor: SOCIETARIO, tarefas: ["Consultar a viabilidade da atividade", "Ver se precisa de alteração contratual", "Atualizar na Junta, na Receita e nas inscrições"] },
      { setor: FISCAL, tarefas: ["Avaliar o impacto tributário da atividade", "Atualizar o cadastro fiscal"] },
    ],
  },
  {
    key: "ALTERACAO_CNAES",
    label: "Alteração de CNAEs ou atividades",
    campos: [
      { chave: "incluir", rotulo: "Atividades a incluir", tipo: "longo" },
      { chave: "excluir", rotulo: "Atividades a excluir", tipo: "longo" },
      { chave: "principal", rotulo: "Atividade principal depois da alteração", tipo: "texto" },
    ],
    setores: [
      { setor: SOCIETARIO, tarefas: ["Consultar a viabilidade das atividades novas", "Ver se precisa de alteração contratual", "Atualizar na Junta, na Receita e nas inscrições"] },
      { setor: FISCAL, tarefas: ["Avaliar o impacto tributário, municipal e estadual", "Atualizar o cadastro fiscal"] },
    ],
  },
  {
    key: "ALTERACAO_ENDERECO_ATIVIDADES",
    label: "Alteração de endereço e atividades",
    campos: [
      { chave: "endereco", rotulo: "Novo endereço", tipo: "longo" },
      { chave: "incluir", rotulo: "Atividades a incluir", tipo: "longo" },
      { chave: "excluir", rotulo: "Atividades a excluir", tipo: "longo" },
      { chave: "referencia", rotulo: "Empresa de referência", tipo: "texto" },
    ],
    setores: [
      {
        setor: SOCIETARIO,
        tarefas: ["Consultar a viabilidade do endereço", "Validar as atividades permitidas no local", "Fazer a alteração contratual", "Atualizar as inscrições municipal e estadual"],
      },
      { setor: FISCAL, tarefas: ["Avaliar o impacto da mudança de município ou estado", "Atualizar o cadastro fiscal"] },
    ],
  },
  {
    key: "NOVO_CLIENTE_CONSTITUIDO",
    label: "Novo cliente constituído pelo próprio escritório",
    exigeContrato: true,
    // Sem perguntas (melhoria-959): comercial e origem são do cadastro, e o
    // resto cabe na Descrição.
    campos: [],
    dicaDaDescricao: "Particularidades da abertura e a empresa relacionada, se houver. Digite @ para chamar um colega.",
    setores: [
      { setor: FISCAL, tarefas: ["Conferir o setup fiscal", "Cadastrar a empresa no sistema fiscal"] },
      { setor: CONTABIL, tarefas: ["Conferir o setup contábil", "Abrir a contabilidade da empresa"] },
      { setor: DP, tarefas: ["Confirmar se há funcionários e pró-labore"] },
    ],
  },
  {
    key: "ENCERRAMENTO_EMPRESA",
    label: "Encerramento de empresa",
    // Sem perguntas; a previsão de conclusão virou o prazo (melhoria-959).
    campos: [],
    prazo: { rotulo: "Previsão de conclusão" },
    setores: [
      { setor: SOCIETARIO, tarefas: ["Iniciar o encerramento", "Acompanhar a conclusão nos órgãos", "Guardar os documentos finais na ficha"] },
      { setor: FISCAL, tarefas: ["Levantar as pendências fiscais, municipais e estaduais", "Entregar as declarações de encerramento"] },
      { setor: CONTABIL, tarefas: ["Levantar as pendências contábeis", "Fechar o balanço de encerramento"] },
      { setor: DP, tarefas: ["Fazer as rescisões e encerrar a folha"] },
    ],
  },
  {
    key: "DISTRATO_VARIAS_EMPRESAS",
    label: "Distrato de várias empresas",
    // O último dia da prestação é o prazo de todos os setores (melhoria-959).
    prazo: { rotulo: "Último dia da prestação dos serviços" },
    campos: [
      { chave: "empresas", rotulo: "Empresas incluídas (nome e CNPJ)", tipo: "longo" },
      { chave: "aConfirmar", rotulo: "Empresas a confirmar com o cliente", tipo: "longo" },
    ],
    setores: [
      { setor: SOCIETARIO, tarefas: ["Confirmar com o cliente as empresas pendentes", "Registrar o andamento de cada CNPJ"] },
      { setor: FISCAL, tarefas: ["Entregar as obrigações fiscais até o último dia"] },
      { setor: CONTABIL, tarefas: ["Entregar as obrigações contábeis até o último dia", "Separar os documentos para entregar ao cliente"] },
      { setor: DP, tarefas: ["Fechar a folha até o último dia"] },
      { setor: FINANCEIRO, tarefas: ["Encerrar a cobrança depois do último dia"] },
    ],
  },
  {
    key: "REGULARIZACAO_MUNICIPAL_ESTADUAL",
    label: "Regularização municipal e estadual",
    // "O que está bloqueado" e "Situação" viraram um seletor só (as opções já
    // dizem o bloqueio), e o prazo para atualizar virou o prazo (melhoria-959).
    campos: [
      { chave: "situacao", rotulo: "O que está bloqueado", tipo: "opcoes", opcoes: ["Sem alvará", "Inscrição municipal pendente", "Inscrição estadual pendente", "Emissão de notas bloqueada", "Outra"] },
    ],
    prazo: { rotulo: "Prazo para atualizar" },
    setores: [
      { setor: SOCIETARIO, tarefas: ["Consultar a Prefeitura e o protocolo existente", "Regularizar o alvará e a inscrição municipal", "Registrar protocolos e prazos"] },
      { setor: FISCAL, tarefas: ["Consultar a Secretaria da Fazenda e o motivo do bloqueio", "Regularizar a inscrição estadual", "Pedir a volta da emissão de notas"] },
    ],
  },
  {
    // O genérico: quem pede escolhe os setores e escreve as tarefas.
    key: "SOLICITACAO_MULTISSETORIAL",
    label: "Solicitação multissetorial (genérico)",
    campos: [],
    prazo: { rotulo: "Prazo" },
    setores: [],
  },
  {
    key: "FECHAMENTO_MENSAL_BPO",
    label: "Fechamento mensal BPO → Fiscal/Contábil",
    campos: [
      { chave: "competencia", rotulo: "Competência (mês/ano)", tipo: "texto" },
      { chave: "acessoBancario", rotulo: "Acesso bancário", tipo: "opcoes", opcoes: ["OK", "Pendente", "Bloqueado"] },
    ],
    dicaDaDescricao: "Pendências da conciliação, se houver. Digite @ para chamar um colega.",
    setores: [
      { setor: CONTABIL, tarefas: ["Receber os extratos conciliados", "Conferir a planilha de fechamento", "Lançar a competência"] },
      { setor: FISCAL, tarefas: ["Receber os XML e os relatórios de notas", "Conferir as guias pagas", "Apurar a competência"] },
    ],
  },
  {
    // 17/12/2026 (MEL-1438): a filial não tinha modelo, e é CNPJ novo.
    key: "ABERTURA_FILIAL",
    label: "Abertura de filial",
    exigeContrato: true,
    campos: [
      { chave: "endereco", rotulo: "Endereço da filial", tipo: "longo" },
      { chave: "atividades", rotulo: "Atividades da filial", tipo: "longo" },
      { chave: "inicio", rotulo: "Início das atividades", tipo: "data" },
      { chave: "funcionarios", rotulo: "Vai ter funcionários", tipo: "opcoes", opcoes: ["Sim", "Não", "Ainda não sabe"] },
    ],
    setores: [
      { setor: SOCIETARIO, tarefas: ["Consultar a viabilidade do endereço", "Fazer a alteração contratual que abre a filial", "Registrar na Junta e na Receita", "Tirar as inscrições, o alvará e as licenças"] },
      { setor: FISCAL, tarefas: ["Cadastrar a filial no sistema fiscal", "Liberar a emissão de notas"] },
      { setor: CONTABIL, tarefas: ["Cadastrar a filial na contabilidade"] },
      { setor: DP, tarefas: ["Confirmar se a filial terá funcionários", "Cadastrar a folha, quando houver"] },
    ],
  },
];

/** O modelo de fábrica. Para o que vale no escritório, `modelosDoEscritorio`. */
export function getHandoffTemplate(key: string): HandoffTemplate | undefined {
  return HANDOFF_TEMPLATES.find((t) => t.key === key);
}

type Modelo = HandoffTemplate | null | undefined;

// A ordem dos blocos de assunto na nova transferência (10/11/2026, pedido do
// Kauan): os mais usados no escritório primeiro, contados pela coluna
// `handoffs.templateKey`. Empate — e o começo, quando a coluna ainda está vazia
// — segue estes seis, os do desenho escolhido, e depois a ordem da lista.
const DESTAQUE_PADRAO: string[] = [
  "BAIXA_CNPJ",
  "ALTERACAO_CONTRATUAL",
  "ABERTURA_NOVA_EMPRESA",
  "INCLUSAO_CNAE",
  "SETUP_MIGRACAO",
  "REGULARIZACAO_MUNICIPAL_ESTADUAL",
];

/** Os modelos, do mais usado para o menos; `usos` é a contagem por `templateKey`. */
export function modelosPorUso(modelos: readonly HandoffTemplate[], usos: Record<string, number>): HandoffTemplate[] {
  const padrao = (t: HandoffTemplate) => {
    const i = DESTAQUE_PADRAO.indexOf(t.key);
    return i === -1 ? DESTAQUE_PADRAO.length + modelos.indexOf(t) : i;
  };
  return [...modelos].sort((a, b) => (usos[b.key] ?? 0) - (usos[a.key] ?? 0) || padrao(a) - padrao(b));
}

/**
 * O assunto que a nova transferência grava (10/11/2026): com um modelo válido,
 * o rótulo dele e a chave; sem modelo ("Outro assunto"), o texto livre, sem
 * chave. Null quando não há nem um nem outro — o assunto é obrigatório. O texto
 * passa do tamanho da coluna (160) só se alguém montar o envio à mão; aí corta.
 */
export function assuntoParaGravar(
  textoLivre: string | null | undefined,
  modelo: Modelo,
  maximo = 160
): { subject: string; templateKey: string | null } | null {
  if (modelo) return { subject: modelo.label, templateKey: modelo.key };
  const texto = (textoLivre ?? "").replace(/\s+/g, " ").trim();
  if (!texto) return null;
  return { subject: texto.slice(0, maximo).trimEnd(), templateKey: null };
}

export function normalizarTexto(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();
}

type OpcaoDeSetor = { value: string; label: string };

/**
 * O setor do escritório que casa com as palavras do modelo (código e nome são
 * livres por tenant): compara sem acento e sem maiúscula, e aceita um dentro do
 * outro, para "DP" bater com "Departamento Pessoal". Null quando o escritório
 * não tem o setor (o modelo de migração cita setores que nem todo escritório tem).
 */
function setorDoEscritorio(palavras: string | string[], opcoes: OpcaoDeSetor[]): string | null {
  if (typeof palavras === "string") return opcoes.some((o) => o.value === palavras) ? palavras : null;
  for (const opcao of opcoes) {
    const code = normalizarTexto(opcao.value);
    const label = normalizarTexto(opcao.label);
    const casa = palavras.some((p) => {
      const h = normalizarTexto(p);
      return code === h || label === h || code.includes(h) || label.includes(h) || h.includes(code);
    });
    if (casa) return opcao.value;
  }
  return null;
}

/**
 * Os setores que o modelo marca e as tarefas de cada um, na ordem do modelo,
 * com os setores do escritório. Setor do modelo que o escritório não tem fica
 * de fora; dois setores do modelo no mesmo setor do escritório juntam as tarefas.
 */
export function setoresDoModelo(modelo: Modelo, opcoes: OpcaoDeSetor[]): { setor: string; tarefas: string[] }[] {
  if (!modelo) return [];
  const porSetor = new Map<string, string[]>();
  for (const s of modelo.setores) {
    const codigo = setorDoEscritorio(s.setor, opcoes);
    if (!codigo) continue;
    porSetor.set(codigo, [...(porSetor.get(codigo) ?? []), ...s.tarefas]);
  }
  return [...porSetor.entries()].map(([setor, tarefas]) => ({ setor, tarefas }));
}

/** O tamanho de cada tarefa e quantas cabem numa parte. */
export const TAREFA_MAXIMA = 300;
export const TAREFAS_POR_SETOR = 30;

/** As tarefas que vão para a parte de um setor: sem repetição, sem vazio, no tamanho da coluna. */
export function tarefasParaGravar(textos: (string | null | undefined)[]): string[] {
  const vistas = new Set<string>();
  const tarefas: string[] = [];
  for (const bruto of textos) {
    const texto = (bruto ?? "").replace(/\s+/g, " ").trim().slice(0, TAREFA_MAXIMA).trimEnd();
    if (!texto || vistas.has(texto.toLowerCase())) continue;
    vistas.add(texto.toLowerCase());
    tarefas.push(texto);
    if (tarefas.length === TAREFAS_POR_SETOR) break;
  }
  return tarefas;
}

/** Uma resposta do "O que este modelo precisa saber", como fica guardada em `handoffs.details`. */
export type DadoDoPedido = { rotulo: string; valor: string };

const VALOR_MAXIMO = 2000;

/**
 * As respostas aos campos do modelo, na ordem do modelo, para gravar. Campo em
 * branco fica de fora (desde 02/12/2026, melhoria-959, nada mais vem do
 * cadastro da empresa: o dado já está na ficha). Resposta de seletor que não é
 * uma das opções é ignorada, e chave que o modelo não pergunta também. A data
 * chega como AAAA-MM-DD e fica como DD/MM/AAAA.
 */
export function detalhesParaGravar(modelo: Modelo, respostas: Record<string, string | null | undefined>): DadoDoPedido[] {
  if (!modelo) return [];
  const dados: DadoDoPedido[] = [];
  for (const campo of modelo.campos) {
    let valor = (respostas[campo.chave] ?? "").trim();
    if (campo.tipo !== "longo") valor = valor.replace(/\s+/g, " ");
    if (campo.tipo === "opcoes" && valor && !campo.opcoes?.includes(valor)) valor = "";
    if (campo.tipo === "data" && valor) {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor);
      valor = m ? `${m[3]}/${m[2]}/${m[1]}` : "";
    }
    if (!valor) continue;
    dados.push({ rotulo: campo.rotulo, valor: valor.slice(0, VALOR_MAXIMO) });
  }
  return dados;
}

/**
 * Os dados do pedido gravados, lidos de volta do JSON (o que não tem a forma
 * certa fica de fora). As transferências de antes de 02/12/2026 guardam as
 * perguntas que saíram dos modelos ("Quem pediu", "Regime tributário"…) e
 * continuam mostrando tudo: a leitura não olha o modelo de hoje.
 */
export function lerDetalhes(json: unknown): DadoDoPedido[] {
  if (!Array.isArray(json)) return [];
  return json.filter(
    (d): d is DadoDoPedido => typeof d === "object" && d !== null && typeof (d as DadoDoPedido).rotulo === "string" && typeof (d as DadoDoPedido).valor === "string"
  );
}

/** O passo "Detalhes do pedido" do modelo: as perguntas, o prazo (se houver) e o que ajuda a Descrição. */
export function detalhesDoModelo(modelo: Modelo): {
  campos: CampoDoModelo[];
  prazo: { rotulo: string } | null;
  dicaDaDescricao: string;
  notaDoCadastro: string | null;
} {
  return {
    campos: modelo?.campos ?? [],
    prazo: modelo?.prazo ?? null,
    dicaDaDescricao: modelo?.dicaDaDescricao ?? DICA_DA_DESCRICAO,
    notaDoCadastro: modelo?.notaDoCadastro ?? null,
  };
}

/** O texto de exemplo da Descrição quando o modelo não traz um próprio. */
export const DICA_DA_DESCRICAO = "O contexto do pedido. Digite @ para chamar um colega.";
