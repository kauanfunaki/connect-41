import { NextResponse, type NextRequest } from "next/server";
import { getAuthContext } from "@/lib/auth/context";
import { podeNoModulo } from "@/lib/auth/modulo";
import { logAudit } from "@/lib/audit";
import { empresaContabilVisivel } from "@/lib/contabil/servidor";
import { gravarArquivoDaDominio, lerArquivoDaDominio, TETO_DO_SPED } from "@/lib/contabil/dominioServidor";

export const dynamic = "force-dynamic";

/** O envelope do multipart e os campos, além do arquivo. */
const ENVELOPE = 1024 * 1024;

/**
 * O envio do que a Domínio já tem (passo 1, 18/12/2026, MIG-1085): o SPED de
 * ICMS/IPI dela (.txt ou .zip) ou o relatório de entradas (.xlsx ou .csv), no
 * lugar do script que a TI rodava. Rota, e não Server Action: o SPED passa dos
 * 10 MB das ações. O proxy corta em silêncio acima de 101 MB, então o tamanho
 * declarado é conferido antes de ler o corpo.
 */
export async function POST(req: NextRequest) {
  const responder = (corpo: object, status = 200) => NextResponse.json(corpo, { status, headers: { "Cache-Control": "private, no-store" } });
  const declarado = Number(req.headers.get("content-length"));
  if (!req.headers.get("content-length") || !Number.isFinite(declarado)) return responder({ ok: false, erro: "O envio chegou sem o tamanho declarado. Tente de novo." }, 411);
  if (declarado > TETO_DO_SPED + ENVELOPE) return responder({ ok: false, erro: "O arquivo passa de 100 MB. Compacte o .txt num .zip e envie o .zip." }, 413);
  const ctx = await getAuthContext();
  if (!ctx.tenantId || !ctx.userId || !(await podeNoModulo(ctx, "contabil_sped", "agir"))) return responder({ ok: false, erro: "Não encontrado." }, 404);
  let dados: FormData;
  try { dados = await req.formData(); } catch { return responder({ ok: false, erro: "O envio chegou incompleto. Tente de novo." }, 400); }
  const empresa = await empresaContabilVisivel(ctx, String(dados.get("empresa") ?? ""));
  if (!empresa) return responder({ ok: false, erro: "Não encontrado." }, 404);
  const tipo = dados.get("tipo");
  const arquivo = dados.get("arquivo");
  if (tipo !== "sped" && tipo !== "entradas") return responder({ ok: false, erro: "Escolha o que está sendo enviado." }, 400);
  if (!(arquivo instanceof File) || !arquivo.size) return responder({ ok: false, erro: "Escolha o arquivo." }, 400);
  const leitura = await lerArquivoDaDominio(tipo, arquivo);
  const r = await gravarArquivoDaDominio({ tenantId: ctx.tenantId, userId: ctx.userId, empresa, tipo, nome: arquivo.name, leitura });
  if (!r.ok) return responder(r, 422);
  await logAudit({
    tenantId: ctx.tenantId, userId: ctx.userId, action: "contabil.dominio.enviado", entityType: "ContabilDominioArquivo", entityId: r.arquivoId,
    metadata: { nome: arquivo.name, tipo: tipo === "sped" ? "SPED da Domínio" : "Relatório de entradas", documentos: r.documentos, competencias: r.competencias },
  });
  return responder(r);
}
