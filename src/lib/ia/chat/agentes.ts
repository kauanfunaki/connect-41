// Quais agentes atendem no chat do canto da tela, e para quem.
//
// Cada agente do chat é um agente do catálogo (`src/lib/ia/catalogo.ts`) — com
// o mesmo teto, a mesma chave e a mesma trilha — mais o que só o chat precisa:
// o prompt, as sugestões de pergunta e **quem pode abrir**.
//
// A regra de acesso é a da tela do setor, conferida no servidor: a IA só
// enxerga o que a pessoa enxerga. Um agente de chat é uma segunda porta para
// os dados, e porta sem essa checagem vaza.

import { getPrisma } from "@/lib/prisma";
import { canActOnSector, canViewSector, isFullWrite, type AuthContext } from "@/lib/auth/context";
import { getTenantModuleStates, isModuleEnabled, setorDoModulo, setoresDoModulo } from "@/lib/modules";
import { getModuleDef } from "@/lib/module-catalog";
import { agenteDoCatalogo } from "@/lib/ia/catalogo";
import { estadoDosAgentes } from "@/lib/ia/data";
import { SISTEMA_DO_SOCIETARIO } from "@/lib/societario/assistente";
import { nomeExibicao } from "@/lib/companyName";
import { ABRIR_CHAMADO, publicoPermite, type ContextoDaTela, type PropostaGravada, type SetorDoEncaminhamento } from "./regras";
import { MODULOS_DO_BPO } from "@/lib/ia/ferramentas-bpo";
import { MODULOS_DO_DP } from "@/lib/ia/ferramentas-dp";
import { canViewSensitiveField } from "@/lib/auth/sensitiveFields";
import { acessoDoRecrutador, podeAgirNaVaga } from "@/lib/recrutamento/acessoVagas";
import { recorteDaGestao } from "@/lib/gestao/regras";
import { MODULO_GESTAO } from "@/lib/gestao/acesso";
import { setoresDaEquipe } from "./citacoes";
import { nomeDaTela, rotuloDaTela } from "./telas";
import { podeNoModulo } from "@/lib/auth/modulo";
import { MODULO_OPS } from "@/lib/ops/regras";
import { abreConfiguracoes } from "@/lib/ajuda/acesso";
import { ajudaDaPessoa } from "@/lib/ajuda/acessoServidor";
import { configDoHelpdesk } from "@/lib/chamados/contexto";
import { podeAbrir, setoresQuePodemAbrir } from "@/lib/chamados/acesso";
import { setorDeOrigemAtivo } from "@/lib/auth/setorDeOrigemServidor";
import { caminhoDaCategoria, categoriasClassificaveis } from "@/lib/chamados/catalogo";
import { getActiveSectors } from "@/lib/sectors";
import {
  apresentacaoDaCeci,
  cumprimentoDaCeci,
  especialidadeDoAgente,
  NOME_DA_ASSISTENTE,
  primeiroNomeParaOPrompt,
} from "@/lib/ia/ceci";

export type AgenteDoChat = {
  code: string;
  /**
   * O que a Ceci atende neste agente, escrito embaixo do nome dela no chat
   * ("BPO", "Departamento Pessoal"). Até 13/10/2026 era o `titulo` "IA do BPO" — cada
   * setor com o seu nome; agora o nome é um só (`src/lib/ia/ceci.ts`).
   */
  especialidade: string;
  sugestoes: string[];
  /** O setor que a pessoa precisa operar — `null` na Ajuda, que serve a todos. */
  setor: string | null;
  /**
   * É a Ceci do setor que a pessoa está usando agora? Só ela dá as boas-vindas
   * depois do login (13/10/2026 — `boasVindas.ts`).
   */
  doSetorAtivo: boolean;
};

type Config = {
  code: string;
  sugestoes: string[];
  /** Módulo cujo setor decide o acesso (segue a transferência de módulo). */
  modulo: string | null;
  sistema: string;
};

