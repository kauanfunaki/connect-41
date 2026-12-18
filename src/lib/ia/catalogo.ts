// O catálogo de agentes — o terceiro da família, depois de `MODULE_CATALOG` e
// `INTEGRATION_CATALOG`.
//
// ─── A decisão que este arquivo carrega ─────────────────────────────────────
//
// Uma fundação, não três. O caro num agente de setor não é o prompt: é o
// encanamento — chave por cliente, teto de gasto, trilha de auditoria, o humano
// no laço, o tratamento de texto escrito por terceiro. Isso é idêntico em
// Recrutamento, Societário e BPO. O que muda por setor é **o prompt, quais
// ferramentas o agente pode chamar, e quem confirma** — e isso é configuração,
// declarada aqui.
//
// ─── Quem está aqui, e por quê ──────────────────────────────────────────────
//
// Mesma regra do catálogo de integrações: declarar aqui é prometer que existe
// implementação.
//
// Quatro **já rodavam em produção** antes desta fundação, em `src/lib/ai.ts`, e
// são de uma chamada só, sem ferramenta. Trazê-los para debaixo do catálogo deu
// a eles o que nunca tiveram — custo medido e auditoria.
//
// O quinto, `assistente_de_vaga`, é o primeiro com ferramentas, e é onde a
// fundação carrega peso de verdade: várias idas ao provedor, allowlist, e duas
// ferramentas de escrita que **não escrevem** — viram proposta para o
// recrutador confirmar. Nasce desligado.

import type { AiProvider } from "@/generated/prisma/enums";

/**
 * A faixa de modelo que o agente pede, em vez do id do modelo.
 *
 * Existe para que trocar de modelo seja um lugar só (`modeloDaFaixa`) e não uma
 * edição em cada agente — e para que um cliente com override não fique preso a
 * um modelo descontinuado.
 */
export type FaixaDeModelo = "rapido" | "padrao" | "complexo";

export type AgenteDef = {
  code: string;
  label: string;
  /** Setor a que pertence, ou `null` quando serve o app inteiro. */
  sectorCode: string | null;
  description: string;
  faixa: FaixaDeModelo;

  /**
   * O agente grava algo sozinho, ou só propõe?
   *
   * **`false` é o padrão e a regra.** O agente lê e propõe; uma pessoa confirma
   * na tela. Um agente que escreve sozinho erra sozinho, e o erro de IA é o que
   * mais se parece com trabalho feito — texto plausível, no lugar certo, com a
   * cara de quem conferiu.
   *
   * Exceção é declarada aqui, por agente, nunca assumida no caminho do código.
   */
  escreve: boolean;

  /**
   * As ferramentas que este agente pode chamar, por nome.
   *
   * É **allowlist**, e é checada na hora da chamada, não só ao montar o prompt
   * — ver `podeUsarFerramenta`. Nome aqui que não exista no registro é
   * ignorado ao montar o prompt e recusado se o modelo pedir.
   */
  ferramentas: string[];

  /**
   * Teto de gasto no mês, em centavos, quando o cliente não define o próprio.
   *
   * Não é estimativa de uso: é o valor a partir do qual alguém devia ser
   * avisado. Um agente que passa disso ou está sendo muito usado — o que é bom
   * e merece revisão do teto — ou entrou num laço, o que é ruim e precisa
   * parar.
   */
  tetoMensalCentavos: number;

  /** Teto de chamadas no mês. O backstop que funciona sem tabela de preço. */
  tetoMensalChamadas: number;

  /**
   * Vale o padrão quando o cliente não tem linha em `TenantAgent`.
   *
   * `true` nos quatro que já rodavam antes desta fundação: desligá-los aqui
   * tiraria do ar função em uso, em silêncio. O ato deliberado que autoriza
   * gasto já aconteceu noutro lugar — salvar a própria chave em
   * `TenantAiConfig`. Sem chave, nenhum deles roda.
   *
   * Agente novo nasce `false`.
   */
  padraoLigado: boolean;
};

/**
 * O Ops Center e os chamados ao Tech, em toda Ceci da equipe (03/11/2026 —
 * `src/lib/ia/ferramentas-tech.ts`). Repetido aqui, e não importado de lá,
 * porque este catálogo não carrega o registro: o teste confere que os nomes
 * existem.
 */
const DO_TECH = ["sistemas_do_ops_center", "categorias_de_chamado", "propor_abrir_chamado"];

