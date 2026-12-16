// O que cada tipo de notificação é, para o sino e a central (02/10/2026):
// a aba, o ícone, o tom e o título curto.
//
// Abas por NATUREZA, e não por setor (decisão do Kauan em 01/10 — por setor,
// quem tem um setor só veria uma aba só):
// - Para mim: alguém da equipe fez algo para você (transferência, menção…);
// - Clientes: veio de fora (portal, candidato, WhatsApp);
// - Alertas: rotina automática (prazo, vencimento, varredura).
//
// Tipo fora do catálogo cai em Alertas, com o sino: nunca some da lista. O
// desenho está em Projects/Connect-41/Central-de-Notificacoes-2026-10-01 no vault.

export type Aba = "para_mim" | "clientes" | "alertas";
export type AbaOuTodas = Aba | "todas";

export type IconeDaNotificacao =
  | "transferencia"
  | "mencao"
  | "comentario"
  | "agenda"
  | "mensagem"
  | "candidato"
  | "whatsapp"
  | "solicitacao"
  | "aprovado"
  | "recusado"
  | "documento"
  | "prazo"
  | "dinheiro"
  | "processo"
  | "alerta"
  | "sino"
  // Só da tela (05/10/2026): a caixa das arquivadas na central.
  | "arquivo";

export type Tom = "brand" | "info" | "success" | "warning" | "danger" | "neutral";

export type TipoNoCatalogo = {
  aba: Aba;
  icone: IconeDaNotificacao;
  tom: Tom;
  titulo: string;
  /** Tipo que o código não grava mais: segue na lista, mas não entra nas preferências. */
  legado?: true;
};

export const ABAS: { chave: AbaOuTodas; rotulo: string; descricao: string }[] = [
  { chave: "todas", rotulo: "Todas", descricao: "Tudo o que chegou para você." },
  { chave: "para_mim", rotulo: "Para mim", descricao: "Alguém da equipe fez algo para você: transferência, menção, comentário." },
  { chave: "clientes", rotulo: "Clientes", descricao: "Veio de fora: portal do cliente, candidatos e WhatsApp." },
  { chave: "alertas", rotulo: "Alertas", descricao: "Rotina automática: prazos, vencimentos e varreduras." },
];

const p = (icone: IconeDaNotificacao, tom: Tom, titulo: string): TipoNoCatalogo => ({ aba: "para_mim", icone, tom, titulo });
const c = (icone: IconeDaNotificacao, tom: Tom, titulo: string): TipoNoCatalogo => ({ aba: "clientes", icone, tom, titulo });
const a = (icone: IconeDaNotificacao, tom: Tom, titulo: string): TipoNoCatalogo => ({ aba: "alertas", icone, tom, titulo });

