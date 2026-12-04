"use client";
import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { Selo } from "@/components/ui/Selo";
import { quadroPorCfop, type ApuracaoLocal } from "@/lib/fiscal/sped/local/calculo";
import { reaisExatos as reais } from "@/lib/fiscal/sped/local/dominio";
import { linhasDoE110 } from "@/lib/fiscal/sped/local/telasDoSped";
import { Tabela } from "./TabelaDoSped";

/**
 * A Apuração do SPED local no desenho B (04/12/2026, MIG-1056, fase 2): o
 * resultado sempre à vista no alto e uma aba por bloco. Tudo aqui é o que a
 * escrituração local já calcula (`apurarBase`); nada novo é apurado na tela.
 */

/** A faixa do alto, em todas as abas: as conferências e o imposto a recolher de cada tributo. */
export function FaixaDaApuracao({ apuracao, hrefConferencias }: { apuracao: ApuracaoLocal; hrefConferencias: string }) {
  const n = apuracao.pendencias.length;
  return <FaixaDeTotais destaque={false} className="" itens={[
    { rotulo: "Conferências", valor: n ? `${n} a resolver` : "OK", tom: n ? "text-warning-fg" : "text-success-fg", href: hrefConferencias, detalhe: n ? "Veja o que falta na aba Conferências" : "Nada a resolver" },
    ...apuracao.tributos.map(t => ({ rotulo: `${t.tributo.toUpperCase()} a recolher`, valor: reais(t.recolher), detalhe: `Débitos ${reais(t.debitos)} · Créditos ${reais(t.creditos)}` })),
  ]} />;
}

/** A aba Apuração: o E110 (só no ICMS/IPI) e o resumo de cada tributo. */
export function ApuracaoDoPeriodo({ apuracao }: { apuracao: ApuracaoLocal }) {
  const e110 = linhasDoE110(apuracao);
  return <div className="space-y-4">
    {e110.length > 0 && <section aria-labelledby="titulo-e110" className="space-y-2">
      <h2 id="titulo-e110" className="text-section font-semibold text-fg">Registro E110 · apuração do ICMS</h2>
      <Tabela colunas={["Descrição", "Campo", "Valor"]} linhas={e110.map(l => [l.campo === "VL_ICMS_RECOLHER" ? <strong key="d">{l.descricao}</strong> : l.descricao, <span key="c" className="text-helper text-fg-muted">{l.campo}</span>, l.campo === "VL_ICMS_RECOLHER" ? <strong key="v">{reais(l.valor)}</strong> : reais(l.valor)])} />
    </section>}
    <section aria-labelledby="titulo-tributos" className="space-y-2">
      <h2 id="titulo-tributos" className="text-section font-semibold text-fg">Por tributo</h2>
      <Tabela colunas={["Tributo", "Débitos", "Créditos", "Saldo anterior", "A recolher", "A transportar"]} linhas={apuracao.tributos.map(t => [t.tributo.toUpperCase(), reais(t.debitos), reais(t.creditos), reais(t.saldoAnterior), reais(t.recolher), reais(t.transportar)])} />
    </section>
  </div>;
}

/** A aba Conferências: o que a escrituração ainda pede antes do arquivo. */
export function ConferenciasDaApuracao({ pendencias }: { pendencias: string[] }) {
  if (!pendencias.length) return <Aviso tom="sucesso">Nenhuma conferência a resolver nesta competência.</Aviso>;
  return <Tabela colunas={["Conferência", "Situação"]} linhas={pendencias.map(p => [p, <Selo key="s" tom="atencao">A resolver</Selo>])} />;
}

/** As abas Saídas e Entradas: o quadro por CFOP de um sentido, com o caminho para os documentos no livro. */
export function QuadroDoSentido({ apuracao, sentido, hrefDoLivro }: { apuracao: ApuracaoLocal; sentido: "saida" | "entrada"; hrefDoLivro: (cfop: string) => string }) {
  const imposto = apuracao.obrigacao === "icms_ipi" ? "ICMS" : "PIS";
  return <Tabela colunas={["CFOP", "CST", "Alíq.", "Registros", "Valor da operação", "Base de cálculo", imposto, ""]} linhas={quadroPorCfop(apuracao.linhas.filter(l => l.sentido === sentido)).map(g => [g.cfop ?? "A decidir", g.cst, g.aliquota ?? "—", String(g.registros), reais(g.valor), reais(g.base), reais(g.imposto), <Button key="livro" variant="ghost" size="xs" href={hrefDoLivro(g.cfop ?? "")}>Documentos</Button>])} />;
}
