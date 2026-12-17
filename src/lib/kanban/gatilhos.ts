// Os gatilhos dos quadros (02/12/2026, funcionalidade-955, escolha P3-B: B; decisão
// 10 dos Ajustes Gerais): qualquer setor liga, num quadro, os eventos que abrem
// tarefa nele — vários por quadro, cada um com a coluna e o responsável. Continua
// a abertura automática da funcionalidade-872 (os processos societários, que
// seguem com a configuração própria e aparecem aqui como gatilho do quadro deles).
//
// O catálogo cresce por grupo de eventos, um PR por grupo (o item no Controle
// interno). O primeiro foi o chamado que chega ao setor; o segundo (02/12/2026),
// a licença e a certidão perto de vencer, do Societário.
//
// Regra pura, sem banco.

import { addDaysToKey } from "@/lib/agenda";

export type EventoDoGatilho = {
  codigo: string;
  /** O módulo de onde o evento vem — o primeiro seletor do painel. */
  modulo: string;
  rotulo: string;
  exemplo: string;
  /** O tipo da origem gravado no disparo: um evento por origem, uma vez só. */
  origemTipo: string;
};

export const EVENTOS_DOS_GATILHOS = [
  {
    codigo: "chamado.no_setor",
    modulo: "Chamados",
    rotulo: "Chamado chegou ao setor",
    exemplo: "Ex.: “Sem acesso ao Domínio”, aberto para o setor",
    origemTipo: "HelpdeskTicket",
  },
  // O 2º grupo (02/12/2026): os vencimentos do Societário. A origem é a licença
  // ou a certidão com a data de vencimento: renovada, ela abre outra tarefa no
  // vencimento seguinte.
  {
    codigo: "licenca.vencendo",
    modulo: "Societário",
    rotulo: "Licença a 30 dias de vencer",
    exemplo: "Ex.: o Alvará de Funcionamento de uma empresa vence daqui a 30 dias",
    origemTipo: "License",
  },
  {
    codigo: "certidao.vencendo",
    modulo: "Societário",
    rotulo: "Certidão a 15 dias de vencer",
    exemplo: "Ex.: a CND Federal de uma empresa vence daqui a 15 dias",
    origemTipo: "Certidao",
  },
  // O 3º grupo (02/12/2026): a solicitação que o cliente abre pelo portal. O
  // assunto leva a solicitação ao setor que atende; o gatilho do quadro do setor
  // abre a tarefa.
  {
    codigo: "solicitacao.no_setor",
    modulo: "Solicitações",
    rotulo: "Solicitação do portal chegou ao setor",
    exemplo: "Ex.: um cliente pediu “Segunda via de guia” pelo portal, num assunto do setor",
    origemTipo: "ServiceRequest",
  },
  // O 4º grupo (02/12/2026): o DP. Rescisão, férias e afastamento não têm setor
  // próprio: valem no quadro de quem ligar o gatilho. Desde 07/12/2026
  // (MIG-1173, etapa 2 do DP único) a origem é o DP que calcula a folha: a
  // rescisão e as férias gravadas e o S-2230 do eSocial do DP.
  {
    codigo: "dp.rescisao",
    modulo: "DP",
    rotulo: "Rescisão registrada",
    exemplo: "Ex.: a rescisão de um colaborador foi gravada em DP › Rescisões",
    origemTipo: "Dp2Rescisao",
  },
  {
    codigo: "dp.ferias",
    modulo: "DP",
    rotulo: "Férias registradas",
    exemplo: "Ex.: as férias de um colaborador foram gravadas em DP › Férias",
    origemTipo: "Dp2Ferias",
  },
  {
    codigo: "dp.afastamento",
    modulo: "DP",
    rotulo: "Afastamento lançado",
    exemplo: "Ex.: o afastamento (S-2230) de um colaborador foi gerado no eSocial do DP",
    origemTipo: "Dp2EventoEsocial",
  },
  // O 5º grupo (02/12/2026): o Recrutamento.
  {
    codigo: "recrutamento.vaga",
    modulo: "Recrutamento",
    rotulo: "Vaga aberta",
    exemplo: "Ex.: uma empresa cliente abriu a vaga de Auxiliar administrativo",
    origemTipo: "Vaga",
  },
  {
    codigo: "recrutamento.candidatura",
    modulo: "Recrutamento",
    rotulo: "Candidatura nova numa vaga",
    exemplo: "Ex.: alguém se candidatou pelo portal de vagas",
    origemTipo: "Candidatura",
  },
  // O 6º grupo (02/12/2026): o Fiscal. A geração do SPED pelo agente que para e
  // pede alguém (o "Precisa de alguém" da fila do robô).
  {
    codigo: "fiscal.sped_precisa_de_gente",
    modulo: "Fiscal",
    rotulo: "SPED parou e precisa de alguém",
    exemplo: "Ex.: a geração da EFD ICMS/IPI de uma empresa parou com um aviso do agente",
    origemTipo: "RobotTask",
  },
  // O 7º grupo (02/12/2026): o Contábil — e todo setor que pede ao cliente pelas
  // pendências. A resposta do cliente volta como tarefa no quadro do setor.
  {
    codigo: "pendencia.respondida",
    modulo: "Pendências",
    rotulo: "Cliente respondeu a pendência",
    exemplo: "Ex.: o cliente mandou o extrato que o setor pediu pelo portal",
    origemTipo: "ClientRequest",
  },
  // O 8º grupo (02/12/2026): o BPO. As contas a pagar vão juntas por empresa e
  // dia de vencimento — uma tarefa por conta encheria o quadro.
  {
    codigo: "bpo.contas_a_vencer",
    modulo: "BPO",
    rotulo: "Contas a pagar a 3 dias de vencer",
    exemplo: "Ex.: 4 contas de uma empresa vencem na sexta",
    origemTipo: "ContasDoDia",
  },
  {
    codigo: "bpo.aprovacao_pedida",
    modulo: "BPO",
    rotulo: "Pagamento mandado para aprovação",
    exemplo: "Ex.: uma conta foi enviada ao cliente para aprovar o pagamento",
    origemTipo: "FinanceApprovalEvent",
  },
  // O 9º grupo (02/12/2026): o Comercial.
  {
    codigo: "comercial.lead",
    modulo: "Comercial",
    rotulo: "Lead novo",
    exemplo: "Ex.: alguém preencheu a ficha de interesse no portal",
    origemTipo: "Lead",
  },
  // O 10º grupo (15/12/2026, FUN-1335, R5): as regras automáticas das pastas
  // dos Arquivos. A origem é o lote enviado junto: um cartão por lote, com os
  // arquivos que precisam de revisão e o motivo de cada um.
  {
    codigo: "arquivos.precisa_de_revisao",
    modulo: "Arquivos",
    rotulo: "Arquivo precisa de revisão (regra da pasta)",
    exemplo: "Ex.: a regra das notas de serviço não achou o valor num PDF enviado",
    origemTipo: "DriveRuleLote",
  },
  // O 11º grupo (17/12/2026, FUN-1425): a transferência entre setores. A origem é
  // a parte do setor: a mesma transferência abre uma tarefa em cada setor que liga.
  {
    codigo: "transferencia.no_setor",
    modulo: "Transferências",
    rotulo: "Transferência chegou ao setor",
    exemplo: "Ex.: o Societário transferiu “Baixa de CNPJ” de uma empresa para o setor",
    origemTipo: "HandoffSector",
  },
] as const satisfies readonly EventoDoGatilho[];