export const CATALOGO: Record<string, TipoNoCatalogo> = {
  OPS_AUTOMACAO_ERRO: a("alerta", "danger", "Erro em automação"),
  // O webhook da API desligou (410 ou 3 dias falhando), 08/12/2026, FUN-1218.
  WEBHOOK_DESLIGADO: a("alerta", "danger", "Webhook da API desligado"),
  CHAMADO_ATUALIZADO: p("solicitacao", "info", "Atualização no chamado"),
  CHAMADO_INTERNO: p("comentario", "info", "Atualização interna no chamado"),
  CHAMADO_AGUARDANDO_VOCE: p("solicitacao", "warning", "Chamado aguardando sua resposta"),
  // O resultado da triagem que roda depois do envio (10/11/2026), para quem abriu.
  CHAMADO_TRIADO: p("solicitacao", "info", "Triagem do chamado concluída"),
  CHAMADO_SLA: a("prazo", "warning", "Prazo de chamado vencido"),
  // O teste da entrega (26/11/2026, funcionalidade-853): a vez de quem pediu testar, e o prazo vencido sem retorno.
  CHAMADO_TESTE: p("solicitacao", "warning", "Teste da entrega do chamado"),
  CHAMADO_TESTE_VENCIDO: a("prazo", "warning", "Teste de chamado vencido"),
  // ── Para mim ──
  HANDOFF_RECEIVED: p("transferencia", "brand", "Transferência recebida"),
  HANDOFF_ASSIGNED: p("transferencia", "brand", "Transferência para você"),
  HANDOFF_MENTION: p("mencao", "brand", "Mencionado numa transferência"),
  HANDOFF_SECTOR_DONE: p("aprovado", "success", "Transferência concluída"),
  // A transferência aberta (10/11/2026, pedido do Kauan): o setor devolveu a
  // parte a quem pediu, quem pediu respondeu e reenviou, e o comentário.
  HANDOFF_RETURNED: p("recusado", "danger", "Transferência devolvida"),
  HANDOFF_RESENT: p("transferencia", "brand", "Transferência reenviada"),
  HANDOFF_COMMENT: p("comentario", "info", "Comentário numa transferência"),
  MENTION: p("mencao", "brand", "Você foi mencionado"),
  COMMENT: p("comentario", "info", "Novo comentário"),
  INTERVIEW_SCHEDULED: p("agenda", "info", "Entrevista agendada"),
  SOLICITACAO_ENCAMINHADA: p("solicitacao", "brand", "Solicitação encaminhada"),
  // O "Parabéns" de um colega no Hall ou no ranking da Academia (Fase 2, 11/11/2026).
  ACADEMIA_PARABENS: p("aprovado", "success", "Parabéns de um colega"),

  // ── Clientes ──
  COMPANY_MESSAGE: c("mensagem", "info", "Mensagem do cliente"),
  PROCESS_MESSAGE: c("mensagem", "info", "Mensagem no processo"),
  NEW_APPLICATION: c("candidato", "success", "Nova candidatura"),
  CANDIDATE_UPDATE: c("candidato", "info", "Atualização do candidato"),
  CANDIDATE_DATA_DELETION: c("alerta", "danger", "Pedido de exclusão de dados"),
  ADMISSAO_PREENCHIDA: c("documento", "success", "Admissão preenchida"),
  TESTE_RESPONDIDO: c("documento", "success", "Teste respondido"),
  // O Atendimento, o WhatsApp do escritório (10/11/2026).
  ATENDIMENTO_NOVO: c("whatsapp", "success", "Atendimento novo na triagem"),
  ATENDIMENTO_RESPOSTA: c("whatsapp", "success", "Cliente respondeu"),
  ATENDIMENTO_ENCAMINHADO: p("transferencia", "brand", "Atendimento encaminhado ao seu setor"),
  ATENDIMENTO_TRANSFERIDO: p("transferencia", "brand", "Conversa transferida para você"),
  ATENDIMENTO_PEDIDO: p("transferencia", "warning", "Pedido de encaminhamento"),
  ATENDIMENTO_PEDIDO_DECIDIDO: p("aprovado", "info", "Pedido de encaminhamento decidido"),
  ATENDIMENTO_PEDIDO_ASSUMIR: p("transferencia", "warning", "Pedido para assumir a sua conversa"),
  ATENDIMENTO_PEDIDO_ASSUMIR_DECIDIDO: p("aprovado", "info", "Pedido para assumir decidido"),
  ATENDIMENTO_RETIRADO: p("recusado", "warning", "A triagem tirou você da conversa"),
  WHATSAPP_MESSAGE: c("whatsapp", "success", "WhatsApp: mensagem nova"),
  WHATSAPP_HANDOFF: c("whatsapp", "warning", "WhatsApp: precisa de alguém"),
  SOLICITACAO_NOVA: c("solicitacao", "info", "Nova solicitação"),
  SOLICITACAO_RESPOSTA: c("solicitacao", "info", "Resposta na solicitação"),
  SOLICITACAO_CANCELADA: c("solicitacao", "neutral", "Solicitação cancelada"),
  client_request_answered: c("solicitacao", "success", "Pendência respondida"),
  finance_approval_approved: c("aprovado", "success", "Aprovação concedida"),
  finance_approval_rejected: c("recusado", "danger", "Aprovação recusada"),
  ARQUIVO_DO_CLIENTE: c("documento", "info", "Arquivo enviado pelo cliente"),

  // ── Alertas ──
  VACATION_EXPIRING: a("prazo", "warning", "Férias vencendo"),
  PROBATION_DEADLINE: a("prazo", "warning", "Fim da experiência"),
  EXAM_DUE: a("prazo", "warning", "Exame a vencer"),
  TRAINING_EXPIRING: a("prazo", "warning", "Treinamento a vencer"),
  RESCISAO_PRAZO: a("prazo", "danger", "Prazo de rescisão"),
  DOC_EXPIRING: a("documento", "warning", "Documento a vencer"),
  CERT_EXPIRING: a("documento", "warning", "Certificado a vencer"),
  DRIVE_FILE_EXPIRING: a("documento", "warning", "Arquivo a vencer"),
  // Avisos de vencimento do DP 2 (07/12/2026, funcionalidade-757).
  DP2_AVISO: a("prazo", "warning", "Vencimento no DP"),
  AUTORIZACAO_VALIDAR: a("prazo", "warning", "Autorização de acesso a validar"),
  AUTORIZACAO_VENCENDO: a("documento", "warning", "Autorização de acesso a vencer"),
  GUIA_POR_EMAIL_CONFERIR: a("documento", "warning", "Guia por e-mail a conferir"),
  SERPRO_CONFERENCIA: a("documento", "info", "Conferência no Serpro"),
  // Fase 1 do Integra Contador (20/10/2026).
  SERPRO_CAIXA_POSTAL: a("mensagem", "warning", "Caixa Postal da Receita"),
  SERPRO_SITFIS: a("documento", "info", "Situação fiscal"),
  // Fase 3 (27/10/2026): o certificado e o termo de autorização da conexão.
  SERPRO_VENCIMENTO: a("documento", "warning", "Serpro a vencer"),
  ADMISSAO_STALE: a("alerta", "warning", "Admissão parada"),
  HANDOFF_STALE: a("alerta", "warning", "Transferência parada"),
  FINANCE_CONTAS_DIA: a("dinheiro", "info", "Contas do dia"),
  PENDENCIAS_VENCIDAS: a("prazo", "danger", "Pendências vencidas"),
  ORCAMENTO_ESTOURADO: a("dinheiro", "danger", "Orçamento estourado"),
  // Até 05/10/2026 os dois saíam como GESTAO_ALERTA; separados para dar para
  // desligar o "parado" sem perder o prazo. O antigo fica para as já gravadas.
  GESTAO_PARADO: a("alerta", "warning", "Parado sem movimentação"),
  GESTAO_PRAZO: a("prazo", "warning", "Prazo de card ou processo"),
  GESTAO_ALERTA: { ...a("alerta", "warning", "Alerta da Gestão"), legado: true },
  OBLIGATION_GENERATED: a("documento", "info", "Obrigação gerada"),
  // A obrigação por regime aberta perto da data legal (lote 2, 28/10/2026).
  OBRIGACAO_MULTA: a("prazo", "danger", "Risco de multa na obrigação"),
  PROCESS_AVISO_JUNTA: a("processo", "info", "Aviso da Junta"),
  // O protocolo pendente há N dias no órgão (lote 5, 28/10/2026).
  PROCESS_PROTOCOLO_PARADO: a("prazo", "warning", "Protocolo parado no órgão"),
  AVISO_ORGAO_SEM_PROCESSO: a("processo", "warning", "Aviso sem processo"),
  PROCESS_VARREDURA: a("processo", "info", "Varredura de processos"),
  LICENCA_VARREDURA: a("processo", "info", "Varredura de licenças"),
  // A rotina das certidões achou uma positiva (28/10/2026).
  CERTIDAO_POSITIVA: a("documento", "danger", "Certidão positiva"),
  // A IE mudou de situação: no CICAD (robô do Societário, 30/10/2026) ou no
  // arquivo diário da Receita do PR (16/12/2026, MEL-1371).
  IE_SITUACAO_MUDOU: a("alerta", "danger", "Inscrição estadual mudou"),
  // O resumo da primeira conferência, ou de muitas mudanças num dia só (MEL-1371).
  IE_RESUMO: a("alerta", "warning", "Inscrições estaduais"),
  // O arquivo do dia não mereceu confiança, e nada foi gravado (MEL-1371).
  IE_ARQUIVO_RECUSADO: a("alerta", "warning", "Inscrições estaduais não conferidas"),
  // O robô do Societário parou e chamou quem pediu (30/10/2026).
  ROBO_PRECISA_DE_VOCE: p("processo", "warning", "O robô precisa de você"),
  // O robô parou no "Não sou um robô" e espera alguém marcar pelo Connect (06/11/2026).
  ROBO_CAPTCHA: p("processo", "warning", "O robô parou no captcha"),
  // O envio ao cliente no fim do processo não saiu sozinho, ou saiu sem o
  // e-mail (09/11/2026): sem usuário no portal, checklist em aberto, SMTP.
  PROCESS_ENVIO_AO_CLIENTE: p("processo", "warning", "Envio ao cliente precisa de você"),
  // A geração do SPED pela fila do agente do motor parou e chamou quem pediu (06/11/2026).
  SPED_GERACAO_PARADA: p("processo", "warning", "A geração do SPED parou"),
  // O serviço de backup relatou uma cópia ou um teste que falhou (09/12/2026, FUN-1296): só para o Super Admin.
  BACKUP_FALHOU: a("alerta", "danger", "O backup falhou"),
  SOLICITACAO_PRAZO: a("prazo", "danger", "Prazo da solicitação"),
};

