import Link from "next/link";
import { Selo, tomDaVariante } from "@/components/ui/Selo";
import { Badge } from "@/components/ui/Badge";
import { FINALIDADE_LABEL, FINALIDADE_VARIANTE, finalidadeEmDestaque } from "@/lib/fiscal/finalidade";
import { Pagination } from "@/components/shared/Pagination";
import { CartoesNoCelular, TabelaNoDesktop, Cartao, TopoDoCartao, InfoDoCartao, PeDoCartao } from "@/components/shared/ListaResponsiva";
import { formatCalendarDate, formatarReais, formatarCompetencia } from "@/lib/format";
import { nomeExibicao } from "@/lib/companyName";
import {
  TIPO_LABEL,
  SITUACAO_LABEL,
  SITUACAO_VARIANTE,
  DESTINO_LABEL,
  DESTINO_VARIANTE,
} from "@/lib/fiscal/rotulos";
import { direcaoDoLancamento, precisaDeEstorno } from "@/lib/fiscal/documentos";
import { documentoDaEmpresa } from "@/lib/companyTaxId";
import type { LinhaDoAcervo } from "@/lib/fiscal/data";

type PropsDaPaginacao = {
  /** Sem `total`, a contagem ainda não chegou (10/11/2026): vale só o "tem próxima". */
  total?: number;
  /** A contagem parou no teto — ver `TETO_DA_CONTAGEM` em src/lib/fiscal/data.ts. */
  totalLimitado?: boolean;
  temProxima: boolean;
  pagina: number;
  porPagina: number;
  /** Filtros da URL, para a paginação não jogá-los fora. */
  filtrosDaUrl: Record<string, string | undefined>;
};


/**
 * O acervo: tabela no computador, cartões no celular.
 *
 * No casco padrão do Connect desde o polimento de 30/09 (centralizada, cabeçalho
 * com fundo). **Sem funil por coluna**, de propósito: o acervo é paginado, e o
 * funil de tabela paginada (`FiltroDaColunaNaUrl`) conta os valores com
 * `groupBy` na base inteira — contar tudo nesta tabela é o que levava 90 s (ver
 * `TETO_DA_CONTAGEM`). Tipo e destino continuam no botão "Filtros", e o
 * destino também nos cartões do topo.
 *
 * Dentro do `CascoDaTabela` desde 07/10/2026; a paginação fica fora do casco,
 * como nas outras listas (`PaginacaoDoAcervo`).
 */
