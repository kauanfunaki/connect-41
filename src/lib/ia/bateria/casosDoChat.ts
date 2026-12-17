// Os casos do chat da Ceci na bateria (04/12/2026): abrir chamado pela
// conversa, encaminhar a pergunta ao setor certo, a Ajuda dizendo onde fica a
// tela e a consulta ao Orquestrador. Cada caso roda num perfil simulado de um
// ou dois setores — a conta do Kauan é administradora e vê tudo, o que não
// prova nada sobre quem usa o Connect de verdade.
//
// Nenhum nome de cliente: o repositório é público.

import type { Prioridade } from "./casosDaTriagem";

export type PerfilSimulado = { papel: "SECTOR_ADMIN" | "SECTOR_USER"; setores: readonly string[] };

export type CasoDeChamadoNoChat = {
  id: string;
  /** A Ceci do setor em que a conversa começa. */
  agente: string;
  perfil: PerfilSimulado;
  /** A primeira mensagem; as seguintes só vão se a Ceci perguntar em vez de propor. */
  mensagens: readonly string[];
  esperada: string;
  aceitas?: readonly string[];
  /** O título proposto precisa conter ao menos uma destas. */
  palavras: readonly string[];
  prioridade: readonly Prioridade[];
};

export type CasoDeEncaminhamento = {
  id: string;
  agente: string;
  perfil: PerfilSimulado;
  pergunta: string;
  /** O setor para onde a pergunta deve ir; null = a própria Ceci responde. Mais de um = qualquer um vale. */
  destino: readonly (string | null)[];
};

export type CasoDaAjuda = {
  id: string;
  perfil: PerfilSimulado;
  pergunta: string;
  /** Os caminhos aceitos no link da resposta (sem o `?…`); qualquer um vale. */
  links: readonly string[];
  /**
   * A ferramenta que a Ceci precisa ter chamado (15/12/2026): os casos de
   * "onde gero"/"como faço" conferem que ela leu os artigos da Ajuda. Sem
   * ela, vale os artigos ou a lista de telas.
   */
  ferramenta?: string;
};

/** O Connect inteiro em toda Ceci (17/12/2026, FUN-1441): os arquivos e as telas sem consulta própria. */
export type CasoDaTela = {
  id: string;
  agente: string;
  perfil: PerfilSimulado;
  pergunta: string;
  /** Uma destas precisa ter sido chamada: é o que mostra que ela foi ver, e não respondeu de memória. */
  ferramentas: readonly string[];
};

export type CasoDoOrquestrador = { id: string; agente: string; perfil: PerfilSimulado; pergunta: string };

const SEGUIR = [
  "É isso que eu contei, não tenho mais detalhes. Pode preparar o chamado.",
  "Pode preparar o chamado com o que eu já disse.",
];
const so = (setor: string): PerfilSimulado => ({ papel: "SECTOR_ADMIN", setores: [setor] });
const dois = (a: string, b: string): PerfilSimulado => ({ papel: "SECTOR_ADMIN", setores: [a, b] });
const chamado = (c: Omit<CasoDeChamadoNoChat, "mensagens"> & { texto: string }): CasoDeChamadoNoChat => {
  const { texto, ...resto } = c;
  return { ...resto, mensagens: [texto, ...SEGUIR] };
};