const DESCONHECIDO: TipoNoCatalogo = { aba: "alertas", icone: "sino", tom: "neutral", titulo: "Aviso" };

export function doTipo(type: string): TipoNoCatalogo {
  return CATALOGO[type] ?? DESCONHECIDO;
}

/**
 * Os tipos de uma aba. Alertas é o resto: o que não é das outras duas, inclusive tipo novo.
 *
 * `ocultos` (05/10/2026): os tipos que a pessoa desligou nas preferências —
 * saem da aba deles e de "Todas". Só tipo do catálogo é ocultável (ver
 * `ocultosValidos`), então tipo novo e desconhecido nunca some.
 */
export function filtroDaAba(aba: AbaOuTodas, ocultos: string[] = []): { in: string[] } | { notIn: string[] } | undefined {
  const tipos = (de: Aba) => Object.entries(CATALOGO).filter(([, v]) => v.aba === de).map(([k]) => k);
  if (aba === "todas") return ocultos.length > 0 ? { notIn: ocultos } : undefined;
  if (aba === "alertas") return { notIn: [...tipos("para_mim"), ...tipos("clientes"), ...ocultos] };
  const escondidos = new Set(ocultos);
  return { in: tipos(aba).filter((t) => !escondidos.has(t)) };
}

// ─── Preferências: o que cada aba mostra (05/10/2026) ──────────────────────
//
// Padrão = tudo ligado; a pessoa desliga tipo a tipo. O tipo desligado não
// aparece no sino nem nas abas e não manda push, mas continua gravado — religar
// mostra o histórico — e a tela sempre avisa quantos estão ocultos.

/** Os tipos que a pessoa pode desligar, por aba, na ordem do catálogo. O legado fica fora. */
export function tiposConfiguraveis(): { aba: Aba; rotulo: string; tipos: (TipoNoCatalogo & { tipo: string })[] }[] {
  return ABAS.filter((x): x is (typeof ABAS)[number] & { chave: Aba } => x.chave !== "todas").map((x) => ({
    aba: x.chave,
    rotulo: x.rotulo,
    tipos: Object.entries(CATALOGO)
      .filter(([, v]) => v.aba === x.chave && !v.legado)
      .map(([tipo, v]) => ({ ...v, tipo })),
  }));
}

/** Só tipo do catálogo, sem legado e sem repetição — o que vier de fora disso é ignorado. */
export function ocultosValidos(tipos: unknown): string[] {
  if (!Array.isArray(tipos)) return [];
  const validos = new Set<string>();
  for (const t of tipos) {
    if (typeof t === "string" && CATALOGO[t] && !CATALOGO[t].legado) validos.add(t);
  }
  return [...validos];
}

export function ehAba(v: string | undefined | null): v is AbaOuTodas {
  return v === "todas" || v === "para_mim" || v === "clientes" || v === "alertas";
}
