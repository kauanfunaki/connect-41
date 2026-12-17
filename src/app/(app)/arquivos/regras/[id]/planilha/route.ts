import { NextResponse, type NextRequest } from "next/server";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth/context";
import { isModuleEnabled } from "@/lib/modules";
import { logAudit } from "@/lib/audit";
import { hojeIso } from "@/lib/datas/calendario";
import { MODULO_ARQUIVOS } from "@/lib/drive/regras";
import { pastaComCaminho } from "@/lib/drive/regrasDaPasta/caminho";
import { abaDoLido } from "@/lib/drive/regrasDaPasta/planilhaDoLido";
import { ehTipoDeRegra } from "@/lib/drive/regrasDaPasta/tipos";
import { contentDispositionDeAnexo } from "@/lib/drive/zip";
import { TIPO_DO_XLSX, gerarPlanilhaDeTabelas } from "@/lib/planilha/tabelaDoExcel";

export const dynamic = "force-dynamic";

/** Os arquivos mais novos que entram na planilha: alguns meses do maior robô. */
const MAXIMO_DE_ARQUIVOS = 3_000;

/**
 * "Baixar planilha" do que a regra leu (17/12/2026, FUN-1420). Baixa quem abre a
 * pasta da regra: são os dados dos documentos que estão nela. Só entra o arquivo
 * que ficou pronto e ainda está nos Arquivos.
 */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const naoEncontrada = () => NextResponse.json({ error: "Regra não encontrada." }, { status: 404 });
  const ctx = await getAuthContext();
  if (!ctx.userId || !ctx.tenantId || !(await isModuleEnabled(ctx.tenantId, MODULO_ARQUIVOS))) return naoEncontrada();
  const { id } = await params;
  const prisma = getPrisma();
  const regra = await prisma.driveFolderRule.findFirst({ where: { id, tenantId: ctx.tenantId }, select: { id: true, tipo: true, folderId: true } });
  const alvo = regra ? await pastaComCaminho(ctx, regra.folderId) : null;
  if (!regra || !alvo || !ehTipoDeRegra(regra.tipo)) return naoEncontrada();

  const execucoes = await prisma.driveRuleRun.findMany({
    where: { tenantId: ctx.tenantId, ruleId: regra.id, situacao: "FEITO", arquivo: { deletedAt: null } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: MAXIMO_DE_ARQUIVOS,
    select: { dados: true, concluidaEm: true, createdAt: true, arquivo: { select: { name: true } } },
  });
  const aba = abaDoLido(regra.tipo, execucoes.map((e) => ({ arquivo: e.arquivo.name, lidoEm: hojeIso(e.concluidaEm ?? e.createdAt), dados: e.dados })));
  if (!aba) return NextResponse.json({ error: "Esta regra não tem planilha para baixar." }, { status: 404 });

  const planilha = await gerarPlanilhaDeTabelas({ abas: [aba] });
  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "drive.rule_export",
    entityType: "DriveFolder",
    entityId: alvo.pasta.id,
    metadata: { nome: alvo.pasta.name, linhas: aba.linhas.length, companyId: alvo.pasta.companyId },
  });
  return new NextResponse(new Uint8Array(planilha), {
    headers: {
      "Content-Type": TIPO_DO_XLSX,
      "Content-Disposition": contentDispositionDeAnexo(`${alvo.pasta.name} - lido pela regra.xlsx`),
      "Cache-Control": "private, no-store",
    },
  });
}
