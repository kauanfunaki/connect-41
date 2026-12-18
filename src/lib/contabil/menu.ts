// O menu do Contábil no jeito do SPED Generator (18/12/2026, MIG-1085, menu B):
// o módulo `contabil_sped` vira um grupo "Lançamentos Domínio" com os sete
// passos do /contabil de lá, cada um uma tela com endereço próprio, e o
// "SPED Contribuições" solto ao lado. Fica num arquivo só dele para o menu do
// setor (AppShell) e a busca (Ctrl K) lerem a mesma lista.

import type { IconeDeModulo } from "@/lib/module-catalog";
import { ETAPAS_DO_CONTABIL, etapaDaSecao, grupoContabil, type EtapaDoContabil } from "./navegacao";

export const CAMINHO_DO_CONTABIL = "/sped-contabil";
export const GRUPO_LANCAMENTOS_DOMINIO = "Lançamentos Domínio";
export const ICONE_DO_GRUPO_CONTABIL: IconeDeModulo = "BookOpen";
export const ROTULO_CONTRIBUICOES = "SPED Contribuições";

const ICONE_DO_PASSO: Record<EtapaDoContabil["chave"], IconeDeModulo> = {
  entradas: "ClipboardList",
  pendencias: "MessageSquareWarning",
  depara: "ArrowLeftRight",
  lancamentos: "ReceiptText",
  pagamentos: "Receipt",
  saidas: "TrendingUp",
  lote: "Package",
};

export type TelaDoContabil = { chave: string; label: string; href: string; icone: IconeDeModulo; ativa: boolean };

type Leitor = { get(nome: string): string | null };

/** O endereço de uma tela, levando a empresa e o mês escolhidos. */
function endereco(params: Leitor, aba: string, secao: string): string {
  const q = new URLSearchParams({ aba, secao });
  for (const campo of ["empresa", "mes"]) {
    const valor = params.get(campo);
    if (valor) q.set(campo, valor);
  }
  return `${CAMINHO_DO_CONTABIL}?${q}`;
}

/** Os sete passos e o SPED Contribuições, com a tela acesa conforme o endereço aberto. */
export function telasDoContabil(pathname: string, params: Leitor): { passos: TelaDoContabil[]; contribuicoes: TelaDoContabil } {
  const aqui = pathname === CAMINHO_DO_CONTABIL;
  const pedido = { aba: params.get("aba") ?? undefined, grupo: params.get("grupo") ?? undefined, secao: params.get("secao") ?? params.get("ver") ?? undefined };
  const naContribuicao = aqui && grupoContabil(pedido) === "contribuicoes";
  const acesa = aqui && !naContribuicao ? etapaDaSecao(pedido.secao ?? "").chave : null;
  return {
    passos: ETAPAS_DO_CONTABIL.map((e) => ({ chave: e.chave, label: e.rotulo, href: endereco(params, "lancamentos", e.secoes[0][0]), icone: ICONE_DO_PASSO[e.chave], ativa: acesa === e.chave })),
    contribuicoes: { chave: "contribuicoes", label: ROTULO_CONTRIBUICOES, href: endereco(params, "contribuicoes", "gerar"), icone: "FileSpreadsheet", ativa: naContribuicao },
  };
}

/** As telas para a busca (Ctrl K): os passos e o SPED Contribuições, sem empresa nem mês. */
export function telasDoContabilNaBusca(setor: string): { code: string; label: string; href: string; setor: string }[] {
  const vazio = { get: () => null };
  const { passos, contribuicoes } = telasDoContabil("", vazio);
  return [...passos, contribuicoes].map((t) => ({ code: "contabil_sped", label: t.label, href: t.href, setor }));
}
