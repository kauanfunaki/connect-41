"use server";

// As ações do boleto e do PIX das contas a receber pelo Omie (08/12/2026,
// FUN-1263, módulo 6 do plano do BPO, MEL-1150, caminho A): gerar (um e em
// lote), prorrogar, cancelar, abrir o PDF, o PIX, mandar ao cliente e marcar a
// remessa. Cada gravação tem a prévia e a confirmação, que devolve a versão (e
// o código, no PIX). O fluxo está em `integracoes/omie/boletosNoOmieFluxo.ts`;
// quem pode, na base de gravação (o setor que opera Contas a receber grava; o
// administrador do setor cancela).

import { revalidatePath } from "next/cache";
import { getAuthContext, type AuthContext } from "@/lib/auth/context";
import { temSmtpConfigurado } from "@/lib/email/sendMail";
import { saldoEmAberto } from "@/lib/financeiro/baixa/regras";
import {
  cancelarBoleto,
  cancelarPix,
  enviarAoCliente,
  gerarBoleto,
  gerarLoteDeBoletos,
  gerarPix,
  marcarRemessa,
  obterBoleto,
  prepararBoleto,
  prepararCancelamento,
  prepararCancelarPix,
  prepararLoteDeBoletos,
  prepararPix,
  prepararProrrogacao,
  prorrogarBoleto,
  type BoletoNoConnect,
  type BoletoParaATela,
  type PreviaDoLoteDeBoletos,
  type ResultadoDoLoteDeBoletos,
} from "@/lib/integracoes/omie/boletosNoOmieFluxo";
import { dadosDosBoletosDoBanco, dependenciasDosBoletos } from "@/lib/integracoes/omie/boletosNoOmieServidor";
import type { GravacaoParaATela, PreviaParaATela } from "@/lib/integracoes/omie/contasNoOmieFluxo";
import { acessoDoModulo } from "@/lib/integracoes/omie/gravacaoServidor";
import { MODULO_DO_BOLETO } from "@/lib/integracoes/omie/boletosNoOmie";

function revalidar() {
  revalidatePath("/receber");
  revalidatePath("/cobranca", "layout");
}

async function quem(): Promise<AuthContext | null> {
  const ctx = await getAuthContext();
  return ctx.tenantId && ctx.userId ? ctx : null;
}

const NAO_AUTENTICADO = { ok: false as const, erro: "Não autenticado." };
const id = (v: unknown) => String(v ?? "").slice(0, 191);
const ids = (v: unknown) => [...new Set((Array.isArray(v) ? v : []).map(id).filter(Boolean))].slice(0, 200);

// ─── O que a aba do título pede ao abrir ────────────────────────────────────

export type CobrancaDoTitulo =
  | {
      ok: true;
      boleto: BoletoNoConnect | null;
      /** Quem é do setor gera, prorroga, manda e marca; o administrador do setor cancela. */
      podeGravar: boolean;
      podeCancelar: boolean;
      /** O título não pode ter boleto agora (sem conta corrente com cobrança, quitado…). */
      motivoSemBoleto: string | null;
      emailDoCliente: string | null;
      saldoCentavos: number;
      vencimentoKey: string;
      temEmailDeEnvio: boolean;
    }
  | { ok: false; erro: string };

export async function cobrancaDoTitulo(entryId: string): Promise<CobrancaDoTitulo> {
  const ctx = await quem();
  if (!ctx) return NAO_AUTENTICADO;
  const t = await dadosDosBoletosDoBanco.titulo(ctx.tenantId, id(entryId));
  if (!t || t.kind !== "RECEBER") return { ok: false, erro: "Lançamento não encontrado." };
  const [porta, temEmailDeEnvio] = await Promise.all([acessoDoModulo(ctx, MODULO_DO_BOLETO), temSmtpConfigurado(ctx.tenantId)]);
  const saldo = saldoEmAberto(t.valorCentavos, t.baixadoCentavos);
  const motivoSemBoleto =
    t.status === "PAGO" || saldo <= 0
      ? "Título já recebido: não há o que cobrar."
      : t.status === "CANCELADO"
        ? "Conta cancelada."
        : !t.contaCorrente
          ? "O título não tem conta corrente com cobrança. O Omie gera o boleto pela conta corrente do título: escolha no Omie a conta do banco que emite boleto e use \"Ler agora\"."
          : !t.contaCorrente.omieAccountId
            ? `A conta ${t.contaCorrente.nome} do título não está ligada a uma conta corrente do Omie.`
            : null;
  return {
    ok: true,
    boleto: t.boleto,
    podeGravar: porta.acesso.gravar,
    podeCancelar: porta.acesso.desfazer,
    motivoSemBoleto,
    emailDoCliente: t.sacado.email,
    saldoCentavos: saldo,
    vencimentoKey: t.boleto?.vencimentoKey ?? t.vencimentoKey,
    temEmailDeEnvio,
  };
}

// ─── Gerar ──────────────────────────────────────────────────────────────────