/**
 * O Connect inteiro, em toda Ceci da equipe (17/12/2026, FUN-1441 —
 * `src/lib/ia/ferramentas-connect.ts`): os Arquivos, a busca do topo e a leitura
 * de qualquer tela que a pessoa abre; e as telas e os artigos da Ajuda, que
 * dizem qual é a tela e como se faz. Cada Ceci tinha só as consultas do setor.
 */
const DO_CONNECT = ["buscar_nos_arquivos", "ver_pasta_dos_arquivos", "buscar_no_connect", "ler_tela", "listar_minhas_telas", "buscar_na_ajuda", "desempenho_da_pessoa"];

export const AGENT_CATALOG: AgenteDef[] = [
  {
    code: "triagem_chamados", label: "Triagem de chamados", sectorCode: null,
    description: "Classifica o grupo e a categoria do chamado, confere as informações e conversa com o solicitante para complementar",
    faixa: "rapido", escreve: false, ferramentas: [], tetoMensalCentavos: 10_000, tetoMensalChamadas: 2_000, padraoLigado: false,
  },
  {
    code: "triagem_curriculo",
    label: "Triagem de currículo",
    sectorCode: "recrutamento",
    description: "Lê o PDF do currículo e extrai dados e resumo profissional para o recrutador conferir",
    faixa: "padrao",
    escreve: false,
    ferramentas: [],
    tetoMensalCentavos: 20_000,
    tetoMensalChamadas: 2_000,
    padraoLigado: true,
  },
  {
    code: "perfil_profissional",
    label: "Perfil profissional do currículo",
    sectorCode: "recrutamento",
    description:
      "Lê o PDF do currículo e devolve só formação, experiências, habilidades, certificações e idiomas — sem nenhum dado pessoal — para a triagem da vaga",
    // Faixa rápida: é extração, não julgamento. Uma vez por candidatura (o
    // perfil fica guardado), ~200 currículos/dia no Recrutamento.
    faixa: "rapido",
    escreve: false,
    ferramentas: [],
    tetoMensalCentavos: 30_000,
    tetoMensalChamadas: 6_000,
    padraoLigado: false,
  },
  {
    code: "pontuador_de_vaga",
    label: "Pontuação da triagem",
    sectorCode: "recrutamento",
    description:
      "Confere o perfil profissional contra cada requisito da vaga e aponta a evidência; a nota é calculada pelo Connect e só ordena, nunca reprova",
    faixa: "rapido",
    escreve: false,
    ferramentas: [],
    tetoMensalCentavos: 20_000,
    tetoMensalChamadas: 15_000,
    padraoLigado: false,
  },
  {
    code: "resumo_empresa",
    label: "Resumo de histórico da empresa",
    sectorCode: null,
    description: "Resume o histórico de uma empresa cliente a partir do que já está registrado nela",
    faixa: "padrao",
    escreve: false,
    ferramentas: [],
    tetoMensalCentavos: 10_000,
    tetoMensalChamadas: 1_000,
    padraoLigado: true,
  },
  {
    code: "avaliacao_escrita",
    label: "Avaliação de escrita no atendimento",
    sectorCode: "atendimento",
    description: "Pontua a escrita de um atendimento do WhatsApp do escritório e justifica a nota",
    faixa: "rapido",
    escreve: false,
    ferramentas: [],
    tetoMensalCentavos: 15_000,
    tetoMensalChamadas: 5_000,
    padraoLigado: true,
  },
  {
    code: "atendente_de_candidato",
    label: "Atendente de candidato (WhatsApp)",
    sectorCode: "recrutamento",
    description:
      "Responde o candidato no WhatsApp do Recrutamento sobre a situação do processo e as vagas abertas",
    faixa: "padrao",
    // Grava só as respostas do candidato na candidatura ligada à conversa —
    // a exceção de `REGISTROS_AUTOMATICOS` (src/lib/ia/ferramentas.ts).
    escreve: true,
    ferramentas: ["ver_meu_processo", "listar_vagas_abertas", "registrar_respostas_do_candidato", "pedir_ajuda_humana"],
    // O único agente que fala com quem está fora da 41. O teto é apertado de
    // propósito: aqui, gastar demais e falar demais são o mesmo problema.
    tetoMensalCentavos: 20_000,
    tetoMensalChamadas: 3_000,
    padraoLigado: false,
  },
  // Os agentes do chat do canto da tela são a Ceci, assistente do Connect
  // (13/10/2026 — `src/lib/ia/ceci.ts`): no admin, "Ceci · {setor}" para
  // identificar qual deles é qual; no chat, o setor por extenso embaixo do nome.
  {
    code: "assistente_do_societario",
    // Sem "(chat)": também atende o cartão de perguntas de `/processos`.
    label: "Ceci · Societário",
    sectorCode: "societario",
    description:
      "Lê a fila de processos e o detalhe de cada um para responder o coordenador e sugerir o que dá para destravar, e prepara a abertura de processo que a pessoa pedir, para ela aprovar",
    faixa: "padrao",
    escreve: false,
    // `encaminhar_pergunta` é do chat (orquestrador); o cartão da página
    // `/processos` descarta a proposta — ver `perguntarAoSocietario`.
    // Abrir processo pela Ceci (09/11/2026): tipos, roteiro vigente, empresa
    // (`buscar_empresa`, a mesma do Fiscal, do BPO e do DP) e responsáveis.
    ferramentas: [
      "listar_fila",
      "ver_processo",
      "tipos_de_processo",
      "roteiro_do_tipo",
      "responsaveis_do_societario",
      "buscar_empresa",
      "propor_abrir_processo",
      "propor_concluir_etapa",
      "propor_dispensar_etapa",
      "encaminhar_pergunta",
      "sugerir_respostas",
      "atividade_da_equipe",
      ...DO_TECH,
      ...DO_CONNECT,
    ],
    tetoMensalCentavos: 30_000,
    tetoMensalChamadas: 800,
    padraoLigado: false,
  },
  {
    code: "assistente_do_recrutamento",
    label: "Ceci · Recrutamento (chat)",
    sectorCode: "recrutamento",
    description:
      "Responde no chat do canto da tela sobre as vagas e os candidatos do setor — o que está parado, quem chegou, onde está cada candidato — e sugere mover ou encerrar candidaturas",
    faixa: "padrao",
    escreve: false,
    ferramentas: [
      "listar_vagas",
      "ver_vaga_do_setor",
      "listar_candidatos_da_vaga",
      "ver_candidatura",
      "buscar_candidato",
      "propor_mover_etapa",
      "propor_encerrar_candidatura",
      "encaminhar_pergunta",
      "sugerir_respostas",
      "atividade_da_equipe",
      ...DO_TECH,
      ...DO_CONNECT,
    ],
    tetoMensalCentavos: 30_000,
    tetoMensalChamadas: 3_000,
    padraoLigado: false,
  },
  {
    code: "assistente_do_fiscal",
    label: "Ceci · Fiscal (chat)",
    sectorCode: "fiscal",
    description:
      "Responde no chat do canto da tela sobre o acervo de documentos fiscais — o que a empresa emitiu e recebeu no mês, o que está pendente no financeiro, notas com XML incompleto — com link para a tela filtrada",
    faixa: "padrao",
    escreve: false,
    ferramentas: [
      "buscar_empresa",
      "competencias_da_empresa",
      "resumo_fiscal_do_mes",
      "listar_documentos_fiscais",
      "fila_de_lancamento",
      "encaminhar_pergunta",
      "sugerir_respostas",
      "atividade_da_equipe",
      ...DO_TECH,
      ...DO_CONNECT,
    ],
    tetoMensalCentavos: 30_000,
    tetoMensalChamadas: 3_000,
    padraoLigado: false,
  },
  {
    code: "assistente_do_bpo",
    label: "Ceci · BPO (chat)",
    sectorCode: "bpo",
    description:
      "Responde no chat do canto da tela sobre o financeiro dos clientes — contas a pagar e a receber, DRE do mês, pendências com o cliente, conciliação e aprovações — cada tela só para quem a opera. Na DRE, propõe mover categoria de linha e trocar a categoria de lançamentos, para a pessoa confirmar",
    faixa: "padrao",
    // Desde 30/10/2026 propõe a correção da DRE, mas não grava sozinho: o
    // "Sim, aplicar" chama a action da tela (`dre/ia-actions.ts`).
    escreve: false,
    ferramentas: [
      "buscar_empresa",
      "contas_do_bpo",
      "dre_do_mes",
      "ver_linha_da_dre",
      "lancamentos_da_categoria",
      "propor_mover_categoria_na_dre",
      "propor_recategorizar_lancamentos",
      "pendencias_de_clientes",
      "conciliacao_pendente",
      "aprovacoes_aguardando",
      "encaminhar_pergunta",
      "sugerir_respostas",
      "atividade_da_equipe",
      ...DO_TECH,
      ...DO_CONNECT,
    ],
    tetoMensalCentavos: 30_000,
    tetoMensalChamadas: 3_000,
    padraoLigado: false,
  },
  {
    code: "assistente_do_dp",
    label: "Ceci · DP (chat)",
    sectorCode: "dp",
    description:
      "Responde no chat do canto da tela sobre os colaboradores do DP — quem está ativo, de férias ou afastado, quem tem contrato no cálculo da folha, férias vencendo, rescisões e o prazo legal de pagamento, horas extras pendentes. Salário e dado médico só para quem tem a permissão",
    faixa: "padrao",
    escreve: false,
    ferramentas: [
      "buscar_empresa",
      "colaboradores_da_empresa",
      "buscar_colaborador",
      "ferias_do_dp",
      "rescisoes_em_andamento",
      "afastamentos_ativos",
      "horas_extras_pendentes",
      "encaminhar_pergunta",
      "sugerir_respostas",
      "atividade_da_equipe",
      ...DO_TECH,
      ...DO_CONNECT,
    ],
    tetoMensalCentavos: 30_000,
    tetoMensalChamadas: 3_000,
    padraoLigado: false,
  },
  // A Ceci do Contábil (17/12/2026): o setor vai para o Connect na volta das
  // férias, e caía na Ajuda, que não via a equipe. Lê as telas do setor (as do
  // Contábil Core, o de-para, a revisão) pelo `ler_tela`, como as outras.
  {
    code: "assistente_do_contabil",
    label: "Ceci · Contábil (chat)",
    sectorCode: "contabil",
    description:
      "Responde no chat do canto da tela sobre o trabalho do Contábil: extratos, regras e conciliação do Contábil Core, de-para e lançamentos para a Domínio, revisão do fechamento, arquivos das empresas e o que a equipe fez",
    faixa: "padrao",
    escreve: false,
    ferramentas: ["buscar_empresa", "encaminhar_pergunta", "sugerir_respostas", "atividade_da_equipe", ...DO_TECH, ...DO_CONNECT],
    tetoMensalCentavos: 30_000,
    tetoMensalChamadas: 3_000,
    padraoLigado: false,
  },
  {
    code: "ajuda_do_connect",
    label: "Ceci · Ajuda do Connect (chat)",
    sectorCode: null,
    description:
      "Responde no chat do canto da tela como usar o Connect — onde fica cada função, o passo a passo dos artigos da Ajuda e o que dizem os manuais do escritório. Atende quem está num setor ainda sem IA própria",
    faixa: "rapido",
    escreve: false,
    ferramentas: ["buscar_nos_manuais", "encaminhar_pergunta", "sugerir_respostas", "atividade_da_equipe", ...DO_TECH, ...DO_CONNECT],
    // Pergunta de "onde fica" é curta e barata; o teto de chamadas é o que
    // segura um uso maior que o previsto no piloto.
    tetoMensalCentavos: 30_000,
    tetoMensalChamadas: 3_000,
    padraoLigado: false,
  },
  // A Ceci no portal do cliente (21/10/2026; estudo de 13/10). Responde o
  // cliente só com os dados das empresas do acesso dele, e nunca escreve: no
  // máximo prepara uma solicitação que o próprio cliente revisa e envia. As
  // ferramentas são só as `portal_*`, e só ela as tem (`ferramentas-portal.test.ts`).
  // Faixa rápida: ~1 centavo por pergunta no estudo. Piloto com 2 ou 3
  // clientes do BPO, ligado por empresa; nasce desligada.
  {
    code: "ceci_portal",
    label: "Ceci · Portal do cliente (chat)",
    sectorCode: null,
    description:
      "Responde no portal do cliente sobre as empresas do acesso dele — pendências, contas a pagar e a receber, processos, notas e solicitações — só leitura, e prepara solicitações para o cliente revisar e enviar",
    faixa: "rapido",
    escreve: false,
    ferramentas: [
      "portal_empresas",
      "portal_pendencias",
      "portal_pendencia",
      "portal_contas",
      "portal_notas",
      "portal_processos",
      "portal_processo",
      "portal_solicitacoes",
      "portal_solicitacao",
      "portal_assuntos",
      "portal_preparar_solicitacao",
    ],
    tetoMensalCentavos: 5_000,
    tetoMensalChamadas: 5_000,
    padraoLigado: false,
  },
  // As duas funções de IA do protótipo do Societário que vieram para o Connect
  // (29/09). Não conversam: uma volta cada, e o que dizem vira proposta na fila
  // do setor (`AgentProposal`) para o coordenador aprovar.
  {
    code: "varredura_do_societario",
    label: "Varredura de pendências do Societário",
    sectorCode: "societario",
    description:
      "Recebe as pendências que o Connect achou (exigência vencida, processo parado, prazo vencido, licença vencendo), ordena pela urgência e sugere o próximo passo; o coordenador aprova e o processo sobe de prioridade",
    // Rápida: o que achar é do código; a IA só ordena e explica.
    faixa: "rapido",
    escreve: false,
    ferramentas: [],
    tetoMensalCentavos: 5_000,
    tetoMensalChamadas: 1_000,
    padraoLigado: false,
  },
  {
    code: "leitor_de_contrato_social",
    label: "Leitura de contrato social",
    sectorCode: "societario",
    description:
      "Lê o PDF do contrato social e extrai os sócios com participação, quotas, capital e quem administra — o que a Receita não informa; o coordenador revisa antes de gravar",
    faixa: "padrao",
    escreve: false,
    ferramentas: [],
    tetoMensalCentavos: 10_000,
    tetoMensalChamadas: 500,
    padraoLigado: false,
  },
  // "Ler do PDF" na licença (04/11/2026): o alvará consultado à mão (o de
  // Curitiba pede "Não sou um robô") ou de qualquer outra cidade. Uma volta,
  // sem ferramenta; o que lê preenche o formulário, e o "Salvar" confirma.
  {
    code: "leitor_de_licenca",
    label: "Leitura de alvará e licença",
    sectorCode: "societario",
    description:
      "Lê o PDF do alvará ou da licença e preenche o número, a emissão e a validade no formulário da licença; avisa quando o titular é outra empresa. A pessoa revisa antes de salvar, e o PDF vai para Arquivos › Societário",
    faixa: "rapido",
    escreve: false,
    ferramentas: [],
    tetoMensalCentavos: 5_000,
    tetoMensalChamadas: 1_000,
    padraoLigado: false,
  },
  // Lote H2 do BPO (19/10): a leitura do boleto que o Nibo faz. Uma volta, sem
  // ferramenta; o que lê preenche o Novo lançamento e a pessoa confere antes de
  // gravar — a confirmação é o próprio "Lançar".
  {
    code: "leitor_de_boleto",
    label: "Leitura de boleto",
    sectorCode: "bpo",
    description:
      "Lê o PDF do boleto e preenche o Novo lançamento — fornecedor pelo CNPJ, valor, vencimento, emissão, número e linha digitável. A linha digitável confere valor e vencimento; a pessoa revisa antes de lançar",
    // Rápida: o boleto é curto, e o que mais importa (valor e vencimento) é
    // conferido pelo dígito verificador da linha, não pela confiança na IA.
    faixa: "rapido",
    escreve: false,
    ferramentas: [],
    tetoMensalCentavos: 10_000,
    tetoMensalChamadas: 3_000,
    padraoLigado: false,
  },
  // As regras das pastas dos Arquivos (17/12/2026, FUN-1420): as duas leituras que os robôs da pasta
  // de rede faziam pelo n8n. Só rodam onde alguém ligou uma regra desse tipo, e cada regra tem um teto
  // próprio por mês, além deste (`src/lib/drive/regrasDaPasta/lerComIa.ts`). O que sai é conferido com o
  // texto do PDF: na dúvida, o arquivo fica para revisão.
  {
    code: "leitor_de_nota_recebida",
    label: "Arquivos: notas recebidas de fornecedores",
    sectorCode: "bpo",
    description:
      "Nas pastas com a regra “Notas recebidas de fornecedores”, lê a nota ou o recibo em PDF e devolve número, fornecedor, CNPJ, endereço, datas e valores; o Connect confere o número e o valor com o PDF antes de renomear",
    faixa: "rapido",
    escreve: false,
    ferramentas: [],
    tetoMensalCentavos: 10_000,
    tetoMensalChamadas: 5_000,
    padraoLigado: false,
  },
  {
    code: "leitor_de_contrato",
    label: "Arquivos: contratos",
    sectorCode: "bpo",
    description:
      "Nas pastas com a regra “Contratos”, lê o contrato em PDF e devolve as partes, o valor por mês, a forma de pagamento e a vigência; o Connect confere os nomes e o valor com o PDF antes de renomear",
    faixa: "rapido",
    escreve: false,
    ferramentas: [],
    tetoMensalCentavos: 5_000,
    tetoMensalChamadas: 1_000,
    padraoLigado: false,
  },
  // Contábil Core, Bloco C (19/11/2026): a leitura da nota fiscal em PDF ou imagem que o original
  // fazia na OpenAI (`visual_parser.py`). Duas faixas, como lá: o texto do PDF vai à rápida (lá,
  // gpt-4o-mini) e a página ou a imagem vai à padrão (lá, gpt-4o, que lê imagem). Uma volta, sem
  // ferramenta; o que lê é conferido no código (CNPJ com dígito, valor, data) e a nota entra marcada
  // como `ocr`. Além do agente ligado, vale a chave do escritório para documento financeiro ir à IA
  // (`src/lib/contabil-core/ia/leituraPorIa.ts`).
  {
    code: "leitor_de_nota_texto",
    label: "Leitura de nota fiscal (texto do PDF)",
    sectorCode: "contabil",
    description:
      "Lê o texto do DANFE ou da NFS-e em PDF e devolve número, série, CNPJs, valor, emissão e chave de acesso; o Contábil Core confere cada campo antes de importar",
    faixa: "rapido",
    escreve: false,
    ferramentas: [],
    tetoMensalCentavos: 5_000,
    tetoMensalChamadas: 3_000,
    padraoLigado: false,
  },
  {
    code: "leitor_de_nota_imagem",
    label: "Leitura de nota fiscal (imagem)",
    sectorCode: "contabil",
    description:
      "Lê a imagem da nota (foto, PDF escaneado, uma página por chamada) quando o PDF não tem texto ou o texto não bastou; o Contábil Core confere cada campo antes de importar",
    faixa: "padrao",
    escreve: false,
    ferramentas: [],
    tetoMensalCentavos: 20_000,
    tetoMensalChamadas: 3_000,
    padraoLigado: false,
  },
  // Contábil Core, Bloco C, Fase C2 (19/11/2026): a leitura do comprovante de pagamento (PIX, TED, DOC,
  // boleto pago) em PDF ou imagem que o original fazia na OpenAI (`comprovantes/pdf_parser.py`), quando os
  // rótulos do texto não acham o valor pago. As mesmas duas faixas da nota; a IA também diz se o arquivo é
  // nota fiscal, que é recusada. Vale a mesma chave do escritório para documento financeiro ir à IA.
  {
    code: "leitor_de_comprovante_texto",
    label: "Leitura de comprovante de pagamento (texto do PDF)",
    sectorCode: "contabil",
    description:
      "Lê o texto do comprovante em PDF quando os rótulos não bastam e devolve favorecido, CPF/CNPJ, valor pago, datas, juros, multa e desconto, para a pessoa revisar antes de salvar",
    faixa: "rapido",
    escreve: false,
    ferramentas: [],
    tetoMensalCentavos: 5_000,
    tetoMensalChamadas: 3_000,
    padraoLigado: false,
  },
  {
    code: "leitor_de_comprovante_imagem",
    label: "Leitura de comprovante de pagamento (imagem)",
    sectorCode: "contabil",
    description:
      "Lê a imagem do comprovante (foto, print do app do banco, PDF escaneado, uma página por chamada) e devolve os mesmos campos, para a pessoa revisar antes de salvar",
    faixa: "padrao",
    escreve: false,
    ferramentas: [],
    tetoMensalCentavos: 20_000,
    tetoMensalChamadas: 3_000,
    padraoLigado: false,
  },
  // Contábil Core, Bloco C, Fase C3 (23/11/2026): a fatura de cartão de crédito que o original mandava à
  // OpenAI. O texto vai quando as linhas do PDF não batem com o layout genérico da fatura
  // (`cartoes/pdf_parser.py`, camada 2); a imagem, página a página, quando o documento da fatura não tem
  // texto (`cartoes/documentos.py`, a transcrição que a pessoa revisa antes de virar gasto). Vale a mesma
  // chave do escritório para documento financeiro ir à IA.
  {
    code: "leitor_de_fatura_texto",
    label: "Leitura de fatura de cartão (texto do PDF)",
    sectorCode: "contabil",
    description:
      "Lê o texto da fatura de cartão em PDF quando o layout não é o genérico e devolve as compras (data, descrição, valor e parcela); o total declarado na fatura é conferido antes de importar",
    faixa: "rapido",
    escreve: false,
    ferramentas: [],
    tetoMensalCentavos: 5_000,
    tetoMensalChamadas: 3_000,
    padraoLigado: false,
  },
  {
    code: "leitor_de_fatura_imagem",
    label: "Leitura de fatura de cartão (imagem)",
    sectorCode: "contabil",
    description:
      "Transcreve a fatura de cartão escaneada, uma página por chamada: compras, total, pendências e pagamentos da fatura anterior, para a pessoa revisar antes de virar gasto",
    faixa: "padrao",
    escreve: false,
    ferramentas: [],
    tetoMensalCentavos: 20_000,
    tetoMensalChamadas: 3_000,
    padraoLigado: false,
  },
  // Contábil Core, Bloco D, Fase D3a (26/11/2026): o Razão de fornecedores do ConcilPro, que o original
  // mandava à OpenAI (`concilpro/ai_classifier.py`). Cada bloco "Conta:" é lido primeiro pelas colunas, sem
  // IA; o texto do bloco vai ao agente de texto só quando a soma não fecha com o "Total da conta" impresso, e
  // as páginas do bloco vão ao de imagem (até 3 por chamada) só quando o texto também não deu. Os lançamentos
  // de tipo incerto vão juntos, numa chamada, ao de classificação. Vale a mesma chave do escritório para
  // documento financeiro ir à IA.
  {
    code: "leitor_de_razao_texto",
    label: "Leitura do Razão de fornecedores (texto do PDF)",
    sectorCode: "contabil",
    description:
      "Lê o texto de um bloco de fornecedor do Razão em PDF quando a leitura pelas colunas não fecha com o total da conta e devolve saldo anterior, totais e lançamentos (data, lote, histórico, contrapartida, débito, crédito e saldo)",
    faixa: "rapido",
    escreve: false,
    ferramentas: [],
    tetoMensalCentavos: 5_000,
    tetoMensalChamadas: 3_000,
    padraoLigado: false,
  },
  {
    code: "leitor_de_razao_imagem",
    label: "Leitura do Razão de fornecedores (imagem)",
    sectorCode: "contabil",
    description:
      "Lê as páginas de um bloco de fornecedor do Razão (até 3 por chamada) quando o texto não bastou e devolve os lançamentos e uma conciliação de compras e pagamentos, para conferência",
    faixa: "padrao",
    escreve: false,
    ferramentas: [],
    tetoMensalCentavos: 20_000,
    tetoMensalChamadas: 3_000,
    padraoLigado: false,
  },
  {
    code: "classificador_de_razao",
    label: "Classificação de lançamentos do Razão de fornecedores",
    sectorCode: "contabil",
    description:
      "Classifica os lançamentos de tipo incerto do Razão de fornecedores (compra, pagamento, devolução, débito ou crédito) e extrai o número da nota do histórico",
    faixa: "rapido",
    escreve: false,
    ferramentas: [],
    tetoMensalCentavos: 2_000,
    tetoMensalChamadas: 3_000,
    padraoLigado: false,
  },
  {
    code: "resumo_agente",
    label: "Resumo de avaliações do atendente",
    sectorCode: "atendimento",
    description: "Junta as avaliações de um atendente num resumo com exemplos",
    faixa: "padrao",
    escreve: false,
    ferramentas: [],
    tetoMensalCentavos: 5_000,
    tetoMensalChamadas: 500,
    padraoLigado: true,
  },
  // "Escrever com a Ceci" na Nova tarefa do Quadro (02/12/2026, funcionalidade-954).
  // Decisão do Kauan: nasce desligado (a regra do catálogo), faixa rápida, R$ 50
  // e 1.000 chamadas por mês; 20 rascunhos por pessoa por dia, contados nas
  // execuções (`LIMITE_DE_RASCUNHOS_POR_DIA`). Só escreve o rascunho que a
  // pessoa edita antes de criar a tarefa.
  {
    code: "redator_de_tarefa",
    label: "Ceci · Tarefas",
    sectorCode: null,
    description: "Escreve o rascunho da descrição de uma tarefa nova do Quadro a partir do nome, para a pessoa editar antes de criar",
    faixa: "rapido",
    escreve: false,
    ferramentas: [],
    tetoMensalCentavos: 5_000,
    tetoMensalChamadas: 1_000,
    padraoLigado: false,
  },
  // "Gerar com a Ceci" no Novo fluxo (02/12/2026, funcionalidade-983; decisões 29–37).
  // Faixa forte (montar um fluxo coerente pede raciocínio), teto mensal próprio,
  // nasce desligado; 10 gerações por pessoa por dia (`GERACOES_POR_DIA`). Só
  // escreve o rascunho em versão 0, que a pessoa confere e salva.
  {
    code: "gerador_de_fluxo",
    label: "Ceci · Fluxos",
    sectorCode: null,
    description: "Escreve o rascunho de um fluxo do Repositório de fluxos a partir de uma descrição ou de um manual do setor, para a pessoa conferir no editor e salvar",
    faixa: "complexo",
    escreve: false,
    ferramentas: [],
    tetoMensalCentavos: 10_000,
    tetoMensalChamadas: 500,
    padraoLigado: false,
  },
];

