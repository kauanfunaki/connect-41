// Acesso ao Connect e ao portal (05/12/2026, FUN-1111): entrada, saída, senha e
// troca de escritório. Até aqui a Auditoria não dizia quem entrou, nem de onde.
// A linha da tentativa recusada vai com `ok: false` e o IP (ver `logAudit`).

import type { DescricaoDaAcao } from "../acoes";
import { c, e, o } from "./verbos";

export const ACOES_DE_ACESSO: Readonly<Record<string, DescricaoDaAcao>> = {
  // A equipe.
  "auth.login": o("entrou no Connect", { comNome: false }),
  "auth.login_falhou": o("teve uma tentativa de entrada recusada", { comNome: false }),
  "auth.login_bloqueado": o("teve a entrada bloqueada por tentativas demais", { comNome: false }),
  "auth.logout": o("saiu do Connect", { comNome: false }),
  "auth.senha_pedida": o("pediu o link para redefinir a senha", { comNome: false }),
  "auth.senha_redefinida": e("redefiniu a senha pelo link do e-mail", { comNome: false }),
  // O cliente no portal.
  "auth.portal.login": o("entrou no portal", { comNome: false }),
  "auth.portal.login_falhou": o("teve uma tentativa de entrada no portal recusada", { comNome: false }),
  "auth.portal.logout": o("saiu do portal", { comNome: false }),
  "auth.portal.senha_pedida": o("pediu o link para redefinir a senha do portal", { comNome: false }),
  "auth.portal.senha_redefinida": e("redefiniu a senha do portal pelo link do e-mail", { comNome: false }),
  // SUPER_ADMIN: a troca de escritório e os acessos a ele.
  "auth.escritorio.troca": o("trocou para o escritório", { chaveDoNome: "escritorio" }),
  "auth.escritorio.criado": c("criou o escritório", { chaveDoNome: "escritorio" }),
  "auth.escritorio.acesso_concedido": e("deu acesso ao escritório", { chaveDoNome: "escritorio" }),
  "auth.escritorio.acesso_revogado": e("tirou o acesso ao escritório", { chaveDoNome: "escritorio" }),
  // A exportação do próprio log (06/12/2026, MEL-1112).
  "auditoria.exportacao.log": o("exportou o log da Auditoria", { comNome: false }),
};
