import { autenticarServico, ErroDoBackup, receberRelatorio } from "@/lib/backup/backupServidor";
import { responderAoServico } from "@/lib/backup/http";
import { TAMANHO_MAXIMO_DO_RELATORIO, lerCorpoComLimite, lerRelatorio } from "@/lib/backup/relatorio";

export const runtime = "nodejs";

// O relatório do serviço de backup (infra/backup), ao fim de cada backup e de
// cada teste de restauração (09/12/2026, FUN-1296). Sem sessão: quem autentica
// é a chave do serviço (`Authorization: Bearer bkp_…`), criada na tela
// /admin/backup. Ver src/lib/backup/.
export async function POST(request: Request) {
  return responderAoServico(async () => {
    const servico = await autenticarServico(request);
    const corpo = await lerCorpoComLimite(request, TAMANHO_MAXIMO_DO_RELATORIO);
    if (!corpo.ok) {
      throw corpo.motivo === "grande"
        ? new ErroDoBackup(`Relatório maior que ${TAMANHO_MAXIMO_DO_RELATORIO / 1024} KiB.`, 413)
        : new ErroDoBackup("Relatório vazio.", 400);
    }
    let json: unknown;
    try {
      json = JSON.parse(corpo.texto);
    } catch {
      throw new ErroDoBackup("Relatório não é JSON.", 400);
    }
    const lido = lerRelatorio(json);
    if (!lido.ok) throw new ErroDoBackup(lido.erro, 400);
    return receberRelatorio(servico, lido.relatorio);
  });
}
