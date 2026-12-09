import { autenticarServico, pegarPedido } from "@/lib/backup/backupServidor";
import { responderAoServico } from "@/lib/backup/http";

export const runtime = "nodejs";

// O serviço de backup pergunta se há pedido ("Fazer cópia agora", "Teste de
// restauração agora"), a cada 5 minutos, quando está livre (09/12/2026,
// FUN-1296). Sem corpo. Responde `{ "pedido": { "id", "tipo" } }` ou
// `{ "pedido": null }`. A chave é a do serviço, como no relatório.
export async function POST(request: Request) {
  return responderAoServico(async () => pegarPedido(await autenticarServico(request)));
}
