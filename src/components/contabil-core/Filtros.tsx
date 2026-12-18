"use client";

import { useId } from "react";
import { Select } from "@/components/ui/Select";
import { CampoDeBusca } from "@/components/ui/CampoDeBusca";
import { FiltrosDaTela, type CampoDeFiltro } from "@/components/shared/FiltrosDaTela";
import { FormularioDeFiltro } from "@/components/shared/NavegacaoSemRecarregar";
import { PilulaDeCompetencia, PilulaDePeriodo } from "@/components/shared/PilulasDeData";
import type { FiltroDaTransacao } from "@/lib/contabil-core/filtroDaTransacao";

// Filtro por GET (mês, conta bancária e texto), sem recarregar a página: a URL guarda a seleção e o
// link pode ser mandado para outra pessoa.
//
// No padrão do Connect desde 02/12/2026 (MEL-978): a busca fica à vista (`CampoDeBusca`) e o resto mora no
// painel do botão Filtros. O que está filtrado aparece em etiquetas ao lado do botão, com o "x" que tira
// só aquele filtro.
//
// Desde 18/12/2026 (MEL-1473, lote 4) o painel é o `FiltrosDaTela`, pela URL: cada escolha vai na hora, sem o
// "Aplicar", e a faixa de valor são dois campos digitados ("Valor de", "Valor até"), que aplicam com Enter. Os
// nomes na URL não mudaram. A busca continua no formulário, que leva nos campos ocultos o que já está
// filtrado. "Linhas por página" não é filtro: saiu do painel e virou um seletor à parte, no fim da fileira.
//
// A competência e o período saíram do painel (08/12/2026, MEL-1214): são as pílulas de data ao lado do
// Filtros (`PilulasDeData`), que vão para a URL na hora, sem o "Aplicar", e dizem o que está escolhido no
// lugar da etiqueta. Os mesmos `mes`, `de` e `ate` na URL; o "Todas"/"Qualquer data" da pílula tira o filtro.