export type CodigoDoEvento = (typeof EVENTOS_DOS_GATILHOS)[number]["codigo"];

export function eventoDoGatilho(codigo: string): EventoDoGatilho | null {
  return EVENTOS_DOS_GATILHOS.find((e) => e.codigo === codigo) ?? null;
}

/**
 * O chamado dispara quando já está com o setor: depois da triagem e da
 * aprovação, e antes de encerrado. O chamado que entra e sai entre duas
 * passadas (resolvido em minutos) não vira tarefa.
 */
export const STATUS_DO_CHAMADO_QUE_DISPARA = ["ABERTO", "NA_FILA", "EM_ANDAMENTO", "AGUARDANDO_USUARIO", "AGUARDANDO_REQUERENTE", "STANDBY"] as const;

/**
 * Com quantos dias de antecedência o vencimento abre a tarefa: a licença no
 * maior marco que ainda dá tempo de renovar (o e-mail diário avisa a 90/60/30),
 * a certidão a 15 dias, como o e-mail (ela vale de 30 a 180 dias).
 */
export const ANTECEDENCIA_DO_VENCIMENTO = { "licenca.vencendo": 30, "certidao.vencendo": 15 } as const;

/** As contas a pagar abrem a tarefa a 3 dias do vencimento (02/12/2026, 8º grupo). */
export const ANTECEDENCIA_DAS_CONTAS = 3;

/** "Pagar 4 contas — Padaria (vencem 05/12/2026)", até 200 caracteres. */
export function tituloDasContasDoDia(quantas: number, empresa: string, venceEm: string): string {
  const [ano, mes, dia] = venceEm.split("-");
  const t = quantas === 1 ? `Pagar 1 conta — ${empresa.trim()} (vence ${dia}/${mes}/${ano})` : `Pagar ${quantas} contas — ${empresa.trim()} (vencem ${dia}/${mes}/${ano})`;
  return t.length > 200 ? `${t.slice(0, 199)}…` : t;
}

/** A origem do vencimento: o documento e a data ("lic-1:2026-12-31"). */
export function origemDoVencimento(id: string, venceEm: string): string {
  return `${id}:${venceEm}`;
}

/**
 * O vencimento abre a tarefa quando entra na antecedência (e ainda não venceu)
 * e entrou depois de o gatilho ser ligado — como no chamado, ligar não despeja
 * no quadro o que já estava perto de vencer. Datas em "AAAA-MM-DD", no dia de
 * Brasília. Um dia sem passada do agendador não perde nada: o que entrou na
 * antecedência continua valendo até vencer.
 */
