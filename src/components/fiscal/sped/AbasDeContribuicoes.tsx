import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { ABAS_DE_CONTRIBUICOES, hrefDeContribuicoes, telaDaAbaDeContribuicoes, type AbaDeContribuicoes, type RecorteDeContribuicoes } from "@/lib/fiscal/sped/contribuicoes";

/**
 * A troca entre as duas partes de uma tela de Contribuições (04/12/2026, MIG-1056, fase 3;
 * em duas telas desde 06/12/2026, MEL-1132): só as abas da tela da aba ativa,
 * na linha do título. Era uma fileira de abas, e no Fechamento ficava em cima de outra
 * igual, a das visões (17/12/2026, MEL-1416). Cada parte é uma rota que já existe; o
 * recorte (raiz ou empresa e competência) vai junto. Aba sem acesso não
 * aparece, como no menu; com uma aba só, a faixa não aparece.
 */
export function AbasDeContribuicoes({ ativa, recorte, visiveis }: { ativa: AbaDeContribuicoes; recorte: RecorteDeContribuicoes; visiveis: readonly AbaDeContribuicoes[] }) {
  const daTela: readonly AbaDeContribuicoes[] = telaDaAbaDeContribuicoes(ativa).abas;
  const abas = ABAS_DE_CONTRIBUICOES.filter((a) => daTela.includes(a.chave) && (a.chave === ativa || visiveis.includes(a.chave)));
  if (abas.length < 2) return null;
  return <SegmentedControl label={telaDaAbaDeContribuicoes(ativa).rotulo} active={ativa} items={abas.map((a) => ({ key: a.chave, label: a.rotulo, href: hrefDeContribuicoes(a.chave, recorte) }))} />;
}
