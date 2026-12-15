import { logAudit } from "@/lib/audit";
import { podeMexerNoCaminho } from "@/lib/drive/regras";
import { guardarArquivo, pastaParaAEquipe } from "@/lib/drive/servidor";
import type { AtorDaChave } from "@/lib/chaves-api/servidor";
import { ErroApi } from "../erros";
import { naoEncontrado, type SaidaDaRota } from "../comChave";
import { acessoDaEscrita, gravarUmaVez } from "../escrita";
import { arquivoPorId } from "../onda1/arquivos";
import { impressaoDoPedido, lerChaveDeIdempotencia, sha256 } from "./regras";
import { tamanhoMaximoNoDrive } from "@/lib/drive/limiteServidor";
import { rotuloDoLimite } from "@/lib/drive/tipoDoArquivo";

// `POST /api/v1/arquivos` (08/12/2026, fase 2 da API, FUN-1217): guarda um
// arquivo numa pasta dos Arquivos pela chave do escritório, como o envio da
// equipe (`/api/arquivos/enviar`): multipart, um arquivo por chamada, com o
// limite dos Arquivos (100 MB no bucket, 10 MB no disco: `tamanhoMaximoNoDrive`),
// o tipo conferido pelos bytes na gravação. A pasta é do escritório da chave
// (a de outro é 404), e o setor da pasta segue a regra do usuário técnico
// "Integração" (a coordenação dos setores ativos).

const MULTIPART = "Envie em multipart/form-data, com o id da pasta no campo `pasta` e o arquivo no campo `arquivo`.";

export async function enviarArquivoPelaApi(ator: AtorDaChave, request: Request): Promise<SaidaDaRota> {
  const chave = lerChaveDeIdempotencia(request.headers);
  // O corpo inteiro com folga para os campos do multipart; o proxy guarda até 101 MB.
  const limite = tamanhoMaximoNoDrive();
  const passou = `O arquivo passa de ${rotuloDoLimite(limite)}.`;
  const tamanho = Number(request.headers.get("content-length") ?? 0);
  if (tamanho > limite + 64 * 1024) throw new ErroApi("payload_too_large", passou);
  if (!/multipart\/form-data/i.test(request.headers.get("content-type") ?? "")) throw new ErroApi("validation_error", MULTIPART);
  const form = await request.formData().catch(() => null);
  if (!form) throw new ErroApi("validation_error", `O envio chegou incompleto. ${MULTIPART}`);
  const desconhecidos = [...new Set([...form.keys()])].filter((k) => k !== "pasta" && k !== "arquivo");
  if (desconhecidos.length) throw new ErroApi("validation_error", `Campo desconhecido: ${desconhecidos.join(", ")}.`);
  const pasta = String(form.get("pasta") ?? "").trim();
  const arquivo = form.get("arquivo");
  if (!pasta || pasta.length > 64) throw new ErroApi("validation_error", "pasta: informe o id da pasta (de /api/v1/arquivos).", [{ path: ["pasta"], message: "Obrigatório." }]);
  if (!(arquivo instanceof File) || arquivo.size === 0) throw new ErroApi("validation_error", "arquivo: envie o arquivo, com conteúdo.", [{ path: ["arquivo"], message: "Obrigatório." }]);
  if (arquivo.size > limite) throw new ErroApi("payload_too_large", passou);
  const bytes = new Uint8Array(await arquivo.arrayBuffer());
  const rota = "/api/v1/arquivos";

  return gravarUmaVez(ator, { chave, metodo: "POST", rota, impressao: impressaoDoPedido("POST", rota, pasta, arquivo.name, sha256(bytes)) }, async () => {
    const ctx = await acessoDaEscrita(ator);
    const alvo = await pastaParaAEquipe(ctx, pasta);
    if (!alvo) naoEncontrado("Pasta não encontrada.");
    if (!podeMexerNoCaminho(ctx, alvo.caminho)) throw new ErroApi("forbidden", "A integração não envia arquivos para esta pasta: ela é de um setor desativado.");
    const r = await guardarArquivo({
      tenantId: ator.tenantId, folderId: alvo.pasta.id, uploadedByUserId: ctx.userId,
      arquivo: { name: arquivo.name, bytes },
      origem: "api",
    });
    if (!r.ok) throw new ErroApi("validation_error", r.erro);
    await logAudit({
      tenantId: ator.tenantId, userId: ctx.userId, action: "drive.file_upload", entityType: "DriveFile", entityId: r.arquivoId,
      metadata: { pastaId: alvo.pasta.id, nome: r.nome, companyId: alvo.pasta.companyId },
    });
    return { status: 201, corpo: await arquivoPorId(ator.tenantId, r.arquivoId) };
  });
}
