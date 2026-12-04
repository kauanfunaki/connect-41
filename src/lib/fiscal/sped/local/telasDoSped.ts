// Leituras das telas de Classificação e Apuração do SPED local (04/12/2026, MIG-1056,
// fase 2). Puras, sem banco: só reagrupam o que a escrituração já calcula
// (`produtosDaBase`, `apurarBase`). Nenhum valor fiscal novo nasce aqui.
import { somar, type ProdutoFiscal } from "./dominio";
import type { ApuracaoLocal } from "./calculo";

/** Uma linha de "A regra em vigor": o CFOP de entrada em vigor e a destinação atribuída. */
export type RegraEmVigor = { cfop: string | null; tipoItem: string; itens: number; ocorrencias: number; valor: string; icms: string };

/**
 * "A regra em vigor" do SPED Generator: os produtos de entrada agrupados pelo
 * CFOP que vale hoje (o decidido, senão o do de-para) e pela destinação. O CFOP
 * ainda a decidir vem por último.
 */
export function regraEmVigor(produtos: ProdutoFiscal[]): RegraEmVigor[] {
  const grupos = new Map<string, RegraEmVigor>();
  for (const p of produtos) {
    const chave = `${p.cfop ?? ""}|${p.tipoItem}`;
    const g = grupos.get(chave);
    if (!g) grupos.set(chave, { cfop: p.cfop, tipoItem: p.tipoItem, itens: 1, ocorrencias: p.ocorrencias, valor: p.valor, icms: p.icms });
    else { g.itens++; g.ocorrencias += p.ocorrencias; g.valor = somar([g.valor, p.valor]); g.icms = somar([g.icms, p.icms]); }
  }
  return [...grupos.values()].sort((a, b) => a.cfop === b.cfop ? a.tipoItem.localeCompare(b.tipoItem) : a.cfop === null ? 1 : b.cfop === null ? -1 : a.cfop.localeCompare(b.cfop));
}

/**
 * O "Próximo a decidir" do painel: o primeiro produto a decidir depois do aberto,
 * na ordem da lista à vista; no fim, volta ao começo. Sem outro a decidir, null.
 */
export function proximoADecidir(lista: ProdutoFiscal[], atual: string | null): string | null {
  const i = atual === null ? -1 : lista.findIndex(p => p.chave === atual);
  const ordem = [...lista.slice(i + 1), ...lista.slice(0, Math.max(i, 0))];
  return ordem.find(p => !p.decidido && p.chave !== atual)?.chave ?? null;
}

/** Uma linha do E110 na tela: o campo do registro e o valor (null quando não levantado). */
export type LinhaDoE110 = { campo: string; descricao: string; valor: string | null };

const somaOuNull = (valores: (string | null)[]) => valores.some(v => v === null) ? null : somar(valores as string[]);

/**
 * O registro E110 que a apuração local do ICMS já tem: os débitos e créditos dos
 * documentos, os ajustes do E111 pela natureza, o saldo anterior e o resultado.
 * Os ajustes por documento (VL_AJ_DEBITOS e VL_AJ_CREDITOS, do C197/D197) e o
 * saldo apurado não entram: a escrituração local não os separa.
 * Sem o ICMS na apuração (a obrigação de PIS e COFINS), lista vazia.
 */
export function linhasDoE110(apuracao: ApuracaoLocal): LinhaDoE110[] {
  const icms = apuracao.tributos.find(t => t.tributo === "icms");
  if (!icms) return [];
  const doSentido = (sentido: string) => somaOuNull(apuracao.linhas.filter(l => l.sentido === sentido).map(l => l.tributos.icms ?? null));
  const ajustes = (natureza: string) => somar(apuracao.ajustes.filter(a => a.tributo === "icms" && a.natureza === natureza).map(a => a.valor));
  return [
    { campo: "VL_TOT_DEBITOS", descricao: "Débitos por saídas", valor: doSentido("saida") },
    { campo: "VL_TOT_AJ_DEBITOS", descricao: "Ajustes a débito (E111)", valor: ajustes("debito") },
    { campo: "VL_ESTORNOS_CRED", descricao: "Estornos de crédito", valor: ajustes("estorno_credito") },
    { campo: "VL_TOT_CREDITOS", descricao: "Créditos por entradas", valor: doSentido("entrada") },
    { campo: "VL_TOT_AJ_CREDITOS", descricao: "Ajustes a crédito (E111)", valor: ajustes("credito") },
    { campo: "VL_ESTORNOS_DEB", descricao: "Estornos de débito", valor: ajustes("estorno_debito") },
    { campo: "VL_SLD_CREDOR_ANT", descricao: "Saldo credor do período anterior", valor: icms.saldoAnterior },
    { campo: "VL_TOT_DED", descricao: "Deduções", valor: ajustes("deducao") },
    { campo: "VL_ICMS_RECOLHER", descricao: "ICMS a recolher", valor: icms.recolher },
    { campo: "VL_SLD_CREDOR_TRANSPORTAR", descricao: "Saldo credor a transportar", valor: icms.transportar },
    { campo: "DEB_ESP", descricao: "Débitos especiais", valor: ajustes("debito_especial") },
  ];
}
