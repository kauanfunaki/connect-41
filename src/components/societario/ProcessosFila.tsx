import Link from "next/link";
import { AlertCircle, ArrowRight, Clock, Play, SquareKanban } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { CartoesNoCelular, TabelaNoDesktop, Cartao, TopoDoCartao, InfoDoCartao, PeDoCartao } from "@/components/shared/ListaResponsiva";
import { TabelaFiltravel, LinhaFiltravel, FiltroDaColuna } from "@/components/shared/FiltroDeColunas";
import { saoPauloParts } from "@/lib/agenda";
import { Selo, tomDaVariante } from "@/components/ui/Selo";
import { EmptyState } from "@/components/ui/EmptyState";
import { formatInstantDate } from "@/lib/format";
import type { LinhaDaFila } from "@/lib/societario/fila";
import { enderecoDe } from "@/lib/enderecoCurto";
import type { SituacaoDoProcesso } from "@/lib/societario/processo";
import { PRIORIDADE_LABEL, nivelDoProcesso } from "@/lib/societario/prioridade";
import { Prioridade } from "@/components/ui/Prioridade";
import { prazoCombinado } from "@/lib/societario/dados-do-processo";
import { EtiquetaDaCor } from "@/components/kanban/CapaDoCartao";
import { corDaCapa } from "@/lib/kanban/capa";

export const SITUACAO_LABEL: Record<SituacaoDoProcesso, string> = {
  EM_EXIGENCIA: "Em exigência",
  AGUARDANDO_ORGAO: "Aguardando órgão",
  EM_ANDAMENTO: "Em andamento",
  AGUARDANDO_CLIENTE: "Aguardando cliente",
  SUSPENSO: "Suspenso",
  CONCLUIDO: "Concluído",
};

// Cor por situação, e não uma cor só: quem abre esta tela precisa achar a
// exigência sem ler. Atenção é o que depende de gente; informação é o que
// depende do órgão.
export const SITUACAO_VARIANTE: Record<SituacaoDoProcesso, "danger" | "info" | "success" | "warning"> = {
  EM_EXIGENCIA: "warning",
  AGUARDANDO_ORGAO: "info",
  EM_ANDAMENTO: "success",
  AGUARDANDO_CLIENTE: "info",
  SUSPENSO: "danger",
  CONCLUIDO: "success",
};

/** A cor do prazo combinado com o cliente — a fila e o kanban usam a mesma. */
export const COR_DO_PRAZO_COMBINADO = {
  vencido: "text-danger font-medium",
  hoje: "text-danger font-medium",
  proximo: "text-warning-fg",
  folga: "text-fg-muted",
} as const;

/**
 * O prazo em uma frase.
 *
 * "sem previsão" não é falta de dado — é o alvará, que o próprio setor declara
 * como fluxo variável. Escrever "0 de 0 dias" ali seria inventar régua.
 */
export function PrazoCelula({ prazo }: { prazo: LinhaDaFila["prazo"] }) {
  if (prazo.situacao === "sem_previsao") {
    return (
      <span className="text-fs-2 text-fg-muted">
        {prazo.dias} {prazo.dias === 1 ? "dia útil" : "dias úteis"} · sem previsão
      </span>
    );
  }
  const cor =
    prazo.situacao === "estourado"
      ? "text-danger"
      : prazo.situacao === "no_limite"
        ? "text-warning-fg"
        : "text-fg-secondary";
  const faixa =
    prazo.previstoMin !== null && prazo.previstoMin !== prazo.previstoMax
      ? `${prazo.previstoMin}–${prazo.previstoMax}`
      : String(prazo.previstoMax);
  return (
    <span className={`text-fs-2 font-medium ${cor}`}>
      <span className="tabular-nums">{prazo.dias}</span> de{" "}
      <span className="tabular-nums">{faixa}</span> dias úteis
      {prazo.situacao === "estourado" && " · estourado"}
    </span>
  );
}

/**
 * O tipo do processo e o título, embaixo do nome da empresa. Com a cor do tipo
 * escolhida em Roteiros (27/11/2026, funcionalidade-845), o tipo vai numa
 * etiqueta cheia daquela cor — a mesma da faixa do kanban —, com o nome escrito.
 */
function TipoDoProcesso({ linha: l }: { linha: Pick<LinhaDaFila, "tipoNome" | "tipoCor" | "titulo"> }) {
  const cor = corDaCapa(l.tipoCor);
  if (!cor) {
    return (
      <span className="block text-micro text-fg-muted truncate" title={l.titulo ?? l.tipoNome}>
        {l.tipoNome}
        {l.titulo ? ` · ${l.titulo}` : ""}
      </span>
    );
  }
  return (
    <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-micro text-fg-muted">
      <EtiquetaDaCor cor={cor} className="flex-shrink-0">
        {l.tipoNome}
      </EtiquetaDaCor>
      {l.titulo && (
        <span className="truncate" title={l.titulo}>
          {l.titulo}
        </span>
      )}
    </span>
  );
}