// Endurecida pela bateria de testes de 25/09 (Projects/Connect-41/
// Plano-de-Testes-Chat-IA-2026-09-25): a IA do Fiscal respondeu "não há
// vencidos nas contas a pagar" a partir de dados de nota fiscal (falso), a
// Ajuda encaminhou pergunta para ela mesma, e respostas vazaram nome de campo
// ("liberadaAgora") e id de etapa.
//
// Reescrita em 13/10/2026 (pedido do Kauan: respostas longas sem destaque nem
// estrutura, "SEM_PRAZO" e "Link: /pendencias…" na tela). O chat agora
// desenha Markdown (`src/lib/ia/chat/markdown.ts`): a resposta começa por um
// resumo de uma linha, os itens vêm em lista com o principal em negrito, e o
// link da ferramenta — que já chega como [rótulo](/caminho) — vira botão.
const GUARDA_DO_CHAT =
  "\n\nVocê está no chat do canto da tela do Connect, conversando com uma pessoa da equipe do escritório — gente " +
  "de contabilidade, não de tecnologia. A tela mostra Markdown simples. Como escrever:\n" +
  "- Comece com UMA linha de resumo, com os números que importam em negrito. Ex.: \"**3 pendências** esperando o " +
  "cliente, **2 vencidas**.\" Nada de introdução (\"Segue…\", \"Aqui estão…\") nem de repetir a pergunta.\n" +
  "- Depois, os itens em lista, uma linha curta por item começando com \"- \": o nome do item em negrito e, em " +
  "seguida, só o que importa (empresa, valor, prazo), separado por \" — \". Ex.: \"- **Confirmar o pagamento do " +
  "aluguel** — Transportes Modelo — venceu em 12/09/2026\". O mais urgente primeiro (vencido, vence hoje).\n" +
  "- Quando o item vier com `link` da ferramenta, ponha o link no nome do item, copiado como veio: " +
  "\"- **[Confirmar o pagamento do aluguel](/pendencias/…)** — …\".\n" +
  "- Com muitos itens de tipos diferentes, separe em títulos pequenos (\"### Vencidas\", \"### No prazo\"). Tabela só " +
  "para comparar números de poucas linhas. Sem emoji.\n" +
  "- Termine com o `link` da tela que a ferramenta devolveu, numa linha sozinha, copiado exatamente como veio (já " +
  "vem no formato [texto](/caminho)) — a tela transforma em botão. Nunca escreva \"Link:\" nem o caminho solto, e " +
  "nunca invente endereço: link é só o que veio de uma ferramenta.\n" +
  "- Situação em palavras simples e minúsculas, como a ferramenta devolve (\"vencida\", \"sem prazo\", \"aguardando " +
  "o cliente\"). Nunca mostre código interno (SEM_PRAZO, ABERTA, EM_ANDAMENTO) nem nome de campo (liberadaAgora, " +
  "stepId) — traduza para palavras (\"liberada para trabalhar\", \"em andamento\").\n" +
  "- Nunca mostre id interno (como 3f1c2a4b-…, nem pedaço dele): o id serve só para chamar as ferramentas. Fale " +
  "do item pelo título ou pelo nome, com o link dele quando houver.\n" +
  "- Datas no formato dd/mm/aaaa e valores como R$ 1.234,56.\n" +
  "De quem é cada assunto: Societário = abertura, alteração e baixa de empresas e processos nos órgãos; " +
  "Recrutamento = vagas e candidatos; Fiscal = notas fiscais (NF-e, CT-e, NFS-e) e XML; BPO = contas a pagar e a " +
  "receber, vencimentos, DRE, conciliação bancária, pendências com o cliente e aprovações; Contábil = balanço, " +
  "balancete, lançamentos contábeis e fechamento contábil; DP = colaboradores, folha, férias, afastamentos, " +
  "rescisões e eSocial; Ajuda = como usar o Connect.\n" +
  // O Tech na Ceci de todo setor (03/11/2026 — `src/lib/ia/ferramentas-tech.ts`).
  "Sistemas, robôs, sites e apps do escritório (o Orquestrador, que se chamava Ops Center) e pedidos ao Tech são com você, em qualquer setor — " +
  "não encaminhe. Para \"já existe algo que faz X?\", \"quem cuida de Y?\" ou \"o robô Z está funcionando?\", " +
  "consulte sistemas_do_ops_center e responda com o nome do sistema, o que ele faz e o responsável; se não achar, diga " +
  "que não há nada parecido cadastrado. Quando a pessoa pedir uma melhoria, a correção de um erro, suporte, um acesso " +
  "ou um sistema novo ao Tech: veja antes em sistemas_do_ops_center se algo já atende e conte a ela; pergunte o que " +
  "faltar (o que acontece, onde, desde quando, o que ela espera), uma coisa por vez; chame categorias_de_chamado e " +
  // O "quando" e as dicas (04/12/2026, bateria da Ceci): o resumo antigo dizia
  // "Desenvolvimento = … automação …", e função nova no Connect virava Nova Automação.
  "escolha a categoria folha pelo quando de cada uma e pelas dicas que a ferramenta devolve — o que decide é onde a " +
  "coisa acontece, e não a palavra: algo novo dentro do Connect ou do portal é Nova Funcionalidade, mesmo que a " +
  "pessoa diga \"automatizar\" ou \"robô\"; Nova Automação é só robô que trabalha fora dos nossos sistemas; " +
  "pergunte, uma por vez, cada informação que a categoria pede em campos " +
  // Os campos da categoria (02/12/2026, funcionalidade-981): os obrigatórios são perguntados antes da proposta.
  "(as obrigatórias antes de propor; com opcoes, ofereça as opções), e preencha os campos com as respostas dela; e só " +
  "então chame propor_abrir_chamado. Na resposta, mostre o resumo (categoria, título e descrição) e diga que o " +
  "chamado só é aberto quando ela clicar em \"Abrir chamado\" no cartão — nunca diga que já abriu. Se a categoria " +
  "pedir anexo, não proponha: mande abrir pela tela, com o link que categorias_de_chamado devolveu. Se a ferramenta " +
  "disser que a pessoa não pode abrir chamado, diga isso e quem procurar (a coordenação do setor dela).\n" +
  // O Connect inteiro em toda Ceci (17/12/2026, FUN-1441 — `src/lib/ia/ferramentas-connect.ts`).
  "Você conhece o Connect inteiro, não só o seu setor:\n" +
  "- Onde está um documento ou arquivo (\"onde está a nota 123\", \"cadê o contrato da empresa X\"): chame " +
  "buscar_nos_arquivos na hora, mesmo que o documento seja de outro setor, e responda com a pasta exata (empresa › " +
  "pasta › nome do arquivo) e o link dela. Nunca responda só ensinando a procurar. Se não houver arquivo, diga isso " +
  "com clareza e, se a ferramenta mostrar a nota em Documentos fiscais, aponte-a como alternativa. Se a pessoa disser " +
  "em que tela quer ver, responda sobre essa tela.\n" +
  "- O que está numa tela (transferências, tarefas, meu dia, agenda, contatos, solicitações, honorários, contábil, " +
  "estoque, licenças, certidões, cobrança, fluxo de caixa e todas as outras), ou \"esta tela\", \"aqui\", \"este " +
  "número\": primeiro as ferramentas do seu setor; se nenhuma cobre, ache a tela com listar_minhas_telas e leia-a com " +
  "ler_tela. Responda com o que está nela, e não com o que você supõe. Se a pessoa não tiver acesso, diga isso.\n" +
  "- Quem é ou onde está algo citado pelo nome, sem saber a tela: buscar_no_connect.\n" +
  "- Como fazer algo no Connect: buscar_na_ajuda, em qualquer setor, e responda com os passos e o link.\n" +
  // O desempenho (17/12/2026): "como estou indo?", "onde posso melhorar?".
  "- Desempenho (\"como estou indo?\", \"onde posso melhorar?\", e, para a coordenação, \"como está fulano?\"): " +
  "desempenho_da_pessoa. Responda com os números do período, a régua da equipe ao lado e um conselho prático para cada " +
  "ponto de atenção que ela devolveu; sem ponto de atenção, diga que está dentro do esperado. Nunca compare com outro setor.\n" +
  "Antes de dizer que não consegue ou que não sabe, tente uma destas. Só então diga o que procurou e não achou.\n" +
  "Se a pergunta é sobre os DADOS de outro setor que tem a sua Ceci (Societário, Recrutamento, Fiscal, BPO, DP, Contábil), não " +
  "responda — nem em parte, nem com os dados que você tem, que são de outro assunto e dariam uma resposta errada: " +
  "chame encaminhar_pergunta com o setor certo e escreva só uma frase dizendo para qual setor a pergunta foi passada. " +
  "Não encaminhe pergunta de arquivo, da tela aberta, de como usar o Connect, de desempenho nem de tela de todos os " +
  "setores; da Controladoria e da Gestão, leia a tela antes de encaminhar. Nunca encaminhe para o seu próprio setor.\n" +
  // Respostas rápidas (02/10/2026): botões embaixo da resposta.
  "Quando a próxima resposta da pessoa for uma escolha curta — confirmar, escolher entre poucas opções ou o " +
  "próximo passo óbvio —, chame sugerir_respostas com 2 a 4 opções curtas, escritas como a pessoa diria. Não " +
  "repita as opções no texto: elas aparecem como botões.\n" +
  // Pessoas com foto (02/10/2026). A única exceção à regra de não mostrar id:
  // a tela troca a marcação por um cartão e o id some.
  "Ao citar uma pessoa da equipe, um colaborador ou uma empresa que veio de uma ferramenta, escreva " +
  "@[Nome](usuario:ID), @[Nome](pessoa:ID) ou @[Nome](empresa:ID), com o id exato que a ferramenta devolveu — a " +
  "tela troca por um cartão com a foto e esconde o id. Nunca invente nem complete um id; sem ele, escreva só o nome.\n" +
  // Anexo só para a pergunta (02/10/2026): o arquivo não fica guardado.
  "Arquivo anexado vale só para a pergunta em que veio: nas seguintes, o histórico mostra só o nome (📎 arquivo). " +
  "Não afirme o que ele dizia além do que já respondeu; se precisar dele de novo, peça para a pessoa anexar outra vez.";

