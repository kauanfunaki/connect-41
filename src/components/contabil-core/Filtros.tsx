"use client";

import { useState } from "react";
import { flushSync } from "react-dom";
import { X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { CampoMes } from "@/components/ui/CampoMes";
import { CampoPeriodo } from "@/components/ui/CampoPeriodo";
import { CampoDeBusca } from "@/components/ui/CampoDeBusca";
import { FilterButton, FilterButtonSection } from "@/components/ui/FilterButton";
import { FormularioDeFiltro } from "@/components/shared/NavegacaoSemRecarregar";
import { dataBR, mesPorExtenso } from "@/lib/datas/calendario";
import type { FiltroDaTransacao } from "@/lib/contabil-core/filtroDaTransacao";

// Filtro por GET (mês, conta bancária e texto), sem recarregar a página: a URL guarda a seleção e o
// link pode ser mandado para outra pessoa.
//
// No padrão do Connect desde 02/12/2026 (MEL-978): a busca fica à vista (`CampoDeBusca`) e o resto mora no
// painel do botão Filtros, com o rótulo em caixa alta e um seletor por filtro. Eram rótulos de 11px sobre
// campos de 16px numa fileira. O que está filtrado aparece em etiquetas ao lado do botão, com o "x" que tira
// só aquele filtro.
//
// O painel só existe aberto, e a busca envia o formulário com ele fechado: os valores moram no estado e vão
// em campos ocultos, e os seletores do painel não têm `name`. Assim a busca leva junto o que já estava
// filtrado, como antes. Os nomes na URL não mudaram.

type Valores = {
  mes: string;
  de: string;
  ate: string;
  agencia: string;
  status: string;
  dc: string;
  vmin: string;
  vmax: string;
  por: string;
};

const ROTULO_DA_SITUACAO: Record<string, string> = { pendente: "Pendentes", processada: "Classificadas", erro: "Com erro" };
const ROTULO_DO_DC: Record<string, string> = { D: "Débito", C: "Crédito" };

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
  /** Na barra do casco da lista: o painel abre para a esquerda, preso à ponta direita do botão. */
  naBarra?: boolean;
}) {
  const inicial: Valores = {
    mes: mes ?? "",
    de: (periodo?.de ?? recorte?.de) ?? "",
    ate: (periodo?.ate ?? recorte?.ate) ?? "",
    agencia: agenciaId ?? "",
    status: status ?? "",
    dc: recorte?.dc ?? "",
    vmin: recorte?.valorMin?.replace(".", ",") ?? "",
    vmax: recorte?.valorMax?.replace(".", ",") ?? "",
    por: porPagina ? String(porPagina.valor) : "",
  };
  // O formulário remonta a cada troca da URL (`FormularioDeFiltro`), e o estado volta ao que está aplicado.
  const [v, setV] = useState<Valores>(inicial);
  const mudar = (campo: keyof Valores, valor: string) => setV((x) => ({ ...x, [campo]: valor }));

  const temMes = mes !== undefined;
  const temPeriodo = Boolean(periodo || recorte);
  const temAgencia = Boolean(agencias);
  const temSituacao = status !== undefined;
  const temRecorte = Boolean(recorte);
  const temPainel = temMes || temPeriodo || temAgencia || temSituacao || temRecorte || Boolean(porPagina);

  // As etiquetas do que está APLICADO (a URL), não do que se escolhe no painel antes de aplicar.
  const etiquetas: { chave: string; rotulo: string; valor: string; limpa?: (keyof Valores)[] }[] = [];
  if (temMes && inicial.mes) {
    const padrao = mesPadrao !== undefined && inicial.mes === mesPadrao;
    etiquetas.push({ chave: "mes", rotulo: "Competência", valor: mesPorExtenso(inicial.mes), limpa: padrao ? undefined : ["mes"] });
  }
  if (temPeriodo && (inicial.de || inicial.ate)) {
    const valor = inicial.de && inicial.ate ? `${dataBR(inicial.de)} a ${dataBR(inicial.ate)}` : inicial.de ? `desde ${dataBR(inicial.de)}` : `até ${dataBR(inicial.ate)}`;
    etiquetas.push({ chave: "periodo", rotulo: "Período", valor, limpa: ["de", "ate"] });
  }
  if (temAgencia && inicial.agencia) {
    etiquetas.push({ chave: "agencia", rotulo: "Conta", valor: agencias?.find((a) => a.value === inicial.agencia)?.label ?? inicial.agencia, limpa: ["agencia"] });
  }
  if (temSituacao && inicial.status) {
    etiquetas.push({ chave: "status", rotulo: "Situação", valor: ROTULO_DA_SITUACAO[inicial.status] ?? inicial.status, limpa: ["status"] });
  }
  if (temRecorte && inicial.dc) etiquetas.push({ chave: "dc", rotulo: "D/C", valor: ROTULO_DO_DC[inicial.dc] ?? inicial.dc, limpa: ["dc"] });
  if (temRecorte && (inicial.vmin || inicial.vmax)) {
    const valor = inicial.vmin && inicial.vmax ? `R$ ${inicial.vmin} a R$ ${inicial.vmax}` : inicial.vmin ? `a partir de R$ ${inicial.vmin}` : `até R$ ${inicial.vmax}`;
    etiquetas.push({ chave: "valor", rotulo: "Valor", valor, limpa: ["vmin", "vmax"] });
  }
  const ligados = etiquetas.filter((e) => e.limpa).length;

  // Tira os campos e envia na hora, como o "x" das etiquetas do `FiltrosDaTela`.
  function limparEEnviar(form: HTMLFormElement | null, campos: (keyof Valores)[]) {
    flushSync(() => setV((x) => ({ ...x, ...Object.fromEntries(campos.map((c) => [c, ""])) })));
    form?.requestSubmit();
  }

  return (
    <FormularioDeFiltro role="search" className={`flex flex-wrap items-center gap-2 ${naBarra ? "justify-end" : "mb-3"}`}>
      <input type="hidden" name="empresa" value={empresaId} />
      <input type="hidden" name="aba" value={aba} />
      {vista && <input type="hidden" name="vista" value={vista} />}
      {temMes && <input type="hidden" name="mes" value={v.mes} />}
      {temPeriodo && (
        <>
          <input type="hidden" name="de" value={v.de} />
          <input type="hidden" name="ate" value={v.ate} />
        </>
      )}
      {temAgencia && <input type="hidden" name="agencia" value={v.agencia} />}
      {temSituacao && <input type="hidden" name="status" value={v.status} />}
      {temRecorte && (
        <>
          <input type="hidden" name="dc" value={v.dc} />
          <input type="hidden" name="vmin" value={v.vmin} />
          <input type="hidden" name="vmax" value={v.vmax} />
        </>
      )}
      {porPagina && <input type="hidden" name="por" value={v.por} />}
      {busca !== undefined && (
        <CampoDeBusca compact name="busca" defaultValue={busca ?? ""} maxLength={100} aria-label="Buscar" placeholder="Buscar" className="w-64 max-w-full" />
      )}
      {temPainel && (
        <FilterButton activeCount={ligados} align={naBarra ? "right" : "left"} width={300}>
          {({ close }) => (
            <div className="space-y-3">
              {temMes && (
                <FilterButtonSection label="Competência">
                  <CampoMes value={v.mes} onChange={(x) => mudar("mes", x)} compact aria-label="Competência" className="w-full" />
                </FilterButtonSection>
              )}
              {temPeriodo && (
                <FilterButtonSection label="Período">
                  <CampoPeriodo de={v.de} ate={v.ate} onChange={(p) => setV((x) => ({ ...x, de: p.de, ate: p.ate }))} compact aria-label="Período" className="w-full" />
                </FilterButtonSection>
              )}
              {temAgencia && (
                <FilterButtonSection label="Conta bancária">
                  <Select compact value={v.agencia} onChange={(e) => mudar("agencia", e.target.value)} aria-label="Conta bancária" className="w-full">
                    <option value="">Todas</option>
                    {agencias?.map((a) => (
                      <option key={a.value} value={a.value}>
                        {a.label}
                      </option>
                    ))}
                  </Select>
                </FilterButtonSection>
              )}
              {temSituacao && (
                <FilterButtonSection label="Situação">
                  <Select compact value={v.status} onChange={(e) => mudar("status", e.target.value)} aria-label="Situação" className="w-full">
                    <option value="">Todas</option>
                    <option value="pendente">Pendentes</option>
                    <option value="processada">Classificadas</option>
                    <option value="erro">Com erro</option>
                  </Select>
                </FilterButtonSection>
              )}
              {temRecorte && (
                <>
                  <FilterButtonSection label="D/C">
                    <Select compact value={v.dc} onChange={(e) => mudar("dc", e.target.value)} aria-label="Débito ou crédito" className="w-full">
                      <option value="">Todos</option>
                      <option value="D">Débito</option>
                      <option value="C">Crédito</option>
                    </Select>
                  </FilterButtonSection>
                  <FilterButtonSection label="Valor">
                    <div className="flex items-center gap-2">
                      <Input compact inputMode="decimal" value={v.vmin} onChange={(e) => mudar("vmin", e.target.value)} placeholder="De" aria-label="Valor mínimo" prefix="R$" />
                      <Input compact inputMode="decimal" value={v.vmax} onChange={(e) => mudar("vmax", e.target.value)} placeholder="Até" aria-label="Valor máximo" prefix="R$" />
                    </div>
                  </FilterButtonSection>
                </>
              )}
              {porPagina && (
                <FilterButtonSection label="Linhas por página">
                  <Select compact value={v.por} onChange={(e) => mudar("por", e.target.value)} aria-label="Linhas por página" className="w-full">
                    {porPagina.opcoes.map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </Select>
                </FilterButtonSection>
              )}
              <div className="flex items-center justify-end gap-2 border-t border-border pt-3">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    // O que se escolheu e não se aplicou não vai junto na próxima busca.
                    setV(inicial);
                    close();
                  }}
                >
                  Cancelar
                </Button>
                <Button type="submit" size="sm">
                  Aplicar
                </Button>
              </div>
            </div>
          )}
        </FilterButton>
      )}
      {etiquetas.map((e) => (
        <span
          key={e.chave}
          className={`inline-flex h-7 items-center gap-1 rounded-full border pl-2.5 text-fs-2 text-fg ${e.limpa ? "border-brand/30 bg-brand-subtle pr-1" : "border-border bg-surface-2 pr-2.5"}`}
        >
          <span className="text-fg-muted">{e.rotulo}:</span>
          <span className="max-w-[220px] truncate font-medium">{e.valor}</span>
          {e.limpa && (
            <button
              type="button"
              onClick={(ev) => limparEEnviar(ev.currentTarget.form, e.limpa!)}
              aria-label={`Tirar o filtro de ${e.rotulo.toLowerCase()}`}
              className="inline-flex h-5 w-5 items-center justify-center rounded-full text-fg-muted hover:bg-surface-hover hover:text-fg"
            >
              <X size={12} aria-hidden />
            </button>
          )}
        </span>
      ))}
    </FormularioDeFiltro>
  );
}