export async function previaDoBoleto(entryId: string): Promise<PreviaParaATela> {
  const ctx = await quem();
  if (!ctx) return NAO_AUTENTICADO;
  return prepararBoleto(dependenciasDosBoletos(), ctx, id(entryId));
}

export async function confirmarBoleto(entryId: string, versao: string): Promise<GravacaoParaATela> {
  const ctx = await quem();
  if (!ctx) return NAO_AUTENTICADO;
  const r = await gerarBoleto(dependenciasDosBoletos(), ctx, id(entryId), String(versao ?? ""));
  revalidar();
  return r;
}

export async function previaDoLoteDeBoletos(entryIds: string[]): Promise<PreviaDoLoteDeBoletos> {
  const ctx = await quem();
  if (!ctx) return NAO_AUTENTICADO;
  return prepararLoteDeBoletos(dependenciasDosBoletos(), ctx, ids(entryIds));
}

export async function confirmarLoteDeBoletos(versao: string): Promise<ResultadoDoLoteDeBoletos> {
  const ctx = await quem();
  if (!ctx) return NAO_AUTENTICADO;
  const r = await gerarLoteDeBoletos(dependenciasDosBoletos(), ctx, String(versao ?? ""));
  revalidar();
  return r;
}

// ─── Prorrogar e cancelar ───────────────────────────────────────────────────

export async function previaDaProrrogacao(entryId: string, vencimento: string): Promise<PreviaParaATela> {
  const ctx = await quem();
  if (!ctx) return NAO_AUTENTICADO;
  return prepararProrrogacao(dependenciasDosBoletos(), ctx, id(entryId), String(vencimento ?? ""));
}

export async function confirmarProrrogacao(entryId: string, vencimento: string, versao: string): Promise<GravacaoParaATela> {
  const ctx = await quem();
  if (!ctx) return NAO_AUTENTICADO;
  const r = await prorrogarBoleto(dependenciasDosBoletos(), ctx, id(entryId), String(vencimento ?? ""), String(versao ?? ""));
  revalidar();
  return r;
}

export async function previaDoCancelamentoDoBoleto(entryId: string): Promise<PreviaParaATela> {
  const ctx = await quem();
  if (!ctx) return NAO_AUTENTICADO;
  return prepararCancelamento(dependenciasDosBoletos(), ctx, id(entryId));
}

export async function confirmarCancelamentoDoBoleto(entryId: string, versao: string): Promise<GravacaoParaATela> {
  const ctx = await quem();
  if (!ctx) return NAO_AUTENTICADO;
  const r = await cancelarBoleto(dependenciasDosBoletos(), ctx, id(entryId), String(versao ?? ""));
  revalidar();
  return r;
}

// ─── Abrir, mandar, marcar a remessa ────────────────────────────────────────

export async function abrirBoleto(entryId: string): Promise<BoletoParaATela> {
  const ctx = await quem();
  if (!ctx) return NAO_AUTENTICADO;
  return obterBoleto(dependenciasDosBoletos(), ctx, id(entryId));
}

export async function mandarAoCliente(entryId: string, para: string): Promise<GravacaoParaATela> {
  const ctx = await quem();
  if (!ctx) return NAO_AUTENTICADO;
  const r = await enviarAoCliente(dependenciasDosBoletos(), ctx, id(entryId), String(para ?? "").slice(0, 1000));
  if (r.ok) revalidar();
  return r;
}

export async function marcarRemessaGerada(entryIds: string[]): Promise<{ ok: true; marcados: number } | { ok: false; erro: string }> {
  const ctx = await quem();
  if (!ctx) return NAO_AUTENTICADO;
  const r = await marcarRemessa(dependenciasDosBoletos(), ctx, ids(entryIds));
  revalidar();
  return r;
}

// ─── PIX ────────────────────────────────────────────────────────────────────

export async function previaDoPix(entryId: string): Promise<PreviaParaATela> {
  const ctx = await quem();
  if (!ctx) return NAO_AUTENTICADO;
  return prepararPix(dependenciasDosBoletos(), ctx, id(entryId));
}

export async function confirmarPix(entryId: string, codigo: string, versao: string): Promise<GravacaoParaATela> {
  const ctx = await quem();
  if (!ctx) return NAO_AUTENTICADO;
  const r = await gerarPix(dependenciasDosBoletos(), ctx, id(entryId), String(codigo ?? ""), String(versao ?? ""));
  revalidar();
  return r;
}

export async function previaDoCancelamentoDoPix(entryId: string): Promise<PreviaParaATela> {
  const ctx = await quem();
  if (!ctx) return NAO_AUTENTICADO;
  return prepararCancelarPix(dependenciasDosBoletos(), ctx, id(entryId));
}

export async function confirmarCancelamentoDoPix(entryId: string, versao: string): Promise<GravacaoParaATela> {
  const ctx = await quem();
  if (!ctx) return NAO_AUTENTICADO;
  const r = await cancelarPix(dependenciasDosBoletos(), ctx, id(entryId), String(versao ?? ""));
  revalidar();
  return r;
}