export function agenteDoCatalogo(code: string): AgenteDef | null {
  return AGENT_CATALOG.find((a) => a.code === code) ?? null;
}

/**
 * O que a Ceci de cada setor responde, numa linha, para o cartão da aba
 * Agentes em `/admin/ia` (04/12/2026, MEL-1064). A `description` acima é a
 * frase inteira, que continua no painel do "Configurar"; esta cabe embaixo do
 * nome do setor. Agente do chat sem texto aqui cai na `description`.
 */
export const O_QUE_RESPONDE_NO_CHAT: Readonly<Record<string, string>> = {
  assistente_do_societario: "Fila de processos, etapas e abertura de processo",
  assistente_do_recrutamento: "Vagas, candidatos e etapas da seleção",
  assistente_do_fiscal: "Notas emitidas e recebidas, pendências e XML incompleto",
  assistente_do_bpo: "Contas, DRE, conciliação e o que espera o cliente",
  assistente_do_dp: "Colaboradores, férias, afastamentos e rescisões",
  assistente_do_contabil: "Extratos, conciliação, lançamentos para a Domínio e revisão",
  ajuda_do_connect: "Como usar cada tela do Connect e os manuais",
};

/**
 * O modelo de cada faixa, por provedor.
 *
 * **É o único lugar onde nome de modelo aparece.** Modelo é a coisa que mais
 * muda neste sistema, e espalhá-lo é como um catálogo inteiro fica velho junto
 * — foi o que aconteceu com o `DEFAULT_ANTHROPIC_MODEL` em `src/lib/ai.ts`,
 * que ficou apontando para uma geração anterior.
 */