export function AcervoTable({ documentos }: { documentos: LinhaDoAcervo[] }) {
  const linhas = documentos.map((d) => {
    const doc = documentoDaEmpresa(d.company);
    const direcao = direcaoDoLancamento(doc?.digitos ?? null, {
      emitenteDocumento: d.issuerDocument,
      destinatarioDocumento: d.recipientDocument,
    });
    // A contraparte é o outro lado: se a empresa recebeu, mostra quem
    // emitiu; se emitiu, mostra quem recebeu. Mostrar sempre o
    // emitente faria metade das linhas exibir a própria empresa.
    const contraparte = direcao === "PAGAR" ? d.issuerName : direcao === "RECEBER" ? d.recipientName : d.issuerName;
    return {
      d,
      contraparte,
      direcao: direcao === "PAGAR" ? "A pagar" : direcao === "RECEBER" ? "A receber" : "—",
      estorno: precisaDeEstorno({ situacao: d.situation, destino: d.destination }),
    };
  });

  // Linha PARCIAL do índice do SPED vem sem valor. Mostrar R$ 0,00 mentiria
  // sobre uma nota que existe — e zero soma no fechamento.
  const valor = (d: LinhaDoAcervo) =>
    d.amount === null ? (
      <span className="text-fg-muted font-normal" title="Valor não veio do índice do SPED">
        sem valor
      </span>
    ) : (
      formatarReais(Number(d.amount))
    );

  // Situação e destino aparecem juntos porque são eixos independentes:
  // "cancelada" + "lançado" é o estado que pede estorno, e some se a tela
  // mostrar só um deles. Em Selo, e não Badge: é a situação da linha (regra
  // de 02/10 no Selo; auditoria de 07/10/2026).
  const selos = (d: LinhaDoAcervo, estorno: boolean) => (
    <>
      {d.situation === "CANCELADA" && <Selo tom={tomDaVariante(SITUACAO_VARIANTE[d.situation])}>{SITUACAO_LABEL[d.situation]}</Selo>}
      <Selo tom={tomDaVariante(DESTINO_VARIANTE[d.destination])}>{DESTINO_LABEL[d.destination]}</Selo>
      {/* O estorno é um selo de perigo, como os outros da linha (15/10/2026):
          era a palavra "estornar" solta em vermelho. */}
      {estorno && <Selo tom="perigo">Estornar</Selo>}
    </>
  );

  // A finalidade quando não é a normal (19/11/2026): nota de crédito, de débito,
  // complementar, ajuste ou devolução. Em Badge, porque é categoria do documento,
  // como o tipo — não situação da linha.
  const finalidade = (d: LinhaDoAcervo) => {
    const f = finalidadeEmDestaque(d.finalidade);
    return f ? <Badge variant={FINALIDADE_VARIANTE[f]}>{FINALIDADE_LABEL[f]}</Badge> : null;
  };

  // A linha inteira abre a nota (05/12/2026, Ajustes Connect, ponto 21): o
  // clique valia só no número, e nem quem usa todo dia achava. O link continua
  // no número (é ele que o leitor de tela e o Tab encontram) e estica um
  // `::after` por cima da linha ou do cartão, que são `relative`. Na linha não
  // há outro controle, então nada fica por baixo.
  const numero = (d: LinhaDoAcervo) => (
    <Link href={`/documentos-fiscais/${d.id}`} aria-label={`Abrir ${TIPO_LABEL[d.type]} ${d.number}${d.series ? `/${d.series}` : ""}`} className="font-semibold text-fg hover:text-brand transition-colors after:absolute after:inset-0 after:content-['']">
      {d.number}
      {d.series ? <span className="text-fg-muted font-normal">/{d.series}</span> : null}
    </Link>
  );

  return (
    <>
      <CartoesNoCelular>
        {linhas.map(({ d, contraparte, direcao, estorno }) => (
          <Cartao key={d.id} className="relative transition-colors hover:bg-surface-hover">
            <TopoDoCartao
              nome={
                <>
                  <span className="text-fg-muted font-normal">{TIPO_LABEL[d.type]} </span>
                  {numero(d)}
                </>
              }
              valor={valor(d)}
            />
            <InfoDoCartao>
              {nomeExibicao(d.company)} · {contraparte ?? "—"}
            </InfoDoCartao>
            <InfoDoCartao>
              {formatCalendarDate(d.issuedAt)} · {formatarCompetencia(d.competence)} · {direcao}
            </InfoDoCartao>
            <PeDoCartao>
              {finalidade(d)}
              {selos(d, estorno)}
            </PeDoCartao>
          </Cartao>
        ))}
      </CartoesNoCelular>

      {/* `table-fixed` + colgroup, e não largura automática: sem isso as colunas
          se recalculam a cada filtro aplicado e a tabela "dança" — foi o mesmo
          defeito corrigido na listagem de empresas em 02/09. */}
      <TabelaNoDesktop padrao>
        <table className="w-full table-fixed min-w-[1140px]">
          <colgroup>
            {/* 152px: cabe o Badge "Nota de crédito" embaixo do tipo (19/11/2026). */}
            <col className="w-[152px]" />
            <col className="w-[132px]" />
            <col />
            <col className="w-[112px]" />
            <col className="w-[132px]" />
            <col className="w-[104px]" />
            <col className="w-[172px]" />
          </colgroup>
          <thead>
            <tr className="border-b border-border text-micro font-semibold uppercase tracking-wide text-fg-muted">
              <th className="px-4 py-3">Tipo</th>
              <th className="px-4 py-3">Número</th>
              <th className="px-4 py-3">Empresa / contraparte</th>
              <th className="px-4 py-3">Emissão</th>
              <th className="px-4 py-3">Valor</th>
              <th className="px-4 py-3">Direção</th>
              <th className="px-4 py-3">Situação</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map(({ d, contraparte, direcao, estorno }) => (
              <tr key={d.id} className="relative border-b border-border">
                <td className="px-4 py-3 text-fg-secondary">
                  <span className="block">{TIPO_LABEL[d.type]}</span>
                  {finalidade(d) && <span className="mt-1 block">{finalidade(d)}</span>}
                </td>
                <td className="px-4 py-3 tnum whitespace-nowrap">{numero(d)}</td>
                <td className="px-4 py-3 min-w-0">
                  <span className="block text-fg truncate" title={nomeExibicao(d.company)}>
                    {nomeExibicao(d.company)}
                  </span>
                  <span className="block text-micro text-fg-muted truncate" title={contraparte ?? undefined}>
                    {contraparte ?? "—"}
                  </span>
                </td>
                <td className="px-4 py-3 text-fg-secondary tnum whitespace-nowrap">
                  <span className="block">{formatCalendarDate(d.issuedAt)}</span>
                  <span className="block text-micro text-fg-muted">{formatarCompetencia(d.competence)}</span>
                </td>
                <td className="px-4 py-3 tnum whitespace-nowrap text-fg">{valor(d)}</td>
                <td className="px-4 py-3 text-fg-secondary whitespace-nowrap">{direcao}</td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-1.5 flex-wrap">{selos(d, estorno)}</div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TabelaNoDesktop>
    </>
  );
}

export function PaginacaoDoAcervo({ total, totalLimitado, temProxima, pagina, porPagina, filtrosDaUrl }: PropsDaPaginacao) {
  // Com a contagem no teto não se sabe qual é a última página — só se existe a
  // próxima. Com filtro de empresa e competência ela volta a ser exata.
  const ultimaPagina = total === undefined || totalLimitado ? null : Math.max(1, Math.ceil(total / porPagina));

  // O link carrega os filtros da URL junto. Paginar e perder o filtro é o jeito
  // mais rápido de a pessoa achar que os dados sumiram.
  const hrefDaPagina = (p: number) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(filtrosDaUrl)) {
      if (k !== "pagina" && v) q.set(k, v);
    }
    if (p > 1) q.set("pagina", String(p));
    const s = q.toString();
    return s ? `/documentos-fiscais?${s}` : "/documentos-fiscais";
  };

  // Contagem no teto: sem a última página, vale o "tem próxima" e o total sai
  // como "mais de N".
  return (
    <Pagination
      page={pagina}
      totalPages={ultimaPagina ?? undefined}
      temProxima={temProxima}
      buildHref={hrefDaPagina}
      total={total}
      totalAproximado={totalLimitado}
      rotulo="documentos"
    />
  );
}