export function Filtros({
  empresaId,
  aba,
  mes,
  mesPadrao,
  agenciaId,
  agencias,
  busca,
  status,
  vista,
  periodo,
  recorte,
  porPagina,
  naBarra = false,
}: {
  empresaId: string;
  aba: string;
  mes?: string | null;
  /** O mês que a tela mostra sem filtro (o Painel abre na competência atual): ele não conta como filtro ligado. */
  mesPadrao?: string;
  agenciaId?: string | null;
  agencias?: { value: string; label: string }[];
  busca?: string | null;
  /** Mostra o filtro de situação da transação (aba Extrato). */
  status?: string | null;
  /** A vista da aba que o filtro mantém (Fase D1: "conflitos" na aba NEO). */
  vista?: string | null;
  /** O período em datas, "de" e "ate" (Fase D2: aba Relatórios). */
  periodo?: { de: string | null; ate: string | null };
  /** D/C, período e faixa de valor sobre a transação (01/12/2026: Extrato e NEO, como no original). */
  recorte?: FiltroDaTransacao;
  /** O seletor de quantas linhas por página (aba Extrato). */
  porPagina?: { valor: number; opcoes: readonly number[] };
  /** Na barra do casco da lista. */
  naBarra?: boolean;
}) {
  const idDoFormulario = useId();
  // Os da URL, nas pílulas (e em campos ocultos, para a busca levar junto).
  const mesAplicado = mes ?? "";
  const deAplicado = (periodo?.de ?? recorte?.de) ?? "";
  const ateAplicado = (periodo?.ate ?? recorte?.ate) ?? "";
  const vminAplicado = recorte?.valorMin?.replace(".", ",") ?? "";
  const vmaxAplicado = recorte?.valorMax?.replace(".", ",") ?? "";

  const temMes = mes !== undefined;
  const temPeriodo = Boolean(periodo || recorte);
  const temAgencia = Boolean(agencias);
  const temSituacao = status !== undefined;
  const temRecorte = Boolean(recorte);

  const campos: CampoDeFiltro[] = [
    ...(temAgencia ? [{ chave: "agencia", rotulo: "Conta bancária", opcoes: agencias ?? [], vazioLabel: "Todas" }] : []),
    ...(temSituacao
      ? [
          {
            chave: "status",
            rotulo: "Situação",
            vazioLabel: "Todas",
            opcoes: [
              { value: "pendente", label: "Pendentes" },
              { value: "processada", label: "Classificadas" },
              { value: "erro", label: "Com erro" },
            ],
          },
        ]
      : []),
    ...(temRecorte
      ? [
          {
            chave: "dc",
            rotulo: "D/C",
            vazioLabel: "Todos",
            opcoes: [
              { value: "D", label: "Débito" },
              { value: "C", label: "Crédito" },
            ],
          },
          { chave: "vmin", rotulo: "Valor de", opcoes: [], tipo: "texto" as const, placeholder: "R$ 0,00" },
          { chave: "vmax", rotulo: "Valor até", opcoes: [], tipo: "texto" as const, placeholder: "R$ 0,00" },
        ]
      : []),
  ];

  return (
    <div role="search" className={`flex flex-wrap items-center gap-2 ${naBarra ? "justify-end" : "mb-3"}`}>
      {/* O formulário só leva a busca e o "Linhas por página"; o resto vai junto nos campos ocultos. */}
      <FormularioDeFiltro id={idDoFormulario} className="contents">
        <input type="hidden" name="empresa" value={empresaId} />
        <input type="hidden" name="aba" value={aba} />
        {vista && <input type="hidden" name="vista" value={vista} />}
        {temMes && <input type="hidden" name="mes" value={mesAplicado} />}
        {temPeriodo && (
          <>
            <input type="hidden" name="de" value={deAplicado} />
            <input type="hidden" name="ate" value={ateAplicado} />
          </>
        )}
        {temAgencia && <input type="hidden" name="agencia" value={agenciaId ?? ""} />}
        {temSituacao && <input type="hidden" name="status" value={status ?? ""} />}
        {temRecorte && (
          <>
            <input type="hidden" name="dc" value={recorte?.dc ?? ""} />
            <input type="hidden" name="vmin" value={vminAplicado} />
            <input type="hidden" name="vmax" value={vmaxAplicado} />
          </>
        )}
        {busca !== undefined && (
          <CampoDeBusca compact name="busca" defaultValue={busca ?? ""} maxLength={100} aria-label="Buscar" placeholder="Buscar" className="w-64 max-w-full" />
        )}
      </FormularioDeFiltro>
      {campos.length > 0 && <FiltrosDaTela campos={campos} naBarra={naBarra} />}
      {temMes && (
        <PilulaDeCompetencia
          intervalo={false}
          de={mesAplicado}
          nomeDe="mes"
          // O mês que a tela abre (o Painel, na competência atual) não acende; sem ele, o mês é opcional e "Todas" o tira.
          ligada={mesPadrao !== undefined ? mesAplicado !== mesPadrao : undefined}
          vazio={mesPadrao === undefined ? "Todas" : undefined}
        />
      )}
      {temPeriodo && <PilulaDePeriodo de={deAplicado} ate={ateAplicado} vazio="Qualquer data" />}
      {porPagina && (
        // Fora do painel: muda o tamanho da página, não o que a lista mostra. Vai pelo mesmo formulário.
        <Select
          key={porPagina.valor}
          compact
          form={idDoFormulario}
          name="por"
          defaultValue={String(porPagina.valor)}
          onChange={(e) => e.currentTarget.form?.requestSubmit()}
          aria-label="Linhas por página"
        >
          {porPagina.opcoes.map((n) => (
            <option key={n} value={n}>
              {n} por página
            </option>
          ))}
        </Select>
      )}
    </div>
  );
}