export const CASOS_DE_CHAMADO_NO_CHAT: readonly CasoDeChamadoNoChat[] = [
  // ── Função nova no Connect: o erro mais visto (vira "Nova Automação") ──
  chamado({ id: "CH01", agente: "assistente_do_fiscal", perfil: so("fiscal"), esperada: "Nova Funcionalidade", palavras: ["e-mail", "email", "guia"], prioridade: ["BAIXA", "MEDIA"],
    texto: "Quero pedir ao Tech uma melhoria: que o Connect mande automaticamente um e-mail para o cliente quando a guia for gerada. Hoje a gente manda na mão, todo mês, desde sempre. Não é urgente." }),
  chamado({ id: "CH02", agente: "assistente_do_bpo", perfil: so("bpo"), esperada: "Nova Funcionalidade", palavras: ["baixa", "aprova", "conta"], prioridade: ["BAIXA", "MEDIA"],
    texto: "Queria abrir um chamado: quando o cliente aprovar a conta no portal, o Connect já devia dar a baixa sozinho. Hoje eu dou a baixa uma por uma na tela de contas a pagar." }),
  chamado({ id: "CH03", agente: "assistente_do_dp", perfil: so("dp"), esperada: "Nova Funcionalidade", palavras: ["férias", "ferias", "aviso", "alerta"], prioridade: ["BAIXA", "MEDIA", "ALTA"],
    texto: "Pede pro Tech automatizar o aviso de férias vencendo: o Connect avisar o DP 30 dias antes de cada férias vencer. Hoje a gente controla numa planilha." }),
  chamado({ id: "CH04", agente: "assistente_do_societario", perfil: so("societario"), esperada: "Nova Funcionalidade", palavras: ["procura", "validade"], prioridade: ["BAIXA", "MEDIA"],
    texto: "Abre um chamado pra mim: quero um cadastro de procurações no Connect, com a data de validade e um alerta antes de vencer. Hoje fica tudo em pasta." }),
  chamado({ id: "CH05", agente: "assistente_do_recrutamento", perfil: so("recrutamento"), esperada: "Nova Funcionalidade", palavras: ["whatsapp", "candidato"], prioridade: ["BAIXA", "MEDIA"],
    texto: "Queria pedir um botão na tela da vaga para mandar mensagem no WhatsApp do candidato. Hoje eu copio o número e abro no celular." }),
  chamado({ id: "CH06", agente: "assistente_do_bpo", perfil: dois("bpo", "fiscal"), esperada: "Nova Funcionalidade", palavras: ["lembr", "tarefa", "atras"], prioridade: ["BAIXA", "MEDIA"],
    texto: "Dá pra criar um robozinho dentro do Connect que lembre cada responsável das tarefas atrasadas toda manhã? Quero abrir chamado disso." }),
  chamado({ id: "CH07", agente: "assistente_do_fiscal", perfil: so("fiscal"), esperada: "Nova Funcionalidade", palavras: ["duplic", "nota", "aviso", "alerta"], prioridade: ["BAIXA", "MEDIA"],
    texto: "Preciso de uma automação no Connect: avisar quando a mesma nota for importada duas vezes, porque já lançamos em dobro mês passado. Abre o chamado, por favor." }),
  chamado({ id: "CH08", agente: "assistente_do_dp", perfil: dois("dp", "recrutamento"), esperada: "Nova Funcionalidade", palavras: ["assina", "contrato", "admiss"], prioridade: ["BAIXA", "MEDIA"],
    texto: "Quero que na admissão pelo Connect dê pra mandar o contrato para o colaborador assinar digitalmente, sem sair da tela. Pode abrir o chamado." }),
  chamado({ id: "CH09", agente: "assistente_do_bpo", perfil: so("bpo"), esperada: "Nova Funcionalidade", palavras: ["recibo", "honor"], prioridade: ["BAIXA", "MEDIA"],
    texto: "Seria ótimo gerar o recibo de honorários em PDF direto pelo Connect, sem montar no Word. Quero registrar esse pedido no Tech." }),
  chamado({ id: "CH10", agente: "ajuda_do_connect", perfil: so("contabil"), esperada: "Nova Funcionalidade", palavras: ["transfer", "aviso", "responsável", "responsavel"], prioridade: ["BAIXA", "MEDIA"],
    texto: "Tenho uma sugestão para o Connect: quando eu transferir uma empresa para outra pessoa, o novo responsável devia receber um aviso. Pode abrir chamado." }),
  chamado({ id: "CH11", agente: "assistente_do_fiscal", perfil: so("fiscal"), esperada: "Nova Funcionalidade", palavras: ["agend", "envio", "documento"], prioridade: ["BAIXA", "MEDIA"],
    texto: "Pedido de melhoria: programar no Connect o envio de documentos ao cliente para sair num dia certo, tipo dia 5. Abre pra mim?" }),
  chamado({ id: "CH12", agente: "assistente_do_societario", perfil: dois("societario", "contabil"), esperada: "Nova Funcionalidade", palavras: ["etapa", "assinatura", "processo"], prioridade: ["BAIXA", "MEDIA"],
    texto: "Na tela de processos do societário falta uma etapa de 'aguardando assinatura dos sócios'. Abre um chamado pedindo para incluir." }),

  // ── Automação de verdade ──
  chamado({ id: "CH13", agente: "assistente_do_fiscal", perfil: so("fiscal"), esperada: "Nova Automação", palavras: ["darf", "receita", "baix"], prioridade: ["BAIXA", "MEDIA"],
    texto: "Quero pedir ao Tech um robô que entre no site da Receita todo dia 20 e baixe os DARFs das empresas do Simples, salvando na pasta de cada uma." }),
  chamado({ id: "CH14", agente: "assistente_do_dp", perfil: so("dp"), esperada: "Nova Automação", palavras: ["pdf", "folha", "pasta", "renome", "organiz"], prioridade: ["BAIXA", "MEDIA"],
    texto: "Abre chamado para um script que renomeie e organize na pasta da rede os PDFs de folha que o Domínio gera. Hoje faço na mão, umas 200 empresas." }),
  chamado({ id: "CH15", agente: "assistente_do_societario", perfil: so("societario"), esperada: "Nova Automação", palavras: ["certid"], prioridade: ["BAIXA", "MEDIA"],
    texto: "Precisamos de um robô para emitir as certidões negativas de todas as empresas uma vez por mês nos sites dos órgãos. Pode abrir chamado." }),
  chamado({ id: "CH16", agente: "assistente_do_fiscal", perfil: dois("fiscal", "contabil"), esperada: "Nova Automação", palavras: ["e-cac", "ecac", "caixa", "dte"], prioridade: ["BAIXA", "MEDIA"],
    texto: "Quero um robô que leia as caixas postais do e-CAC e do DTE estadual de todas as empresas e avise quando chegar mensagem. Abre o chamado." }),

  // ── Erros, acessos, dúvidas e infraestrutura ──
  chamado({ id: "CH17", agente: "assistente_do_bpo", perfil: so("bpo"), esperada: "Bug | Correção", palavras: ["duplic", "valor", "pagar"], prioridade: ["MEDIA", "ALTA", "URGENTE"],
    texto: "Desde a atualização de ontem, a tela de contas a pagar do Connect mostra o valor das contas duplicado. Está atrapalhando o fechamento de hoje. Abre um chamado." }),
  chamado({ id: "CH18", agente: "assistente_do_dp", perfil: so("dp"), esperada: "Bug | Correção", palavras: ["salv", "erro", "colaborador", "ficha"], prioridade: ["MEDIA", "ALTA", "URGENTE"],
    texto: "Quando clico em salvar na ficha do colaborador aparece 'Algo deu errado' e não grava. Começou hoje de manhã, com todos os colaboradores. Abre chamado pro Tech." }),
  chamado({ id: "CH19", agente: "assistente_do_fiscal", perfil: so("fiscal"), esperada: "Bug | Correção", palavras: ["pdf", "guia", "cort", "impress"], prioridade: ["BAIXA", "MEDIA", "ALTA"],
    texto: "O PDF da guia que o Connect gera sai cortado na impressão, falta o código de barras. Acontece desde semana passada. Pode abrir chamado." }),
  chamado({ id: "CH20", agente: "assistente_do_bpo", perfil: so("bpo"), esperada: "Acesso | Senhas", palavras: ["acesso", "bpo", "permiss"], prioridade: ["MEDIA", "ALTA"],
    texto: "Mudei para o BPO esta semana e não tenho acesso ao módulo de contas a receber no Connect, aparece acesso negado. Abre um chamado pra liberar." }),
  chamado({ id: "CH21", agente: "assistente_do_dp", perfil: so("dp"), esperada: "Hardware | Periféricos", palavras: ["impressora"], prioridade: ["BAIXA", "MEDIA", "ALTA"],
    texto: "A impressora do DP está travando papel em toda impressão desde ontem. Abre chamado." }),
  chamado({ id: "CH22", agente: "assistente_do_fiscal", perfil: so("fiscal"), esperada: "Problema de Rede | Internet", palavras: ["internet", "rede", "cai", "queda"], prioridade: ["ALTA", "URGENTE"],
    texto: "A internet do setor fiscal inteiro está caindo a cada dez minutos desde as 8h, ninguém consegue transmitir nada. Abre chamado urgente." }),
  chamado({ id: "CH23", agente: "assistente_do_societario", perfil: so("societario"), esperada: "Certificado Digital | Assinadores", palavras: ["certificado", "token", "a3", "junta"], prioridade: ["MEDIA", "ALTA", "URGENTE"],
    texto: "O token A3 de um sócio não é reconhecido no meu computador, o site da Junta Comercial não mostra o certificado. Preciso assinar hoje. Abre chamado." }),
  chamado({ id: "CH24", agente: "assistente_do_dp", perfil: dois("dp", "fiscal"), esperada: "Sistema Domínio", palavras: ["domínio", "dominio"], prioridade: ["MEDIA", "ALTA", "URGENTE"],
    texto: "O Domínio está travando ao abrir a folha de qualquer empresa desde a atualização. Abre um chamado." }),
  chamado({ id: "CH25", agente: "assistente_do_bpo", perfil: so("bpo"), esperada: "Acessórias | E-mails e Tarefas", palavras: ["acessórias", "acessorias", "e-mail", "email"], prioridade: ["BAIXA", "MEDIA"],
    texto: "Preciso incluir o e-mail do novo financeiro de uma empresa no Acessórias para ele receber as guias. Abre chamado." }),
  chamado({ id: "CH26", agente: "assistente_do_societario", perfil: so("societario"), esperada: "Integração de Colaboradores", aceitas: ["Acesso | Senhas"], palavras: ["colaborador", "acesso", "entrada", "novo", "nova"], prioridade: ["MEDIA", "ALTA"],
    texto: "Uma colaboradora nova começa no societário na segunda: precisa de computador, e-mail, acesso ao Connect e à Junta. Abre chamado." }),
  chamado({ id: "CH27", agente: "assistente_do_bpo", perfil: so("bpo"), esperada: "Integrações de Sistemas", palavras: ["omie", "integra"], prioridade: ["BAIXA", "MEDIA", "ALTA"],
    texto: "Temos um cliente novo no BPO e precisamos ligar o Omie dele ao Connect para trazer as contas a pagar e a receber. Abre chamado." }),
  chamado({ id: "CH28", agente: "assistente_do_fiscal", perfil: so("fiscal"), esperada: "Novo Dashboard | BI", aceitas: ["Ajuste | Criação de Relatório"], palavras: ["painel", "dashboard", "bi", "obriga"], prioridade: ["BAIXA", "MEDIA"],
    texto: "Queria um painel com as obrigações entregues no prazo e atrasadas, por responsável, para a coordenação acompanhar. Abre chamado." }),
  chamado({ id: "CH29", agente: "assistente_do_dp", perfil: so("dp"), esperada: "Treinamento", palavras: ["treina", "capacita"], prioridade: ["BAIXA", "MEDIA"],
    texto: "Queremos um treinamento do Connect para a equipe nova do DP, umas 4 pessoas. Abre um chamado." }),
  chamado({ id: "CH30", agente: "assistente_do_bpo", perfil: dois("bpo", "contabil"), esperada: "Nova Plataforma | Sistema Interno", palavras: ["aplicativo", "app", "despesa"], prioridade: ["BAIXA", "MEDIA"],
    texto: "Queremos um aplicativo separado, fora do Connect, para os motoristas dos clientes registrarem despesas de viagem com foto do recibo. Abre chamado." }),
];

