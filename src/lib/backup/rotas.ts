// As duas rotas que o serviço de backup chama sem sessão (09/12/2026,
// FUN-1296). Fica à parte, sem dependência, porque o proxy importa daqui.

export const ROTA_DO_RELATORIO = "/api/plataforma/backup/relatorio";
export const ROTA_DOS_PEDIDOS = "/api/plataforma/backup/pedidos";

/**
 * O proxy deixa passar sem a sessão da equipe só estas duas, e só em POST:
 * quem confere a chave do serviço é a própria rota (`backupServidor.ts`).
 */
export function ehRotaDoServicoDeBackup(metodo: string, caminho: string): boolean {
  return metodo === "POST" && (caminho === ROTA_DO_RELATORIO || caminho === ROTA_DOS_PEDIDOS);
}
