"use server";

// As guias estaduais e municipais (30/11/2026, funcionalidade-901): ler o PDF
// que veio do portal, registrar a guia e excluir a registrada por engano. Quem
// pode: quem age no setor que opera os Documentos fiscais, na empresa do seu
// escopo — como o cadastro fiscal.

import { revalidatePath } from "next/cache";
import { getAuthContext, canActOnSector } from "@/lib/auth/context";
import { scopedCompanyWhere } from "@/lib/auth/scope";
import { isModuleEnabled, setoresDoModulo } from "@/lib/modules";
import { logAudit } from "@/lib/audit";
import { getPrisma } from "@/lib/prisma";
import { hojeIso } from "@/lib/datas/calendario";
import { lerPedidoDaGuiaDoPortal } from "@/lib/guias/doPortal";
import { excluirGuiaDoPortal, lerPdfDaGuia, registrarGuiaDoPortal, TAMANHO_MAXIMO_DO_PDF } from "@/lib/guias/doPortalServidor";

const SECTOR = "fiscal";
const MODULE = "fiscal_documentos";
const ROTA = "/documentos-fiscais/guias";

type Resultado<T = object> = ({ ok: true } & T) | { ok: false; erro: string };

const SEM_PERMISSAO = "Você não tem permissão para registrar guias.";
const SEM_EMPRESA = "Empresa não encontrada ou fora do seu escopo.";

async function contexto() {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) return null;
  if (!canActOnSector(ctx, (await setoresDoModulo(ctx.tenantId, MODULE)) ?? SECTOR)) return null;
  if (!(await isModuleEnabled(ctx.tenantId, MODULE))) return null;
  return ctx;
}

const texto = (form: FormData, campo: string) => {
  const v = form.get(campo);
  return typeof v === "string" ? v : undefined;
};

const pdfDoForm = (form: FormData): File | string => {
  const pdf = form.get("arquivo");
  if (!(pdf instanceof File) || pdf.size === 0) return "Anexe o PDF da guia.";
  if (pdf.size > TAMANHO_MAXIMO_DO_PDF) return "O PDF passa de 5 MB.";
  if (pdf.type && pdf.type !== "application/pdf") return "A guia precisa ser o PDF que o portal gerou.";
  return pdf;
};

const reaisDoCampo = (c: number) => Number(c / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export type LeituraParaOFormulario = {
  /** Achou a linha digitável e os dígitos conferem. */
  achouLinha: boolean;
  linhaDigitavel: string;
  valor: string;
  vencimento: string;
  competencia: string;
  /** O PDF não tem camada de texto (escaneado): tudo à mão. */
  semTexto: boolean;
};

/** Lê o PDF escolhido e devolve o que der para preencher o formulário. Não grava nada. */
export async function lerGuiaDoPdfAction(form: FormData): Promise<Resultado<{ leitura: LeituraParaOFormulario }>> {
  const ctx = await contexto();
  if (!ctx) return { ok: false, erro: SEM_PERMISSAO };
  const pdf = pdfDoForm(form);
  if (typeof pdf === "string") return { ok: false, erro: pdf };
  const lido = await lerPdfDaGuia(new Uint8Array(await pdf.arrayBuffer()));
  if (!lido) return { ok: false, erro: "Não deu para ler este arquivo como PDF." };
  const semTexto = !lido.linha && lido.valorCentavos === null && !lido.vencimento && !lido.competencia;
  return {
    ok: true,
    leitura: {
      achouLinha: lido.linha !== null,
      linhaDigitavel: lido.linha?.formatada ?? "",
      valor: lido.valorCentavos === null ? "" : reaisDoCampo(lido.valorCentavos),
      vencimento: lido.vencimento ?? "",
      competencia: lido.competencia ?? "",
      semTexto,
    },
  };
}

export async function registrarGuiaDoPortalAction(form: FormData): Promise<Resultado<{ descricao: string }>> {
  const ctx = await contexto();
  if (!ctx) return { ok: false, erro: SEM_PERMISSAO };
  const companyId = texto(form, "companyId");
  const empresa = companyId
    ? await getPrisma().company.findFirst({ where: { id: companyId, ...(await scopedCompanyWhere(ctx)) }, select: { id: true } })
    : null;
  if (!empresa) return { ok: false, erro: SEM_EMPRESA };
  const lido = lerPedidoDaGuiaDoPortal(
    {
      tipo: texto(form, "tipo"),
      competencia: texto(form, "competencia"),
      vencimento: texto(form, "vencimento"),
      valor: texto(form, "valor"),
      linhaDigitavel: texto(form, "linhaDigitavel"),
      ufFavorecida: texto(form, "ufFavorecida"),
      municipio: texto(form, "municipio"),
    },
    hojeIso()
  );
  if (!lido.ok) return lido;
  const pdf = pdfDoForm(form);
  if (typeof pdf === "string") return { ok: false, erro: pdf };

  const r = await registrarGuiaDoPortal({ tenantId: ctx.tenantId, userId: ctx.userId, companyId: empresa.id, pedido: lido.pedido, pdf });
  if (!r.ok) return r;
  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "fiscal.guia.registrada",
    entityType: "Guia",
    entityId: r.guiaId,
    metadata: {
      descricao: r.descricao,
      tipo: lido.pedido.tipo,
      competencia: lido.pedido.competencia,
      vencimento: lido.pedido.vencimento,
      valorCentavos: lido.pedido.valorCentavos,
      comLinhaDigitavel: lido.pedido.linha !== null,
    },
  });
  revalidatePath(ROTA);
  revalidatePath("/autorizacoes/guias");
  return { ok: true, descricao: r.descricao };
}

export async function excluirGuiaDoPortalAction(guiaId: string): Promise<Resultado> {
  const ctx = await contexto();
  if (!ctx) return { ok: false, erro: SEM_PERMISSAO };
  if (typeof guiaId !== "string" || !guiaId) return { ok: false, erro: "Guia não encontrada." };
  const r = await excluirGuiaDoPortal(ctx.tenantId, ctx.userId, guiaId, await scopedCompanyWhere(ctx));
  if (!r.ok) return r;
  await logAudit({ tenantId: ctx.tenantId, userId: ctx.userId, action: "fiscal.guia.excluida", entityType: "Guia", entityId: guiaId, metadata: { descricao: r.descricao, companyId: r.companyId } });
  revalidatePath(ROTA);
  revalidatePath("/autorizacoes/guias");
  return { ok: true };
}