export function vencimentoDispara(venceEm: string, antecedencia: number, ligadoEm: string, hoje: string): boolean {
  const entrada = addDaysToKey(venceEm, -antecedencia);
  return entrada <= hoje && venceEm >= hoje && entrada >= ligadoEm;
}

/** "Renovar Alvará de Funcionamento — Padaria (vence 31/12/2026)", até 200 caracteres. */
export function tituloDaTarefaDeVencimento(documento: string, empresa: string, venceEm: string): string {
  const [ano, mes, dia] = venceEm.split("-");
  const t = `Renovar ${documento.trim()} — ${empresa.trim()} (vence ${dia}/${mes}/${ano})`;
  return t.length > 200 ? `${t.slice(0, 199)}…` : t;
}

/** "Solicitação nº 12 — Segunda via de guia · Padaria", até 200 caracteres. */
export function tituloDaTarefaDaSolicitacao(numero: number, assunto: string, empresa: string): string {
  const t = `Solicitação nº ${numero} — ${assunto.trim()} · ${empresa.trim()}`;
  return t.length > 200 ? `${t.slice(0, 199)}…` : t;
}

/** "Transferência nº 8 — Baixa de CNPJ · Padaria", até 200 caracteres. */
export function tituloDaTarefaDaTransferencia(numero: number, assunto: string, de: string | null): string {
  const t = `Transferência nº ${numero} — ${assunto.trim()}${de?.trim() ? ` · ${de.trim()}` : ""}`;
  return t.length > 200 ? `${t.slice(0, 199)}…` : t;
}

/** A prioridade da transferência na escala das tarefas (`nivelDaTarefa`: 1 é Alta, 2 é Urgente, e 0 não marca nada). */
export const PRIORIDADE_DA_TRANSFERENCIA: Record<"LOW" | "MEDIUM" | "HIGH" | "URGENT", number> = { LOW: 0, MEDIUM: 0, HIGH: 1, URGENT: 2 };

/** O começo do texto que vai na descrição da tarefa (o pedido inteiro fica na tela de origem). */
export function trechoDoPedido(texto: string, limite = 400): string {
  const t = texto.replace(/\s+/g, " ").trim();
  return t.length > limite ? `${t.slice(0, limite - 1)}…` : t;
}

/** "Rescisão — Ana Souza · Padaria": o que é, a pessoa e, quando houver, a empresa; até 200 caracteres. */
export function tituloDaTarefaDaPessoa(oQue: string, pessoa: string, empresa: string | null): string {
  const t = `${oQue.trim()} — ${pessoa.trim()}${empresa?.trim() ? ` · ${empresa.trim()}` : ""}`;
  return t.length > 200 ? `${t.slice(0, 199)}…` : t;
}

/** O nome do SPED para gente ler, pela obrigação gravada na geração. */
export function rotuloDoSped(obrigacao: string | null | undefined): string {
  if (obrigacao === "icms_ipi") return "EFD ICMS/IPI";
  if (obrigacao === "contribuicoes") return "EFD Contribuições";
  return "SPED";
}

/** "2026-11" → "11/2026". */
export function competenciaLegivel(competencia: string): string {
  const [ano, mes] = competencia.split("-");
  return mes && ano ? `${mes}/${ano}` : competencia;
}

/** Quantas origens uma passada trata por gatilho — o resto fica para a próxima. */
export const LOTE_POR_GATILHO = 100;

export function tituloDaTarefaDoChamado(numero: number, titulo: string): string {
  const t = `Chamado nº ${numero} — ${titulo.trim()}`;
  return t.length > 200 ? `${t.slice(0, 199)}…` : t;
}

export type NovoGatilho = { evento: CodigoDoEvento; stageId: string | null; responsavelId: string | null };

export function lerNovoGatilho(v: unknown): { ok: true; dados: NovoGatilho } | { ok: false; erro: string } {
  const o = (typeof v === "object" && v !== null ? v : {}) as Record<string, unknown>;
  const evento = typeof o.evento === "string" ? eventoDoGatilho(o.evento) : null;
  if (!evento) return { ok: false, erro: "Escolha o evento que abre a tarefa." };
  const texto = (x: unknown) => (typeof x === "string" && x.trim() ? x.trim() : null);
  return { ok: true, dados: { evento: evento.codigo as CodigoDoEvento, stageId: texto(o.stageId), responsavelId: texto(o.responsavelId) } };
}

/** A linha de baixo do gatilho: "Coluna A fazer · Ana Souza". */
export function resumoDoGatilho(coluna: string | null, responsavel: string | null): string {
  return `Coluna ${coluna ?? "da entrada"} · ${responsavel ?? "sem responsável"}`;
}

/** O selo do quadro na lista da esquerda. */
export function seloDosGatilhos(quantos: number): string {
  if (quantos === 0) return "Sem gatilho";
  return quantos === 1 ? "1 gatilho" : `${quantos} gatilhos`;
}