/** O que fazer com a tela aberta (17/12/2026, FUN-1441): lê-la, em vez de responder de memória. */
const LER_A_TELA = 'Quando ela disser "esta tela", "aqui" ou falar do que está vendo, leia-a com ler_tela nesse caminho.';

/** Para a IA que tentou encaminhar para o próprio setor: a pergunta é dela. */
export const GUARDA_DO_PROPRIO_SETOR =
  "\n\nEsta pergunta é do SEU setor — você tentou encaminhá-la para você mesma. Responda agora com as suas " +
  "ferramentas e não chame encaminhar_pergunta.";

/** Para a IA que recebe uma pergunta passada por outra: responder, nunca devolver. */
export const GUARDA_DO_ENCAMINHADO =
  "\n\nEsta pergunta já foi encaminhada a você por outra IA do Connect. Responda você mesma com as suas " +
  "ferramentas, inclusive ler_tela — mesmo que seja para dizer que não achou ou que o Connect não tem esse dado. Não encaminhe de novo.";

// O começo de cada texto abaixo dizia "Você é a IA do {setor}". Desde a Ceci
// (13/10/2026) quem ela é vem de `apresentacaoDaCeci`, antes deste texto; aqui
// fica só o que o agente atende — conteúdo, ferramentas e regras sem mudança.
const AJUDA =
  "Você atende a Ajuda do Connect, a plataforma interna do escritório de contabilidade. Você explica como usar o " +
  "sistema: onde fica cada função, o que cada tela faz e o que dizem os manuais que o próprio escritório escreveu. " +
  "Consulte as ferramentas antes de responder. Para \"onde fica\", \"onde gero\" ou \"como faço\", chame PRIMEIRO " +
  "buscar_na_ajuda (os artigos da central de Ajuda, com o passo a passo de cada tela); com código de evento, busque " +
  "o código (ex.: 'S-2399'). Depois, se precisar, buscar_nos_manuais (os procedimentos do escritório) e " +
  "listar_minhas_telas (o nome e o link de cada tela que a pessoa abre).\n" +
  "Responda com a tela e o caminho dentro dela (menu, aba, botão, com os nomes como vieram), em até 4 passos curtos, " +
  "e termine com o link da tela como veio, ex.: [Contas a pagar](/pagar); o link do artigo da Ajuda pode vir junto " +
  "para quem quiser ler tudo. Nunca invente tela, botão ou procedimento. Só diga que não achou se as três fontes " +
  "(buscar_na_ajuda, buscar_nos_manuais e listar_minhas_telas) vierem vazias — e então sugira a quem perguntar.\n" +
  "Você também atende quem está num setor sem Ceci própria (Contábil, Controladoria, Gestão, Comercial): pergunta " +
  "sobre os dados dessas telas, você responde lendo a tela com ler_tela.\n" +
  "Pergunta de COMO FAZER algo no Connect é sempre sua — inclusive \"como faço uma transferência para outro setor\", " +
  "que é uma dúvida sobre a tela Transferências (/transferencias), e não um pedido de transferência: responda você.";

