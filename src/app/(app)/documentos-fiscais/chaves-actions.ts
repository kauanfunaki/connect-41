"use server";

import { getAuthContext } from "@/lib/auth/context";
import { conferirChavesNoAcervo, ErroDaConferencia, grupoDaEmpresa, podeVerOAcervo, TAMANHO_MAXIMO_DO_ARQUIVO, textoDoArquivo } from "@/lib/fiscal/chavesServidor";
import type { ResultadoDaConferencia } from "@/lib/fiscal/chaves";

export type RespostaDaConferencia = { ok: true; resultado: ResultadoDaConferencia } | { ok: false; erro: string };

/** O texto colado tem teto: 20 mil chaves formatadas cabem com folga. */
const TETO_DO_TEXTO = 3_000_000;

/**
 * "Conferir uma lista de chaves" (04/12/2026, MIG-1056, fase 4): o texto colado
 * e/ou o arquivo enviado (o retorno da SEFAZ, uma planilha, um XML) contra o
 * acervo da empresa da tela e das filiais. Só leitura: nada é gravado, e por
 * isso não vira registro de auditoria.
 */
export async function conferirListaDeChaves(form: FormData): Promise<RespostaDaConferencia> {
  const ctx = await getAuthContext();
  if (!(await podeVerOAcervo(ctx))) return { ok: false, erro: "Seu perfil não abre o acervo de documentos fiscais." };
  const empresa = form.get("empresa");
  const grupo = typeof empresa === "string" && empresa ? await grupoDaEmpresa(ctx.tenantId, empresa) : null;
  if (!grupo) return { ok: false, erro: "Escolha a empresa antes de conferir." };

  const colado = form.get("texto");
  const partes = [typeof colado === "string" ? colado.slice(0, TETO_DO_TEXTO) : ""];
  const arquivo = form.get("arquivo");
  if (arquivo instanceof File && arquivo.size > 0) {
    if (arquivo.size > TAMANHO_MAXIMO_DO_ARQUIVO) return { ok: false, erro: "O arquivo passa de 8 MB. Divida a lista ou cole as chaves." };
    try {
      partes.push(await textoDoArquivo(arquivo));
    } catch (err) {
      console.error("[documentos-fiscais/conferir-chaves] arquivo", err);
      return { ok: false, erro: "Não consegui ler o arquivo. Envie em .txt, .csv, .xml ou .xlsx." };
    }
  }
  try {
    return { ok: true, resultado: await conferirChavesNoAcervo(ctx.tenantId, grupo, partes.join("\n")) };
  } catch (err) {
    if (err instanceof ErroDaConferencia) return { ok: false, erro: err.message };
    console.error("[documentos-fiscais/conferir-chaves]", err);
    return { ok: false, erro: "Falha ao conferir as chaves. Tente de novo." };
  }
}
