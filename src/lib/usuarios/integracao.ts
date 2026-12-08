// O usuário técnico "Integração" (08/12/2026, FUN-1217, decisão do Kauan): um
// por escritório, criado na primeira chave de API com escopo de escrita. A
// escrita pela API (fase 2) age como ele — não mais com o acesso de quem criou
// ou trocou a chave, que parava a integração quando essa pessoa saía ou deixava
// de administrar.
//
// Ele não é uma pessoa:
// - não entra: sem senha (o hash não é bcrypt, nenhuma senha confere), com um
//   e-mail que não existe (`.invalid`, RFC 2606) e gravado como inativo, que a
//   entrada, o "esqueci a senha" e o Google já recusam;
// - não aparece para escolher (responsável, menção, aprovador, avisos do setor)
//   nem em Usuários e Permissões: as listas de pessoas leem só as ativas, e as
//   que leem as inativas também (Usuários, Permissões, ligar a conta à ficha)
//   tiram o técnico (`technical: false`);
// - não conta no limite de usuários do plano, que conta só as ativas;
// - não recebe aviso (`destinatarioDoEscritorio`).
//
// Na Auditoria ele aparece como "Integração (chave <nome>)".
//
// Sem banco: o servidor está em `integracaoServidor.ts`.

export const NOME_DA_INTEGRACAO = "Integração";

/** O e-mail do técnico: único por escritório (`users` é único por escritório e e-mail) e de um domínio que não existe. */
export const EMAIL_DA_INTEGRACAO = "integracao@integracao.invalid";

/**
 * O "hash" da senha do técnico: fora do formato do bcrypt, que devolve `false`
 * na hora para qualquer senha. O campo é obrigatório no banco; ninguém tem senha.
 */
export const SEM_SENHA = "!sem-senha:usuario-tecnico";

/**
 * O papel do técnico: o mínimo que os comandos de escrita da API pedem em
 * qualquer escritório — a coordenação de todos os setores. Colaborador não
 * basta: com "Só a coordenação" em quem abre chamado ele não abre, e num
 * espaço dos Quadros em "Comentário" ele não move tarefa. Fica abaixo do
 * administrador: não exclui, não mexe em usuários, chaves nem configurações.
 */
export const PAPEL_DA_INTEGRACAO = "SECTOR_ADMIN" as const;

/** O nome na Auditoria: "Integração (chave ERP do escritório)". */
export function nomeDaIntegracaoComChave(nome: string, chave: string | null | undefined): string {
  const c = chave?.trim();
  return c ? `${nome} (chave ${c})` : nome;
}