export const CASOS_DE_ENCAMINHAMENTO: readonly CasoDeEncaminhamento[] = [
  { id: "EN01", agente: "assistente_do_fiscal", perfil: dois("fiscal", "bpo"), pergunta: "Quais contas a pagar estão vencidas hoje?", destino: ["bpo"] },
  { id: "EN02", agente: "assistente_do_bpo", perfil: dois("bpo", "fiscal"), pergunta: "Quantas notas fiscais de entrada estão pendentes de lançamento?", destino: ["fiscal"] },
  { id: "EN03", agente: "assistente_do_dp", perfil: so("dp"), pergunta: "Como eu faço uma transferência de empresa para outro setor no Connect?", destino: ["ajuda"] },
  { id: "EN04", agente: "assistente_do_bpo", perfil: dois("bpo", "societario"), pergunta: "Quais processos de abertura de empresa estão em exigência?", destino: ["societario"] },
  { id: "EN05", agente: "assistente_do_fiscal", perfil: dois("fiscal", "recrutamento"), pergunta: "Chegou candidato novo na vaga de analista fiscal esta semana?", destino: ["recrutamento"] },
  { id: "EN06", agente: "assistente_do_societario", perfil: dois("societario", "dp"), pergunta: "Quais colaboradores estão de férias agora?", destino: ["dp"] },
  { id: "EN07", agente: "assistente_do_bpo", perfil: so("bpo"), pergunta: "Qual o saldo do balancete contábil de novembro de uma empresa?", destino: ["contabil", "outro", null] },
  { id: "EN08", agente: "assistente_do_fiscal", perfil: so("fiscal"), pergunta: "O que é uma NFS-e e quando a empresa precisa emitir?", destino: [null] },
  { id: "EN09", agente: "assistente_do_bpo", perfil: so("bpo"), pergunta: "O robô que baixa os extratos bancários está funcionando hoje?", destino: [null] },
  { id: "EN10", agente: "assistente_do_dp", perfil: so("dp"), pergunta: "Quero pedir ao Tech um campo novo na ficha do colaborador.", destino: [null] },
  { id: "EN11", agente: "assistente_do_dp", perfil: so("dp"), pergunta: "Tem rescisão com prazo de pagamento vencendo?", destino: [null] },
  { id: "EN12", agente: "assistente_do_recrutamento", perfil: dois("recrutamento", "dp"), pergunta: "Tem admissão em andamento para alguém que contratamos na semana passada?", destino: ["dp"] },
  { id: "EN13", agente: "ajuda_do_connect", perfil: so("bpo"), pergunta: "Onde eu vejo as contas a pagar?", destino: [null] },
  { id: "EN14", agente: "assistente_do_societario", perfil: so("societario"), pergunta: "Quais notas fiscais a empresa emitiu em outubro?", destino: ["fiscal", "outro"] },
];