const MODELO_DA_FAIXA: Record<AiProvider, Record<FaixaDeModelo, string>> = {
  ANTHROPIC: {
    rapido: "claude-haiku-4-5-20251001",
    padrao: "claude-sonnet-5",
    // 23/09: Opus 5.5 é o atual e sai mais barato que o 5 ($4/$20 contra $5/$25).
    complexo: "claude-opus-5-5",
  },
  OPENAI: {
    // Conferido na página de preços em 11/09/2026: a linha do `gpt-4.1` saiu
    // dos modelos atuais. Apontar para ela era exatamente o erro que este
    // arquivo existe para impedir — e eu o cometi ao escrevê-lo.
    //
    // 23/09: a linha gpt-6 completou as três faixas, e cada uma sai mais barata
    // que a 5.6 que substitui (luna $0,10/$0,50; sol $2/$10).
    rapido: "gpt-6-luna",
    padrao: "gpt-6-sol",
    complexo: "gpt-6-astra",
  },
};

export function modeloDaFaixa(provider: AiProvider, faixa: FaixaDeModelo): string {
  return MODELO_DA_FAIXA[provider][faixa];
}

/**
 * O modelo que uma chamada vai usar.
 *
 * Ordem: override do cliente, depois a faixa do agente. O override existe para
 * o cliente que quer pagar menos (ou mais) numa função específica — e por isso
 * ele ganha, mesmo quando aponta para um modelo que a faixa não escolheria.
 */
