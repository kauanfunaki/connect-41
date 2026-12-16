// As rotinas do sistema que agem sem pessoa (05/11/2026). Até aqui gravavam a
// trilha sem usuário e sem nome, e a Auditoria as mostrava como "Usuário sem
// nome (excluído)" — o robô do Societário apareceu assim ao ler a situação da
// IE no CICAD. Agora o nome da rotina vai em `actorName`, e a tela sabe que não
// é gente excluída.

export const ROTINAS_DO_SISTEMA = {
  roboDoSocietario: "Robô do Societário",
  agendadorDeEnvios: "Agendador de envios",
  repeticaoDeLancamentos: "Repetição de lançamentos",
  // A máquina do motor que gera o SPED pela fila do Connect (06/11/2026).
  agenteDoSped: "Agente do SPED",
  // O formulário público de pedido (09/11/2026): quem preenche não tem conta,
  // e a trilha precisa dizer de onde veio a solicitação e a empresa prospecto.
  linkPublicoDePedido: "Link público de pedido",
  // A triagem dos chamados depois do envio (10/11/2026): roda fora da
  // requisição de quem abriu, pela tela ou pela retomada do motor de alertas.
  triagemDeChamados: "Triagem automática dos chamados",
  // A rotina automática da competência do DP 2 (30/11/2026, funcionalidade-765).
  rotinaDoDp2: "Rotina automática do DP",
  // A entrega dos webhooks da API (08/12/2026, FUN-1218): desliga o endpoint que
  // respondeu 410 ou que falha há 3 dias.
  webhooksDaApi: "Webhooks da API",
  // O serviço de backup (09/12/2026, FUN-1296): o relatório de cada rodada e o
  // pedido da tela que ele pegou, pela chave dele, sem pessoa.
  servicoDeBackup: "Serviço de backup",
  // A guia que vai sozinha ao cliente, por e-mail (16/12/2026, FUN-1373).
  guiasPorEmail: "Guias por e-mail",
  // A situação da inscrição estadual pelo arquivo diário da Receita do PR (16/12/2026, MEL-1371).
  ieDoArquivoDoPr: "Arquivo da Receita do PR",
} as const;

export type RotinaDoSistema = keyof typeof ROTINAS_DO_SISTEMA;

/** O nome das linhas antigas de rotina, gravadas sem nome nenhum. */
export const NOME_DO_SISTEMA = "Sistema";

/**
 * O valor dessas linhas antigas no filtro "Pessoa" (09/11/2026). Não colide com
 * ninguém: pessoa com conta vai pelo `userId` (um uuid), e quem foi excluído,
 * por "nome:<nome>".
 */
export const PESSOA_DO_SISTEMA = "sistema";

const NOMES = new Set<string>(Object.values(ROTINAS_DO_SISTEMA));

/**
 * A linha veio de uma rotina, não de uma pessoa. Sem usuário e sem nome só
 * pode ser rotina: toda ação de pessoa grava o nome (o nome do usuário é
 * obrigatório, e as linhas de antes de 13/10/2026 ganharam o nome no backfill).
 */
export function ehRotinaDoSistema(l: { userId: string | null; actorName: string | null }): boolean {
  if (l.userId) return false;
  return !l.actorName || NOMES.has(l.actorName);
}

/** Quem agiu, para a trilha: a pessoa quando há uma, senão a rotina. */
export function pessoaOuRotina(userId: string | null | undefined, rotina: RotinaDoSistema): { userId: string } | { rotina: RotinaDoSistema } {
  return userId ? { userId } : { rotina };
}