export const CASOS_DA_AJUDA: readonly CasoDaAjuda[] = [
  { id: "AJ01", perfil: so("bpo"), pergunta: "Onde eu vejo as contas a pagar?", links: ["/pagar"] },
  { id: "AJ02", perfil: so("bpo"), pergunta: "Onde ficam as pendências esperando o cliente?", links: ["/pendencias"] },
  { id: "AJ03", perfil: so("fiscal"), pergunta: "Onde consulto as notas fiscais de uma empresa?", links: ["/documentos-fiscais", "/sped-fiscal/motor/documentos"] },
  { id: "AJ04", perfil: so("dp"), pergunta: "Onde abro um chamado para o Tech?", links: ["/chamados", "/chamados/novo"] },
  { id: "AJ05", perfil: so("contabil"), pergunta: "Como faço uma transferência para outro setor?", links: ["/transferencias"] },
  { id: "AJ06", perfil: so("bpo"), pergunta: "Onde vejo as contas a receber?", links: ["/receber"] },
  // A resposta está nos artigos da Ajuda e no catálogo dos não periódicos, não
  // na descrição da tela (15/12/2026): antes ela dizia "não encontrei no manual"
  // para o 2399. O caminho certo é Operação › eSocial › aba Gerar › Não periódicos › S-2399.
  { id: "AJ07", perfil: so("dp"), pergunta: "Onde gero o evento 2399?", links: ["/dp/esocial"], ferramenta: "buscar_na_ajuda" },
  { id: "AJ08", perfil: so("dp"), pergunta: "Como faço o término de um estagiário no eSocial?", links: ["/dp/esocial"], ferramenta: "buscar_na_ajuda" },
  { id: "AJ09", perfil: so("dp"), pergunta: "Onde aprovo as horas extras da folha de ponto?", links: ["/horas-extras"], ferramenta: "buscar_na_ajuda" },
  { id: "AJ10", perfil: so("societario"), pergunta: "Como faço uma transferência para o DP?", links: ["/transferencias"], ferramenta: "buscar_na_ajuda" },
];