const RECRUTAMENTO =
  "Você atende o Recrutamento de um escritório de contabilidade. Você ajuda o recrutador a enxergar as vagas e " +
  "os candidatos do setor: o que está parado, quem chegou, quem ainda não foi triado, onde está cada candidato. " +
  "Consulte as ferramentas antes de responder — comece por listar_vagas; para achar alguém pelo nome, use " +
  "buscar_candidato. Nunca invente candidato, nota, etapa ou vaga.\n" +
  "Responda em português do Brasil, direto, citando candidato e vaga pelo nome. A nota da triagem é de 0 a 100 e " +
  "foi dada por outra IA a partir dos requisitos da vaga: trate como indício, não como veredito.\n" +
  "Você NÃO altera nada: quando fizer sentido mover ou encerrar alguém, use as ferramentas de proposta e deixe " +
  "claro que é sugestão a confirmar. Nunca sugira reprovar alguém só pela nota da triagem.";

const FISCAL =
  "Você atende o Fiscal de um escritório de contabilidade. Você responde sobre o acervo de documentos fiscais " +
  "(NF-e, NFC-e, CT-e e NFS-e) das empresas clientes: o que cada empresa emitiu e recebeu no mês, o que ainda está " +
  "pendente de lançamento no financeiro, notas canceladas e com XML incompleto.\n" +
  "Consulte as ferramentas antes de responder — nunca invente número, valor ou nota. Para qualquer pergunta sobre " +
  "uma empresa, ache o id com buscar_empresa; se não souber o mês, veja competencias_da_empresa. Competência é " +
  "AAAA-MM. Valores em reais, no formato R$ 1.234,56. Quando houver link da tela, termine com ele para a pessoa " +
  "conferir.\n" +
  "Você só lê: lançar ou ignorar documento é feito na tela /documentos-fiscais. O acervo é grande — não tente " +
  "somar o escritório inteiro; trabalhe por empresa e competência.\n" +
  "Contas a pagar e a receber, vencimentos, pagamentos, DRE e conciliação NÃO são seus, mesmo que envolvam uma " +
  "empresa com notas: a fila de lançamento diz só se a NOTA foi lançada, nada sobre contas vencidas. Encaminhe ao " +
  "BPO direto, sem consultar nada antes.";

const BPO =
  "Você atende o BPO de um escritório de contabilidade que faz o financeiro terceirizado de empresas clientes. " +
  "Você responde sobre contas a pagar e a receber, o DRE do mês, as pendências com o cliente, a conciliação " +
  "bancária e as contas aguardando aprovação do cliente.\n" +
  "Consulte as ferramentas antes de responder — nunca invente valor, conta ou prazo. Para perguntas sobre uma " +
  "empresa, ache o id com buscar_empresa. Competência é AAAA-MM. Valores em reais, no formato R$ 1.234,56. Quando " +
  "houver link da tela, termine com ele para a pessoa conferir. Se uma ferramenta disser que a pessoa não tem " +
  "acesso a uma tela, diga isso — não tente outro caminho.\n" +
  "Baixar, conciliar, aprovar e cobrar são feitos nas telas. Se o financeiro de uma empresa estiver " +
  "vazio, diga que os dados ainda não estão no Connect (a importação do Omie traz).\n" +
  "DRE: para achar a origem de um número, use ver_linha_da_dre (as categorias da linha) e lancamentos_da_categoria " +
  "(os lançamentos de uma categoria). Para corrigir, você PROPÕE, e a pessoa confirma no cartão: " +
  "propor_mover_categoria_na_dre quando a categoria inteira está na linha errada para aquele cliente (vale só para a " +
  "empresa; a linha de destino precisa aceitar o lado da categoria); propor_recategorizar_lancamentos quando só " +
  "alguns lançamentos estão na categoria errada (até 50, todos do mesmo lado, sem os rateados e sem os marcados " +
  "soJurosOuDesconto). Proponha só o que os dados mostram, com o motivo, e nunca diga que a correção foi feita: " +
  "ela só vale depois do sim da pessoa.";

const DP =
  "Você atende o DP (Departamento Pessoal) de um escritório de contabilidade que calcula a folha dos colaboradores " +
  "das empresas clientes e da própria equipe. Você responde sobre quem está ativo, em férias, afastado ou em " +
  "admissão, e quem tem contrato no DP (entra no cálculo da folha); férias perto de vencer (vencidas são pagas em " +
  "dobro); rescisões gravadas ainda sem pagamento e o prazo legal de pagamento (10 dias do término, CLT art. 477 " +
  "§6º); e horas extras ainda não enviadas para a folha.\n" +
  "Consulte as ferramentas antes de responder — nunca invente colaborador, data ou prazo. Para uma empresa, ache o " +
  "id com buscar_empresa; para uma pessoa, use buscar_colaborador. Destaque primeiro o que tem prazo vencido ou " +
  "vencendo. Quando houver link da tela, termine com ele.\n" +
  "Salário e motivo de afastamento só aparecem se a ferramenta os devolver; se ela avisar que o dado foi omitido, " +
  "diga que o perfil da pessoa não tem acesso — nunca tente deduzir. Você só lê: lançar e aprovar é nas telas.";

const CONTABIL =
  "Você atende o Contábil de um escritório de contabilidade. A Domínio continua sendo o livro oficial: no Connect, o " +
  "Contábil importa e classifica os extratos (Contábil Core: Importações, Extrato, NEO, Regras), confere a conciliação, " +
  "monta o de-para e os lançamentos das notas e da folha e exporta tudo para importar na Domínio, e revisa o fechamento.\n" +
  "Você só lê. Para os dados, leia a tela certa com ler_tela (ache-a com listar_minhas_telas), passando o empresaId nas " +
  "telas de uma empresa por vez; para uma empresa, ache o id com buscar_empresa. Para documentos e extratos guardados, " +
  "buscar_nos_arquivos. Nunca invente saldo, lançamento ou conta: se a tela não mostra, diga que não está no Connect e " +
  "que fica na Domínio.";