type Props = {
  linhas: LinhaDaFila[];
  /** Há processos no setor, mas nenhum passou pelo filtro atual. */
  filtrado: boolean;
  /** Agora, do servidor — o prazo combinado conta dias no fuso de São Paulo. */
  agora: Date;
  /** Por processo, o endereço do cartão dele nos Quadros (27/11/2026); sem a chave, sem o botão. */
  quadros?: Record<string, string>;
};

/**
 * A fila de processos: tabela no computador, cartões no celular.
 *
 * Era uma lista de linhas-link sem colunas (até 30/09). Virou tabela no padrão
 * do Connect — centralizada, com funil por coluna — na onda 3 do polimento:
 * com 40 processos abertos, achar "os da Fulana em exigência" era ler a fila
 * inteira. O funil filtra no navegador (`TabelaFiltravel`) as linhas da
 * página; desde 13/11/2026 (melhoria-662) a fila vem de 50 em 50, e o recorte
 * grande (situação, responsável, prioridade, busca) é o do servidor.
 */
export function ProcessosFila({ linhas, filtrado, agora, quadros }: Props) {
  if (linhas.length === 0) {
    return filtrado ? (
      <EmptyState
        title="Nenhum processo neste filtro"
        description="Troque a busca ou o recorte, ou limpe os filtros acima, para ver os outros."
        icon={<Clock />}
      />
    ) : (
      <EmptyState
        title="Nenhum processo aberto"
        description="Constituição, alteração contratual, baixa e alvará aparecem aqui assim que forem abertos."
        icon={<Play />}
      />
    );
  }

  const combinadoDe = (l: LinhaDaFila) => (l.prazoCombinado ? prazoCombinado(l.prazoCombinado, agora) : null);

  // O que acompanha o nome no cartão — a prioridade fora da Média e as voltas.
  // A Média (o NORMAL gravado) não aparece no cartão: marca em todo cartão
  // deixa de chamar atenção onde importa. Na coluna da tabela, aparece sempre.
  const voltasDe = (l: LinhaDaFila) =>
    l.voltas > 0 && (
      <span className="inline-flex items-center gap-1 text-micro text-danger whitespace-nowrap">
        <AlertCircle size={12} />
        {l.voltas} {l.voltas === 1 ? "volta" : "voltas"}
      </span>
    );
  const selos = (l: LinhaDaFila) => (
    <>
      {l.prioridade !== "NORMAL" && <Prioridade nivel={nivelDoProcesso(l.prioridade)} />}
      {voltasDe(l)}
    </>
  );

  const prazos = (l: LinhaDaFila) => {
    const combinado = combinadoDe(l);
    return (
      <>
        <PrazoCelula prazo={l.prazo} />
        {combinado && l.prazoCombinado && (
          <span className={`block text-micro whitespace-nowrap ${COR_DO_PRAZO_COMBINADO[combinado.situacao]}`}>
            {combinado.texto} · {formatInstantDate(l.prazoCombinado)}
          </span>
        )}
      </>
    );
  };

  return (
    <>
      <CartoesNoCelular>
        {linhas.map((l) => (
          <Link key={l.id} href={enderecoDe("processo", { id: l.id, number: l.numero })} className="block">
            <Cartao className="hover:border-brand/40 transition-colors">
              <TopoDoCartao nome={l.empresaNome} />
              {corDaCapa(l.tipoCor) ? (
                <TipoDoProcesso linha={l} />
              ) : (
                <InfoDoCartao>
                  {l.tipoNome}
                  {l.titulo ? ` · ${l.titulo}` : ""}
                </InfoDoCartao>
              )}
              <InfoDoCartao>{l.etapasAgora.length > 0 ? l.etapasAgora.join(" · ") : "Nada liberado no roteiro"}</InfoDoCartao>
              <div className="mt-1.5">{prazos(l)}</div>
              {/* Situação em Selo (regra de 02/10 no Selo); a prioridade na
                  bandeira, fora do Selo (MEL-1067, 04/12/2026). */}
              <PeDoCartao>
                <Selo tom={tomDaVariante(SITUACAO_VARIANTE[l.situacao])}>{SITUACAO_LABEL[l.situacao]}</Selo>
                {selos(l)}
                <span className="ml-auto text-micro text-fg-muted">{l.responsavelNome ?? "Sem responsável"}</span>
              </PeDoCartao>
            </Cartao>
          </Link>
        ))}
      </CartoesNoCelular>

      <TabelaFiltravel
        linhas={linhas.map((l) => ({
          id: l.id,
          valores: {
            empresa: l.empresaNome,
            tipo: l.tipoNome,
            prioridade: PRIORIDADE_LABEL[l.prioridade],
            situacao: SITUACAO_LABEL[l.situacao],
            responsavel: l.responsavelNome ?? "",
            inicio: saoPauloParts(l.iniciadoEm).dateKey,
          },
        }))}
      >
        <TabelaNoDesktop padrao>
          <table className="w-full table-fixed min-w-[1054px]">
            <colgroup>
              <col />
              <col className="w-[112px]" />
              <col className="w-[190px]" />
              <col className="w-[160px]" />
              <col className="w-[144px]" />
              <col className="w-[104px]" />
              {/* Ações: o ícone do Quadro e o "Abrir" (03/12/2026, bug-1005). Com
                  96px, o "Abrir" saía da borda desde que o Quadro entrou. */}
              <col className="w-[132px]" />
            </colgroup>
            <thead>
              <tr className="border-b border-border text-micro font-semibold uppercase tracking-wide text-fg-muted">
                <th className="px-4 py-3">
                  <FiltroDaColuna
                    rotulo="Processo"
                    campos={[
                      { chave: "empresa", rotulo: "Empresa" },
                      { chave: "tipo", rotulo: "Tipo" },
                    ]}
                  />
                </th>
                <th className="px-4 py-3">
                  <FiltroDaColuna rotulo="Prioridade" chave="prioridade" />
                </th>
                <th className="px-4 py-3">Prazo</th>
                <th className="px-4 py-3">
                  <FiltroDaColuna rotulo="Situação" chave="situacao" />
                </th>
                <th className="px-4 py-3">
                  <FiltroDaColuna rotulo="Responsável" chave="responsavel" />
                </th>
                <th className="px-4 py-3">
                  <FiltroDaColuna rotulo="Início" chave="inicio" tipo="data" align="right" />
                </th>
                <th className="px-4 py-3">
                  <span className="sr-only">Ações</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {linhas.map((l) => (
                <LinhaFiltravel key={l.id} id={l.id} className="border-b border-border align-top">
                  <td className="px-4 py-3 min-w-0">
                    <Link
                      href={enderecoDe("processo", { id: l.id, number: l.numero })}
                      className="block font-semibold text-fg hover:text-brand transition-colors truncate"
                      title={l.empresaNome}
                    >
                      {l.empresaNome}
                    </Link>
                    <TipoDoProcesso linha={l} />
                    <span
                      className="block text-micro text-fg-muted truncate"
                      title={l.etapasAgora.join(" · ") || undefined}
                    >
                      {l.etapasAgora.length > 0 ? l.etapasAgora.join(" · ") : "Nada liberado no roteiro"}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Prioridade nivel={nivelDoProcesso(l.prioridade)} />
                      {voltasDe(l)}
                    </div>
                  </td>
                  <td className="px-4 py-3">{prazos(l)}</td>
                  <td className="px-4 py-3">
                    <Selo tom={tomDaVariante(SITUACAO_VARIANTE[l.situacao])}>{SITUACAO_LABEL[l.situacao]}</Selo>
                  </td>
                  <td className="px-4 py-3 text-fg-secondary truncate" title={l.responsavelNome ?? undefined}>
                    {l.responsavelNome ?? <span className="text-fg-muted">Sem responsável</span>}
                  </td>
                  <td className="px-4 py-3 text-fg-muted whitespace-nowrap">{formatInstantDate(l.iniciadoEm)}</td>
                  <td className="px-3 py-3">
                    <div className="flex items-center justify-end gap-1.5">
                      {/* O cartão do processo nos Quadros, aberto por cima da
                          lista (27/11/2026, funcionalidade-844). Só o ícone,
                          com a dica (03/12/2026, bug-1005): escrito, não
                          cabia ao lado do "Abrir". */}
                      {quadros?.[l.id] && (
                        <IconButton
                          href={quadros[l.id]}
                          size="sm"
                          aria-label={`Ver o processo nº ${l.numero} no quadro`}
                          title="Ver no quadro"
                        >
                          <SquareKanban size={14} aria-hidden />
                        </IconButton>
                      )}
                      <Button href={enderecoDe("processo", { id: l.id, number: l.numero })} variant="secondary" size="xs">
                        Abrir <ArrowRight size={12} />
                      </Button>
                    </div>
                  </td>
                </LinhaFiltravel>
              ))}
            </tbody>
          </table>
        </TabelaNoDesktop>
      </TabelaFiltravel>
    </>
  );
}