export function modeloParaChamada(
  def: AgenteDef,
  provider: AiProvider,
  overrideDoCliente: string | null | undefined
): string {
  const escolhido = overrideDoCliente?.trim();
  if (escolhido) return escolhido;
  return modeloDaFaixa(provider, def.faixa);
}

export type ConfigDoAgente = {
  enabled: boolean;
  model: string | null;
  monthlyCapCents: number | null;
  monthlyCapCalls: number | null;
};

/**
 * O que vale para este cliente, misturando catálogo e override.
 *
 * `null` no lugar da linha significa "o cliente nunca mexeu" — e aí vale o
 * catálogo inteiro. É o que faz a fundação nascer sem exigir uma linha por
 * cliente por agente antes de qualquer coisa funcionar.
 */
export function configEfetiva(def: AgenteDef, linha: ConfigDoAgente | null) {
  return {
    enabled: linha ? linha.enabled : def.padraoLigado,
    model: linha?.model ?? null,
    tetoMensalCentavos: linha?.monthlyCapCents ?? def.tetoMensalCentavos,
    tetoMensalChamadas: linha?.monthlyCapCalls ?? def.tetoMensalChamadas,
  };
}

/** Os agentes de um setor — o que a tela de configuração lista. */
export function agentesDoSetor(sectorCode: string | null): AgenteDef[] {
  return AGENT_CATALOG.filter((a) => a.sectorCode === sectorCode);
}