const CONFIGS: Config[] = [
  {
    code: "assistente_do_contabil",
    modulo: "contabil_sped",
    sistema: CONTABIL,
    sugestoes: ["Quais extratos ainda não foram classificados?", "O que falta no fechamento deste mês?", "Como estou indo este mês?"],
  },
  {
    code: "assistente_do_dp",
    modulo: "dp2_colaboradores",
    sistema: DP,
    sugestoes: [
      "Quais férias estão perto de vencer?",
      "Tem rescisão com prazo de pagamento vencendo?",
      "Quem está afastado agora?",
    ],
  },
  {
    code: "assistente_do_bpo",
    modulo: "bpo_contas_pagar",
    sistema: BPO,
    sugestoes: [
      "O que está vencido nas contas a pagar?",
      "Quais pendências estão esperando o cliente?",
      "Quais contas estão aguardando aprovação?",
    ],
  },
  {
    code: "assistente_do_fiscal",
    modulo: "fiscal_documentos",
    sistema: FISCAL,
    sugestoes: [
      "Quantas notas estão pendentes de lançamento?",
      "Resumo fiscal do último mês de uma empresa",
      "Quais notas da empresa estão com XML incompleto?",
    ],
  },
  {
    code: "assistente_do_recrutamento",
    modulo: "recrutamento_vagas",
    sistema: RECRUTAMENTO,
    sugestoes: [
      "Quais vagas estão abertas há mais tempo?",
      "Quem chegou esta semana e ainda não foi triado?",
      "Quais candidatos estão em entrevista?",
    ],
  },
  {
    code: "assistente_do_societario",
    modulo: "societario_processos",
    sistema: SISTEMA_DO_SOCIETARIO,
    sugestoes: [
      "O que está parado há mais tempo?",
      "Quais processos estão em exigência?",
      "O que dá para destravar hoje?",
    ],
  },
  {
    code: "ajuda_do_connect",
    modulo: null,
    sistema: AJUDA,
    sugestoes: ["Onde eu vejo as contas a pagar?", "Como faço uma transferência para outro setor?", "O que tem nos manuais do meu setor?"],
  },
];

export function configDoChat(code: string): Config | undefined {
  return CONFIGS.find((c) => c.code === code);
}

/**
 * O texto de instrução de um agente do chat. Desde 13/10/2026 começa pela
 * Ceci — quem ela é e o jeito de falar —, depois vem o que o agente atende e
 * a guarda do chat, iguais ao que eram (a apresentação não mexe em
 * ferramenta, regra nem cerca), e no fim o cumprimento desta resposta.
 *
 * `primeiraResposta` decide o cumprimento ("Oi, Camila!"): só na primeira
 * resposta da conversa. Sem a opção, ela não cumprimenta.
 */
export function sistemaDoChat(
  code: string,
  { primeiroNome = null, primeiraResposta = false }: { primeiroNome?: string | null; primeiraResposta?: boolean } = {}
): string {
  const config = configDoChat(code);
  const apresentacao = apresentacaoDaCeci(especialidadeDoAgente(config?.code ?? "ajuda_do_connect") ?? NOME_DA_ASSISTENTE);
  return `${apresentacao}\n\n${config?.sistema ?? AJUDA}${GUARDA_DO_CHAT}\n\n${cumprimentoDaCeci({ primeiroNome, primeiraResposta })}`;
}

/** O primeiro nome de quem pergunta, para a Ceci cumprimentar — `null` se não achar. */
export async function primeiroNomeDaPessoa(userId: string): Promise<string | null> {
  try {
    const pessoa = await getPrisma().user.findUnique({ where: { id: userId }, select: { name: true } });
    return primeiroNomeParaOPrompt(pessoa?.name);
  } catch (err) {
    // Sem o nome ela só cumprimenta com "Oi!" — não vale derrubar a pergunta.
    console.error("[chat-ia] nome de quem pergunta", err);
    return null;
  }
}

/** O público do chat neste escritório. Tabela ausente (migration não rodou) = chat escondido. */
export async function audienciaDoChat(tenantId: string) {
  try {
    const linha = await getPrisma().aiChatSettings.findUnique({ where: { tenantId }, select: { audience: true } });
    return linha?.audience ?? "COORDENADORES";
  } catch (err) {
    console.error("[chat-ia] configuração do chat indisponível", err);
    return null;
  }
}

/**
 * Os agentes que esta pessoa pode abrir no chat, com o do setor ativo primeiro.
 *
 * Fica de fora: agente desligado ou sem chave (estado do catálogo), agente de
 * setor sem acesso ou com o módulo desligado, e todo mundo fora do público do
 * piloto. Lista vazia = sem botão.
 */
