// O backup da plataforma (09/12/2026, FUN-1296): o que o Super Admin pede e
// registra na tela /admin/backup, e o que o serviço de backup faz pela chave
// dele (a rotina "Serviço de backup"). A chave nunca vai nos detalhes, só a
// pista (bkp_ab12…f9e0).

import type { DescricaoDaAcao } from "../acoes";
import { c, e, o } from "./verbos";

export const ACOES_DO_BACKUP: Readonly<Record<string, DescricaoDaAcao>> = {
  "backup.pedido_criado": c("pediu ao serviço de backup uma cópia ou um teste de restauração", { comNome: false }),
  "backup.pedido_cancelado": e("cancelou um pedido ao serviço de backup", { comNome: false }),
  "backup.pedido_entregue": o("pegou um pedido da tela de backup", { comNome: false }),
  "backup.relatorio_recebido": o("mandou o relatório de uma rodada de backup", { comNome: false }),
  "backup.manual_registrado": c("registrou o backup manual", { chaveDoNome: "arquivo" }),
  "backup.passo_feito": e("marcou como feito o passo à mão do backup", { chaveDoNome: "passo" }),
  "backup.chave_criada": c("criou a chave do serviço de backup", { comNome: false }),
  "backup.chave_trocada": e("trocou a chave do serviço de backup", { comNome: false }),
  "backup.chave_revogada": e("revogou a chave do serviço de backup", { comNome: false }),
};