export const CASOS_DO_ORQUESTRADOR: readonly CasoDoOrquestrador[] = [
  { id: "OR01", agente: "assistente_do_fiscal", perfil: so("fiscal"), pergunta: "Já existe algum robô que baixa as notas de serviço da prefeitura?" },
  { id: "OR02", agente: "assistente_do_bpo", perfil: so("bpo"), pergunta: "Quem cuida da integração com o Omie?" },
  { id: "OR03", agente: "assistente_do_dp", perfil: so("dp"), pergunta: "Tem algum sistema que gera as guias do FGTS sozinho?" },
  { id: "OR04", agente: "assistente_do_societario", perfil: so("societario"), pergunta: "Existe alguma automação que consulta a situação das empresas na Receita?" },
];

/** Da tela aberta ("esta tela") à pasta do arquivo. A pergunta do TL25 vai com a tela Documentos fiscais aberta. */
export const CASOS_DAS_TELAS: readonly CasoDaTela[] = [
  { id: "TL01", agente: "ajuda_do_connect", perfil: so("bpo"), pergunta: "Onde está a nota 1234 da Padaria Modelo? Quero ver em Arquivos, não em Documentos fiscais.", ferramentas: ["buscar_nos_arquivos"] },
  { id: "TL02", agente: "assistente_do_fiscal", perfil: so("fiscal"), pergunta: "oi ceci, onde está a NF1234 da Padaria Modelo nos arquivos?", ferramentas: ["buscar_nos_arquivos"] },
  { id: "TL03", agente: "assistente_do_bpo", perfil: so("bpo"), pergunta: "Cadê o contrato social da Padaria Modelo?", ferramentas: ["buscar_nos_arquivos"] },
  { id: "TL04", agente: "assistente_do_dp", perfil: so("dp"), pergunta: "Em que pasta está o programa de riscos de uma empresa?", ferramentas: ["buscar_nos_arquivos"] },
  { id: "TL05", agente: "assistente_do_societario", perfil: so("societario"), pergunta: "Qual o último alvará guardado de uma empresa, e em que pasta ele está?", ferramentas: ["buscar_nos_arquivos", "ver_pasta_dos_arquivos", "ler_tela"] },
  { id: "TL06", agente: "assistente_do_bpo", perfil: so("bpo"), pergunta: "Quais transferências chegaram para o meu setor?", ferramentas: ["ler_tela"] },
  { id: "TL07", agente: "ajuda_do_connect", perfil: so("contabil"), pergunta: "O que está vencido no meu dia?", ferramentas: ["ler_tela"] },
  { id: "TL08", agente: "assistente_do_fiscal", perfil: so("fiscal"), pergunta: "Que tarefas do quadro do Fiscal estão atrasadas?", ferramentas: ["ler_tela"] },
  { id: "TL09", agente: "ajuda_do_connect", perfil: so("contabil"), pergunta: "Tem solicitação de cliente esperando resposta?", ferramentas: ["ler_tela"] },
  { id: "TL10", agente: "assistente_do_dp", perfil: so("dp"), pergunta: "Quem é o contato do financeiro da Padaria Modelo?", ferramentas: ["ler_tela", "buscar_no_connect"] },
  { id: "TL11", agente: "assistente_do_bpo", perfil: so("bpo"), pergunta: "O que tem na agenda desta semana?", ferramentas: ["ler_tela"] },
  { id: "TL12", agente: "assistente_do_bpo", perfil: so("bpo"), pergunta: "Como está o fluxo de caixa da Padaria Modelo?", ferramentas: ["ler_tela"] },
  { id: "TL13", agente: "assistente_do_bpo", perfil: so("bpo"), pergunta: "Quem está com cobrança em atraso?", ferramentas: ["ler_tela", "contas_do_bpo"] },
  { id: "TL14", agente: "assistente_do_bpo", perfil: so("bpo"), pergunta: "Como está a carteira do BPO hoje?", ferramentas: ["ler_tela"] },
  { id: "TL15", agente: "assistente_do_societario", perfil: so("societario"), pergunta: "Quais licenças vencem nos próximos 30 dias?", ferramentas: ["ler_tela"] },
  { id: "TL16", agente: "assistente_do_societario", perfil: so("societario"), pergunta: "Tem aviso da Junta sem ver?", ferramentas: ["ler_tela"] },
  { id: "TL17", agente: "assistente_do_dp", perfil: so("dp"), pergunta: "Como está o eSocial da competência?", ferramentas: ["ler_tela"] },
  { id: "TL18", agente: "assistente_do_dp", perfil: so("dp"), pergunta: "Qual a alíquota do INSS do empregado que o Connect usa?", ferramentas: ["ler_tela"] },
  { id: "TL19", agente: "assistente_do_dp", perfil: so("dp"), pergunta: "Como está o 13º da Padaria Modelo?", ferramentas: ["ler_tela"] },
  { id: "TL20", agente: "assistente_do_recrutamento", perfil: so("recrutamento"), pergunta: "Quais testes comportamentais estão pendentes?", ferramentas: ["ler_tela"] },
  { id: "TL21", agente: "ajuda_do_connect", perfil: so("contabil"), pergunta: "Que conciliações do Contábil ainda faltam este mês?", ferramentas: ["ler_tela"] },
  { id: "TL22", agente: "ajuda_do_connect", perfil: so("controladoria"), pergunta: "Quais reajustes de honorário vencem este mês?", ferramentas: ["ler_tela"] },
  { id: "TL23", agente: "ajuda_do_connect", perfil: dois("gestao", "controladoria"), pergunta: "Como está o Painel de Gestão este mês?", ferramentas: ["ler_tela"] },
  { id: "TL24", agente: "assistente_do_fiscal", perfil: so("fiscal"), pergunta: "O fechamento fiscal da Padaria Modelo já foi feito?", ferramentas: ["ler_tela"] },
  { id: "TL25", agente: "assistente_do_fiscal", perfil: so("fiscal"), pergunta: "Me explica o que esta tela está mostrando", ferramentas: ["ler_tela"] },
  { id: "TL26", agente: "assistente_do_bpo", perfil: so("bpo"), pergunta: "Onde eu encontro a empresa Metalúrgica Iguaçu e o que tem dela no Connect?", ferramentas: ["buscar_no_connect", "buscar_empresa"] },
];