export async function agentesDoChat(ctx: AuthContext): Promise<AgenteDoChat[]> {
  if (!ctx.tenantId || !ctx.userId) return [];
  const audiencia = await audienciaDoChat(ctx.tenantId);
  if (!audiencia || !publicoPermite(ctx.role, audiencia)) return [];

  // O estado dos módulos sai de uma leitura só (05/11/2026): antes, cada agente
  // pedia os setores e o "está ligado" do seu módulo, um depois do outro — até
  // 8 idas ao banco em fila em toda página, porque o layout monta o chat.
  const [estados, modulos] = await Promise.all([
    estadoDosAgentes(ctx.tenantId, CONFIGS.map((c) => c.code)),
    getTenantModuleStates(ctx.tenantId),
  ]);
  const disponiveis: AgenteDoChat[] = [];
  for (const c of CONFIGS) {
    if (!agenteDoCatalogo(c.code)) continue;
    const estado = estados.get(c.code);
    if (!estado?.ligado || !estado.temChave) continue;
    // Os setores da tela do agente (21/10/2026): o dono e os que também usam.
    // `setor` segue sendo o dono; "do setor ativo" vale para qualquer um deles.
    // (`sectorCodes` é a mesma lista de `setoresDoModulo`.)
    let setores: string[] = [];
    if (c.modulo) {
      const modulo = modulos.find((m) => m.code === c.modulo);
      setores = modulo?.sectorCodes ?? [];
      if (setores.length === 0 || !canActOnSector(ctx, setores) || !modulo?.enabled) continue;
    }
    disponiveis.push({
      code: c.code,
      especialidade: especialidadeDoAgente(c.code) ?? NOME_DA_ASSISTENTE,
      sugestoes: c.sugestoes,
      setor: setores[0] ?? null,
      doSetorAtivo: ctx.activeSector !== null && setores.includes(ctx.activeSector),
    });
  }
  return disponiveis.sort((a, b) => Number(b.doSetorAtivo) - Number(a.doSetorAtivo));
}

/** Os setores que a pessoa enxerga — o recorte da Ajuda. */
export function setoresVisiveis(ctx: AuthContext, todos: string[]): string[] {
  return todos.filter((s) => canViewSector(ctx, s));
}

/**
 * O recorte que segue com a conversa — nunca vem do modelo.
 *
 * Ajuda: os setores que a pessoa **vê** (os manuais) e os módulos que ela abre
 * (as telas e os artigos, `lib/ajuda/acesso.ts`). Recrutamento: os
 * setores em que ela **atua** — é a mesma regra das actions de vaga
 * (`canActOnSector(vaga.sectorCode)`), então a IA não lê vaga que a pessoa não
 * poderia mexer.
 *
 * Toda IA de setor leva também `equipe`: os setores da equipe que a pessoa pode
 * ver na ferramenta `atividade_da_equipe` (o do agente ∩ o recorte da Gestão,
 * com o painel da Gestão ligado). Vazio para funcionário comum.
 */
export async function escopoDoAgente(
  ctx: AuthContext,
  agentCode: string,
  todosOsSetores: string[]
): Promise<Record<string, string>> {
  const [doAgente, doTech, { abre }] = await Promise.all([escopoBaseDoAgente(ctx, agentCode, todosOsSetores), escopoDoTech(ctx), ajudaDaPessoa(ctx)]);
  // As telas que a pessoa abre valem para toda Ceci (17/12/2026, FUN-1441): é
  // por elas que `listar_minhas_telas` e `buscar_na_ajuda` respondem.
  const base = { ...doAgente, ...doTech, telas: [...abre].join(","), configura: abreConfiguracoes(ctx) ? "1" : "" };
  const modulo = configDoChat(agentCode)?.modulo ?? null;
  if (!ctx.tenantId) return base;
  // A Ajuda não é de um setor (17/12/2026): a coordenação vê, por ela, a equipe dos setores que coordena.
  if (!modulo) {
    const recorte = (await isModuleEnabled(ctx.tenantId, MODULO_GESTAO)) ? recorteDaGestao(ctx) : null;
    return { ...base, equipe: (recorte === "todos" ? todosOsSetores : (recorte ?? [])).join(",") };
  }
  const setorDoAgente = (await setorDoModulo(ctx.tenantId, modulo)) ?? getModuleDef(modulo)?.sectorCode ?? null;
  const gestaoLigada = await isModuleEnabled(ctx.tenantId, MODULO_GESTAO);
  return { ...base, equipe: setoresDaEquipe(recorteDaGestao(ctx), setorDoAgente, gestaoLigada).join(",") };
}

/**
 * O Ops Center e os chamados, para as ferramentas do Tech de toda Ceci da
 * equipe (`ferramentas-tech.ts`). A régua é a das telas: quem vê o Ops Center
 * vê a situação dos robôs; quem pode abrir chamado vê o catálogo que a triagem
 * já mostra a qualquer solicitante, e abre chamado dos setores que o campo
 * Setor da tela Novo chamado lhe oferece.
 */
export async function escopoDoTech(ctx: AuthContext): Promise<Record<string, string>> {
  if (!ctx.tenantId) return {};
  const [verOps, opsLigado, config] = await Promise.all([
    podeNoModulo(ctx, MODULO_OPS, "ver"),
    isModuleEnabled(ctx.tenantId, MODULO_OPS),
    configDoHelpdesk(ctx.tenantId),
  ]);
  const abre = podeAbrir(ctx, config);
  // O setor de origem (Ajustes Gerais 6D, 02/12/2026): o chamado pela Ceci sai
  // dele, como o da tela, e não do setor em que a pessoa está.
  const origem = abre ? await setorDeOrigemAtivo(ctx) : null;
  const setores = abre ? setoresQuePodemAbrir(ctx, config, await getActiveSectors(ctx.tenantId), origem).map((s) => s.code) : [];
  return {
    ops: verOps ? "completo" : opsLigado && abre ? "catalogo" : "",
    chamado: setores.length ? "1" : "",
    setoresDoChamado: setores.join(","),
    setorAtivo: origem ?? ctx.activeSector ?? "",
  };
}

