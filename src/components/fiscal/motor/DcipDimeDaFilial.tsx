import { Aviso } from "@/components/ui/Aviso";
import { Selo } from "@/components/ui/Selo";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { BlocoFiscal, TabelaFiscal } from "@/components/fiscal/previa/Compartilhados";
import type { TelaDoMotor } from "@/lib/fiscal/motor/tela";
import type { DcipDimeDaTela } from "@/lib/fiscal/motor/telas/icmsIpi";
import type { Params } from "@/lib/fiscal/motor/telas/comum";
import type { PermissaoDeEscrita } from "@/lib/fiscal/motor/escrita";
import { hrefComParams } from "@/lib/fiscal/motor/url";
import { contagemDoMotor, data, reaisDoMotor } from "@/lib/fiscal/motor/formato";
import { competenciaLegivel } from "@/lib/fiscal/rotulos";
import { CAMINHO_DA_DCIP, lancamentosDaDcip, resumoDaDime } from "@/lib/fiscal/motor/dcipDime";
import { ErroDaLeitura } from "./LeituraDoMotor";
import { RemoverLancamentoDcip } from "./LancamentoDaDcip";

const din = (v: string | null) => <span className="tabular-nums">{reaisDoMotor(v)}</span>;

/**
 * DCIP e DIME de uma filial de SC (desenho C da fase 3): no alto, o que os
 * lançamentos produzem na DIME (Quadro 46, item 075 do Quadro 09 e Quadro 12)
 * e o aviso dos que ficam só no SPED; embaixo, a lista com "Remover". O "Novo
 * lançamento" fica no alto da tela, numa janela.
 */
export function DcipDimeDaFilial({ tela, params, d, escrita, podeRemover }: { tela: TelaDoMotor; params: Params; d: DcipDimeDaTela; escrita: PermissaoDeEscrita; podeRemover: boolean }) {
  const { contexto } = tela;
  if (!contexto) return null;
  const deNovo = hrefComParams(CAMINHO_DA_DCIP, params);
  if (d.dcip.erro !== null) return <ErroDaLeitura falha={d.dcip} hrefDeNovo={deNovo} />;
  const x = d.dcip.dados;
  const resumo = resumoDaDime(x);
  const linhas = lancamentosDaDcip(x, d.lancamentos?.dados ?? [], d.tabelas.dados?.naturezas ?? null);
  const remover = escrita.visivel && podeRemover;
  return <div className="space-y-5">
    <BlocoFiscal titulo={`O que vai para a DIME de ${competenciaLegivel(x.competencia)}`} descricao={`${contagemDoMotor(resumo.lancamentos)} lançamento(s) · total ${reaisDoMotor(resumo.total)}`}>
      <div className="space-y-3">
        <dl className="divide-y divide-border-soft">
          <div className="flex flex-wrap items-baseline justify-between gap-3 py-2">
            <dt className="text-ui text-fg">Quadro 46 · créditos por autorizações especiais <span className="text-helper text-fg-muted">({contagemDoMotor(resumo.quadro46.linhas)} linha(s))</span></dt>
            <dd className="text-ui font-semibold text-fg tabular-nums">{reaisDoMotor(resumo.quadro46.valor)}</dd>
          </div>
          <div className="flex flex-wrap items-baseline justify-between gap-3 py-2 pl-5">
            <dt className="text-ui text-fg-secondary">Item 075 do Quadro 09 · créditos declarados na DCIP</dt>
            <dd className="text-ui text-fg tabular-nums">{reaisDoMotor(resumo.item075)}</dd>
          </div>
          <div className="flex flex-wrap items-baseline justify-between gap-3 py-2">
            <dt className="text-ui text-fg">Quadro 12 · discriminação dos pagamentos</dt>
            <dd className="text-ui text-fg tabular-nums">{contagemDoMotor(resumo.quadro12.linhas)} linha(s)</dd>
          </div>
        </dl>
        {resumo.semItem > 0 && <Aviso tom="atencao">{contagemDoMotor(resumo.semItem)} lançamento(s) sem item da DIME: entram no E111 do SPED e não aparecem na DIME. Escolha o item do Quadro 04 ou 05.</Aviso>}
      </div>
    </BlocoFiscal>

    <section aria-label="Lançamentos" className="space-y-3">
      {d.lancamentos?.erro && <Aviso tom="neutro">Sem os detalhes dos lançamentos (DIME, DCIP e quem lançou): {d.lancamentos.erro}</Aviso>}
      <CascoDaTabela contagem={contarItens(linhas.length, "lançamento", "lançamentos")}>
        <TabelaFiscal vazio="Nenhum lançamento nesta competência." descricaoVazio="Use “Novo lançamento” no alto da tela."
          colunas={["Código", "Descrição", "Valor", "Efeito", "DIME", "DCIP", "Quadro 12", "Por", ...(remover ? ["Ações"] : [])]}
          linhas={linhas.map((l) => ({ id: String(l.id), celulas: [
            <span key="c" className="whitespace-nowrap">{l.codigo || "—"}{l.subtipoDcip && <span className="block text-helper text-fg-muted">DCIP {l.subtipoDcip}</span>}</span>,
            <span key="d" className="block max-w-64 break-words">{l.descricao}{l.observacao && <span className="block text-helper text-fg-muted">{l.observacao}</span>}</span>,
            din(l.valor),
            l.efeito ? <span key="e"><Selo tom={l.efeito.reduz ? "sucesso" : "atencao"}>{l.efeito.texto}</Selo><span className="block text-helper text-fg-muted">{l.efeito.rotulo}</span></span> : "—",
            l.dime ?? <Selo key="m" tom="atencao">Só no SPED</Selo>,
            l.dcip ? <span key="p">{l.dcip.numero}{l.dcip.origem && <span className="block text-helper text-fg-muted">origem {l.dcip.origem}</span>}</span> : "—",
            l.quadro12 ? <span key="q">{l.quadro12.codReceita}{l.quadro12.classe ? `/${l.quadro12.classe}` : ""}<span className="block text-helper text-fg-muted">venc. {data(l.quadro12.vencimento)}</span></span> : "—",
            l.por ?? "—",
            ...(remover ? [<RemoverLancamentoDcip key="r" raiz={contexto.raiz} id={l.id} codigo={l.codigo} permissao={escrita} />] : []),
          ] }))} />
      </CascoDaTabela>
    </section>
  </div>;
}
