// Para onde uma notificação leva quando clicada.
//
// Um lugar só: o sino (layout), a página de notificações e o push do navegador
// montavam o mesmo link cada um do seu jeito, e só conheciam empresa e pessoa.
// A conversa do WhatsApp não é nenhuma das duas — vai pelo tipo.

import { enderecoDe, type TelaCurta } from "@/lib/enderecoCurto";

type NotificacaoParaLink = {
  type: string;
  entityType?: string | null;
  entityId?: string | null;
};

/**
 * O aviso aponta para a própria transferência (HANDOFF_RECEIVED, _ASSIGNED,
 * _MENTION, _SECTOR_DONE, _STALE gravados desde 10/11/2026, e _RETURNED,
 * _RESENT e _COMMENT, da transferência aberta): tipo HANDOFF_, o id dela e
 * nenhum `entityType`. O WHATSAPP_HANDOFF não começa com HANDOFF_.
 */
export function ehAvisoDaTransferencia(n: NotificacaoParaLink): boolean {
  return n.type.startsWith("HANDOFF_") && !n.entityType && Boolean(n.entityId);
}

/**
 * `numero`: o número do registro da notificação, quando quem chama já o leu
 * (o chip do sino, 10/11/2026) — o link sai pelo endereço curto. Sem ele, o
 * link fica com o uuid, que abre igual e passa para o curto. Só vale se a tela
 * do número for a mesma do link.
 */
export function linkDaNotificacao(n: NotificacaoParaLink, numero?: { tela: TelaCurta; numero: number } | null): string | null {
  if (n.type === "OPS_AUTOMACAO_ERRO" && n.entityId) return `/ops?watcher=${encodeURIComponent(n.entityId)}&status=ERROR`;
  // Aviso de órgão sem processo ligado: vai para a lista, onde a pessoa escolhe.
  if (n.type === "AVISO_ORGAO_SEM_PROCESSO") return "/processos/avisos";
  if (n.type === "ROBO_PRECISA_DE_VOCE") return "/robo";
  // O robô parou no captcha (06/11/2026): abre a tela espelhada daquela tarefa.
  if (n.type === "ROBO_CAPTCHA") return n.entityId ? `/robo/assistir/${encodeURIComponent(n.entityId)}` : "/robo";
  // A geração do SPED parou (06/11/2026): a tela do Gerar mostra o motivo.
  if (n.type === "SPED_GERACAO_PARADA") return "/sped-fiscal/gerar";
  // O webhook da API desligou (08/12/2026, FUN-1218): a tela dos webhooks diz o motivo.
  if (n.type === "WEBHOOK_DESLIGADO") return "/admin/integracoes/api/webhooks";
  // O backup falhou (09/12/2026, FUN-1296): a tela do backup diz o motivo.
  if (n.type === "BACKUP_FALHOU") return "/admin/backup";
  // Alertas da Gestão (processo ou card parado, prazo): a lista mostra o item e o link dele.
  // GESTAO_ALERTA é o tipo único de antes de 05/10/2026, nas notificações já gravadas.
  if (n.type === "GESTAO_PARADO" || n.type === "GESTAO_PRAZO" || n.type === "GESTAO_ALERTA") return "/gestao/alertas";
  // Fim (ou parada) da conferência das autorizações no Serpro: abre a lista.
  if (n.type === "SERPRO_CONFERENCIA") return "/autorizacoes";
  // Guia por e-mail que falhou ou ficou sem resposta (16/12/2026, FUN-1373): a parte "A conferir" da fila.
  if (n.type === "GUIA_POR_EMAIL_CONFERIR") return "/autorizacoes/guias?aba=conferir";
  // Certificado ou termo da conexão do Serpro vencendo: abre as Integrações.
  if (n.type === "SERPRO_VENCIMENTO") return "/admin/integracoes";
  // Certidão positiva: a tela das certidões, no recorte do que falta ver.
  if (n.type === "CERTIDAO_POSITIVA") return "/certidoes?recorte=positivas";
  // As inscrições estaduais do arquivo da Receita do PR (16/12/2026, MEL-1371): a tela de quem pede atenção.
  if (n.type === "IE_RESUMO" || n.type === "IE_ARQUIVO_RECUSADO") return "/licencas/inscricao-estadual";
  // Várias conversas do WhatsApp passadas de uma vez (02/10/2026): o aviso é um
  // só, sem conversa própria, e abre a lista das que estão com a pessoa.
  if (n.type === "WHATSAPP_HANDOFF" && !n.entityId) return "/whatsapp?ver=minhas";
  // O "Parabéns" de um colega na Academia (11/11/2026): o Início dela mostra quantos chegaram.
  // O de um item do Feed (Ajustes Gerais 7C, FUN-972) guarda o id do item e abre o Feed.
  if (n.type === "ACADEMIA_PARABENS") return n.entityId ? "/academia/feed" : "/academia";
  if (!n.entityId) return null;
  const id = n.entityId;
  const de = (tela: TelaCurta) => enderecoDe(tela, { id, number: numero?.tela === tela ? numero.numero : null });
  if (n.type.startsWith("CHAMADO_")) return de("chamado");
  if (n.type.startsWith("WHATSAPP_")) return `/whatsapp/${n.entityId}`;
  // O Atendimento (10/11/2026): o id é o do ciclo, e o link abre a conversa.
  if (n.type.startsWith("ATENDIMENTO_")) return `/atendimento/${n.entityId}`;
  if (n.type.startsWith("PROCESS_")) return de("processo");
  if (n.type.startsWith("SOLICITACAO_")) return de("solicitacao");
  // Lead novo do Comercial (05/10/2026): abre a ficha do lead.
  if (n.type.startsWith("LEAD_")) return `/leads/${n.entityId}`;
  if (n.type === "client_request_answered") return de("pendencia");
  // Arquivo que o cliente mandou pelo portal (09/10/2026): abre a pasta
  // "Enviados pelo cliente" da empresa — `pasta=enviados` é resolvido na página.
  if (n.type === "ARQUIVO_DO_CLIENTE") return `/arquivos/empresa/${n.entityId}?pasta=enviados`;
  // Arquivo com vencimento: o id é o da pasta, e /arquivos/pasta/[id] leva à
  // tela certa (da empresa ou das internas).
  if (n.type === "DRIVE_FILE_EXPIRING") return `/arquivos/pasta/${n.entityId}`;
  // Vencimento do DP 2 (07/12/2026, funcionalidade-757): abre o Painel, onde está o aviso.
  if (n.type === "DP2_AVISO") return "/dp";
  // Aviso de transferência (10/11/2026, pedido do Kauan): o novo guarda o id
  // da transferência, sem `entityType`, e abre ela. O de antes guardava a
  // empresa ou a pessoa (com `entityType`) e segue abrindo a ficha, logo abaixo.
  if (ehAvisoDaTransferencia(n)) return de("transferencia");
  if (n.entityType === "COMPANY") return de("empresa");
  if (n.entityType === "PERSON") return de("pessoa");
  // Menção e comentário guardam o id do card (desde 02/10/2026): o card solto,
  // sem empresa nem pessoa, gerava notificação que não abria nada. A rota
  // acha a lista do card e redireciona.
  if (n.type === "MENTION" || n.type === "COMMENT" || n.type === "OBRIGACAO_MULTA") return de("tarefa");
  return null;
}