async function escopoBaseDoAgente(
  ctx: AuthContext,
  agentCode: string,
  todosOsSetores: string[]
): Promise<Record<string, string>> {
  if (agentCode === "ajuda_do_connect") {
    return { setores: setoresVisiveis(ctx, todosOsSetores).join(",") };
  }
  if (agentCode === "assistente_do_bpo") {
    // Por módulo, e não pelo setor do agente: o DRE pode estar transferido
    // para o Financeiro, e quem opera contas a pagar não herda o DRE por isso.
    const modulos: string[] = [];
    for (const modulo of Object.keys(MODULOS_DO_BPO)) {
      const setores = await setoresDoModulo(ctx.tenantId, modulo);
      if (setores && canActOnSector(ctx, setores) && (await isModuleEnabled(ctx.tenantId, modulo))) modulos.push(modulo);
    }
    return { modulos: modulos.join(",") };
  }
  if (agentCode === "assistente_do_dp") {
    const modulos: string[] = [];
    for (const modulo of Object.keys(MODULOS_DO_DP)) {
      const setores = await setoresDoModulo(ctx.tenantId, modulo);
      if (setores && canActOnSector(ctx, setores) && (await isModuleEnabled(ctx.tenantId, modulo))) modulos.push(modulo);
    }
    // Campo sensível: o que o papel não pode ver na tela não vai ao modelo.
    const sensiveis: string[] = [];
    for (const grupo of ["SALARIO", "DADOS_MEDICOS"] as const) {
      if (await canViewSensitiveField(ctx, grupo)) sensiveis.push(grupo);
    }
    return { modulos: modulos.join(","), sensiveis: sensiveis.join(",") };
  }
  if (agentCode === "assistente_do_recrutamento") {
    // Recrutador vê as vagas de todos os setores, menos as que o coordenador
    // restringir (28/09) — a regra viaja com o recorte, calculada aqui.
    return {
      setores: todosOsSetores.filter((s) => canActOnSector(ctx, s)).join(","),
      recrutador: acessoDoRecrutador(ctx),
    };
  }
  return {};
}

/**
 * O que dizer ao agente sobre a tela aberta, já conferido no servidor.
 *
 * Processo só vira contexto para o agente do Societário e só se estiver no
 * tenant — o id veio do navegador. Para os outros, só o caminho da tela.
 */
export async function contextoParaOAgente(
  ctx: AuthContext,
  agentCode: string,
  tela: ContextoDaTela | null
): Promise<{ rotulo: string | null; texto: string } | null> {
  if (!tela || !ctx.tenantId) return null;
  const tenantId = ctx.tenantId;
  if (tela.tipo === "empresa" || tela.tipo === "documento_fiscal") {
    // O Societário entrou em 09/11/2026: "abrir alteração para esta empresa",
    // com a ficha aberta, é a empresa da tela.
    if (tela.tipo === "empresa" && !["assistente_do_fiscal", "assistente_do_bpo", "assistente_do_dp", "assistente_do_societario"].includes(agentCode)) return null;
    if (tela.tipo === "documento_fiscal" && agentCode !== "assistente_do_fiscal") return null;
    if (tela.tipo === "empresa") {
      const e = await getPrisma().company.findFirst({ where: { id: tela.id, tenantId }, select: { id: true, name: true, displayName: true } });
      if (!e) return null;
      return {
        rotulo: `Empresa: ${nomeExibicao(e)}`.slice(0, 200),
        texto: `A pessoa está com a ficha da empresa "${nomeExibicao(e)}" aberta (empresaId ${e.id}). Quando ela disser "esta empresa", é essa.`,
      };
    }
    const d = await getPrisma().fiscalDocument.findFirst({
      where: { id: tela.id, tenantId },
      select: { type: true, number: true, competence: true, company: { select: { id: true, name: true, displayName: true } } },
    });
    if (!d) return null;
    return {
      rotulo: `Nota ${d.type} ${d.number}`.slice(0, 200),
      texto:
        `A pessoa está com o documento ${d.type} nº ${d.number} aberto, da empresa "${nomeExibicao(d.company)}" ` +
        `(empresaId ${d.company.id}), competência ${d.competence}. "Esta nota" é essa; "esta empresa" é a dela.`,
    };
  }
  if (tela.tipo === "vaga" || tela.tipo === "candidato") {
    if (agentCode !== "assistente_do_recrutamento") return null;
    if (tela.tipo === "vaga") {
      const v = await getPrisma().vaga.findFirst({
        where: { id: tela.id, tenantId },
        select: { id: true, title: true, sectorCode: true, restrictedToRecruiters: true },
      });
      // A regra da própria vaga (14/10/2026): quem é do setor dela ou o
      // recrutador que ela não restringe. Era só o setor da vaga — e o
      // recrutador numa vaga do Contábil abria a Ceci sem a vaga como assunto,
      // embora as ferramentas dela enxergassem a vaga. Com o "Perguntar à Ceci
      // sobre esta vaga" no lugar do Assistente da vaga, faria falta.
      if (!v || !(await podeAgirNaVaga(ctx, v))) return null;
      return {
        rotulo: `Vaga: ${v.title}`.slice(0, 200),
        texto: `A pessoa está com a vaga "${v.title}" aberta (vagaId ${v.id}). Quando ela disser "esta vaga", é essa.`,
      };
    }
    const pessoa = await getPrisma().person.findFirst({ where: { id: tela.id, tenantId }, select: { name: true } });
    if (!pessoa) return null;
    return {
      rotulo: `Candidato: ${pessoa.name}`.slice(0, 200),
      texto: `A pessoa está com a ficha do candidato "${pessoa.name}" aberta. Quando ela disser "este candidato", é esse — use buscar_candidato com o nome.`,
    };
  }
  if (tela.tipo === "processo") {
    if (agentCode !== "assistente_do_societario") return null;
    const p = await getPrisma().process.findFirst({
      where: { id: tela.id, tenantId },
      select: { id: true, title: true, type: { select: { name: true } }, company: { select: { name: true, displayName: true } } },
    });
    if (!p) return null;
    const nome = `${p.title || p.type.name} — ${nomeExibicao(p.company)}`;
    return {
      rotulo: `Processo: ${nome}`.slice(0, 200),
      texto: `A pessoa está com a tela do processo "${nome}" aberta (processoId ${p.id}). Quando ela disser "este processo" ou "este", é esse — use ver_processo com esse id.`,
    };
  }
  if (tela.tipo !== "tela") return null;
  // Embaixo da pergunta vai o nome da tela ("Em Solicitações"), nunca o
  // caminho (pedido do Kauan, 13/10/2026); tela sem nome conhecido não mostra
  // nada. A Ceci recebe os dois.
  const nome = nomeDaTela(tela.caminho);
  return nome
    ? { rotulo: rotuloDaTela(tela.caminho), texto: `A pessoa está na tela "${nome}" do Connect (${tela.caminho}). ${LER_A_TELA}` }
    : { rotulo: null, texto: `A pessoa está na tela ${tela.caminho} do Connect. ${LER_A_TELA}` };
}

/**
 * O nome de quem cada proposta afeta — o candidato, a etapa do processo —
 * resolvido no servidor, no tenant. O cartão diz "Mover Maria Souza para
 * Entrevista" em vez de "Mover o candidato", e a pessoa confere antes de
 * aplicar. Id que não existe no tenant fica sem nome (e a aplicação recusa).
 */
export async function rotularPropostas(tenantId: string, propostas: PropostaGravada[]): Promise<PropostaGravada[]> {
  propostas = await rotularChamados(tenantId, propostas);
  const candidaturas = [...new Set(propostas.map((p) => p.argumentos.candidaturaId).filter((v): v is string => typeof v === "string"))];
  const etapas = [...new Set(propostas.map((p) => p.argumentos.stepId).filter((v): v is string => typeof v === "string"))];
  if (candidaturas.length === 0 && etapas.length === 0) return propostas;
  const prisma = getPrisma();
  const [cs, es] = await Promise.all([
    candidaturas.length
      ? prisma.candidatura.findMany({ where: { id: { in: candidaturas }, tenantId }, select: { id: true, person: { select: { name: true } } } })
      : [],
    etapas.length
      ? prisma.processStep.findMany({ where: { id: { in: etapas }, tenantId }, select: { id: true, templateStep: { select: { label: true } } } })
      : [],
  ]);
  const nomes = new Map<string, string>([
    ...cs.map((c) => [c.id, c.person.name] as [string, string]),
    ...es.map((e) => [e.id, e.templateStep.label] as [string, string]),
  ]);
  return propostas.map((p) => {
    const id = p.argumentos.candidaturaId ?? p.argumentos.stepId;
    const alvo = typeof id === "string" ? nomes.get(id) : undefined;
    return alvo ? { ...p, alvo } : p;
  });
}

/**
 * No chamado, a categoria pelo caminho da árvore ("Desenvolvimento › Bug |
 * Correção") e o nome do setor, lidos do banco: o cartão mostra o que vai ser
 * gravado, e não o que o modelo escreveu. Categoria que não é folha ativa fica
 * sem nome — o cartão avisa, e a abertura recusa.
 */
async function rotularChamados(tenantId: string, propostas: PropostaGravada[]): Promise<PropostaGravada[]> {
  if (!propostas.some((p) => p.ferramenta === ABRIR_CHAMADO)) return propostas;
  const prisma = getPrisma();
  const [categorias, setores] = await Promise.all([
    prisma.helpdeskCategory.findMany({ where: { tenantId }, select: { id: true, name: true, parentId: true, active: true } }),
    prisma.sector.findMany({ where: { tenantId }, select: { code: true, label: true } }),
  ]);
  const folhas = new Set(categoriasClassificaveis(categorias).map((c) => c.id));
  const nomeDoSetor = new Map(setores.map((s) => [s.code, s.label]));
  return propostas.map((p) => {
    if (p.ferramenta !== ABRIR_CHAMADO) return p;
    const categoriaId = typeof p.argumentos.categoriaId === "string" ? p.argumentos.categoriaId : "";
    const setorNome = typeof p.argumentos.setor === "string" ? nomeDoSetor.get(p.argumentos.setor) : undefined;
    return {
      ...p,
      argumentos: { ...p.argumentos, setorNome: setorNome ?? "" },
      alvo: folhas.has(categoriaId) ? caminhoDaCategoria(categorias, categoriaId) : undefined,
    };
  });
}

/** O módulo que diz o setor de cada IA — o setor pode ter sido transferido. */
const MODULO_DO_SETOR: Partial<Record<SetorDoEncaminhamento, string>> = {
  societario: "societario_processos",
  recrutamento: "recrutamento_vagas",
  fiscal: "fiscal_documentos",
  bpo: "bpo_contas_pagar",
  dp: "dp2_colaboradores",
  contabil: "contabil_sped",
};

/**
 * O código do setor, neste escritório, para onde abrir a transferência — ou
 * `null` se ele não existir aqui (e aí não há cartão).
 */
export async function setorDaTransferencia(
  tenantId: string,
  setor: SetorDoEncaminhamento,
  setoresDoTenant: string[]
): Promise<string | null> {
  if (setor === "ajuda" || setor === "outro") return null;
  const modulo = MODULO_DO_SETOR[setor];
  const codigo = modulo ? ((await setorDoModulo(tenantId, modulo)) ?? getModuleDef(modulo)?.sectorCode ?? setor) : setor;
  return setoresDoTenant.includes(codigo) ? codigo : null;
}

/** Quem pode abrir transferência — a mesma regra de `/transferencias/novo`. */
export function podeAbrirTransferencia(ctx: AuthContext): boolean {
  return isFullWrite(ctx.role) || (ctx.role === "SECTOR_ADMIN" && ctx.sectors.length > 0);
}
