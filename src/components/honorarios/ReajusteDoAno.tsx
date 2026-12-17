"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarClock, CircleCheck, FileSignature, ListChecks, Percent } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { CampoForm } from "@/components/ui/CampoForm";
import { CampoNumero } from "@/components/ui/CampoNumero";
import { Checkbox } from "@/components/ui/Checkbox";
import { EmptyState } from "@/components/ui/EmptyState";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Selo, type TomDoSelo } from "@/components/ui/Selo";
import { useToast } from "@/components/ui/Toast";
import { useConfirm } from "@/components/ui/useConfirm";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { CabecalhoDeAcoes, TabelaPadrao } from "@/components/shared/ListaResponsiva";
import { useSelecaoDasLinhas } from "@/components/shared/useSelecaoDasLinhas";
import { formatarNumero } from "@/lib/format";
import { dataCurta, moeda } from "@/lib/honorarios/rotulos";
import { MESES, nomeDoMes, ROTULO_INDICE } from "@/lib/honorarios/contrato/regras";
import {
  dataDoReajuste,
  INDICES_COM_REAJUSTE,
  podeGravar,
  ROTULO_SITUACAO_DO_REAJUSTE,
  type IndiceComReajuste,
  type LinhaDoReajuste,
  type Percentuais,
  type SituacaoDoReajuste,
} from "@/lib/honorarios/contrato/reajuste";
import { gravarReajusteDoAno } from "@/app/(app)/honorarios/reajuste/actions";

// O reajuste do ano (06/12/2026, MEL-1149, alternativa A do ponto 19): a
// prévia de todas as empresas da data-base, com o valor novo pelo índice de
// cada contrato; grava o valor novo a partir do dia 1º do mês, e cada linha
// reajustada leva ao termo aditivo, que sai com o valor e o índice.

const TOM: Record<SituacaoDoReajuste, TomDoSelo> = {
  reajustar: "marca",
  recente: "atencao",
  ja_reajustado: "sucesso",
  sem_valor: "neutro",
  sem_percentual: "neutro",
};

type Props = {
  ano: number;
  mes: number;
  /** O percentual digitado de cada índice, como veio na URL. */
  textos: Record<IndiceComReajuste, string>;
  percentuais: Percentuais;
  linhas: LinhaDoReajuste[];
  podeAgir: boolean;
};

const paraPercentual = (n: number | null) => (n === null ? "—" : `${formatarNumero(n, 2)}%`);

export function ReajusteDoAno({ ano, mes, textos, percentuais, linhas, podeAgir }: Props) {
  const router = useRouter();
  const toast = useToast();
  const id = useId();
  const { dialog, requestConfirm } = useConfirm();
  const [mesEscolhido, setMes] = useState(String(mes));
  const [anoEscolhido, setAno] = useState(String(ano));
  const [pct, setPct] = useState<Record<IndiceComReajuste, string>>(textos);

  const gravaveis = podeAgir ? linhas.filter(podeGravar) : [];
  const [selecionadas, setSelecionadas] = useSelecaoDasLinhas(gravaveis.map((l) => l.companyId));
  const escolhidas = gravaveis.filter((l) => selecionadas.has(l.companyId));
  const aReajustar = gravaveis.filter((l) => l.situacao === "reajustar");
  const feitas = linhas.filter((l) => l.situacao === "ja_reajustado");
  const data = dataDoReajuste(ano, mes);
  const todas = gravaveis.length > 0 && escolhidas.length === gravaveis.length;

  function verPrevia(ev: React.FormEvent) {
    ev.preventDefault();
    const u = new URLSearchParams({ mes: mesEscolhido, ano: anoEscolhido });
    for (const i of INDICES_COM_REAJUSTE) if (pct[i].trim()) u.set(i, pct[i].trim());
    router.push(`/honorarios/reajuste?${u.toString()}`);
  }

  function alternar(companyId: string) {
    setSelecionadas((s) => {
      const n = new Set(s);
      if (n.has(companyId)) n.delete(companyId);
      else n.add(companyId);
      return n;
    });
  }

  function gravar() {
    const atual = escolhidas.reduce((s, l) => s + (l.atual?.valor ?? 0), 0);
    const novo = escolhidas.reduce((s, l) => s + (l.novo ?? 0), 0);
    requestConfirm(
      {
        title: `Gravar ${escolhidas.length === 1 ? "1 reajuste" : `${escolhidas.length} reajustes`}?`,
        description: `O valor novo passa a valer em ${dataCurta(data)}: de ${moeda(atual)} para ${moeda(novo)} por mês, somadas as empresas escolhidas. O Acessórias recebe pelo "Atualizar" da tela Honorários quando o valor começar a valer.`,
        confirmLabel: "Gravar reajustes",
      },
      async () => {
        const r = await gravarReajusteDoAno({ ano, mes, percentuais, companyIds: escolhidas.map((l) => l.companyId) });
        if (!r.ok) return { error: r.erro };
        setSelecionadas(new Set());
        toast.success(r.mensagem ?? "Reajustes gravados.");
      },
    );
  }

  const lote = escolhidas.length > 0 && (
    <>
      <span className="inline-flex items-center gap-2.5">
        <Checkbox checked onChange={() => setSelecionadas(new Set())} aria-label="Desmarcar todas" />
        <span aria-live="polite" className="font-semibold text-fg">
          {escolhidas.length} {escolhidas.length === 1 ? "selecionada" : "selecionadas"}
        </span>
      </span>
      <Button variant="ghost" size="xs" onClick={() => setSelecionadas(new Set())}>
        Limpar
      </Button>
      <span className="ml-auto">
        <Button size="sm" onClick={gravar}>
          Gravar {escolhidas.length === 1 ? "1 reajuste" : `${escolhidas.length} reajustes`}
        </Button>
      </span>
    </>
  );

  return (
    <>
      <Card as="section" aria-label="Mês e índices do reajuste" className="mb-4 p-5">
        <form onSubmit={verPrevia} className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-6">
          <CampoForm label="Data-base" htmlFor={`${id}-mes`}>
            <Select id={`${id}-mes`} value={mesEscolhido} onChange={(ev) => setMes(ev.target.value)}>
              {MESES.map((m, i) => (
                <option key={m} value={String(i + 1)}>
                  {m}
                </option>
              ))}
            </Select>
          </CampoForm>
          <CampoForm label="Ano" htmlFor={`${id}-ano`}>
            <CampoNumero id={`${id}-ano`} min={2020} max={2100} value={anoEscolhido} onChange={(ev) => setAno(ev.target.value)} />
          </CampoForm>
          {INDICES_COM_REAJUSTE.map((i) => (
            <CampoForm key={i} label={`${ROTULO_INDICE[i]} em 12 meses (%)`} htmlFor={`${id}-${i}`}>
              <Input id={`${id}-${i}`} inputMode="decimal" placeholder="4,83" value={pct[i]} onChange={(ev) => setPct((p) => ({ ...p, [i]: ev.target.value }))} />
            </CampoForm>
          ))}
          <Button type="submit" variant="secondary">
            Ver prévia
          </Button>
        </form>
      </Card>

      <FaixaDeTotais
        itens={[
          { rotulo: `Data-base em ${nomeDoMes(mes)}`, valor: formatarNumero(linhas.length, 0), icone: <CalendarClock />, detalhe: `valor novo desde ${dataCurta(data)}` },
          { rotulo: "A reajustar", valor: formatarNumero(aReajustar.length, 0), icone: <ListChecks />, tom: aReajustar.length > 0 ? "text-warning-fg" : undefined },
          { rotulo: "Já reajustados", valor: formatarNumero(feitas.length, 0), icone: <CircleCheck />, tom: feitas.length > 0 ? "text-success-fg" : undefined },
          {
            rotulo: "Índices informados",
            valor: formatarNumero(INDICES_COM_REAJUSTE.filter((i) => percentuais[i] !== undefined).length, 0),
            icone: <Percent />,
            detalhe: INDICES_COM_REAJUSTE.filter((i) => percentuais[i] !== undefined)
              .map((i) => `${ROTULO_INDICE[i]} ${paraPercentual(percentuais[i] ?? null)}`)
              .join(" · ") || "informe acima",
          },
        ]}
      />

      <CascoDaTabela
        contagem={contarItens(linhas.length, "empresa", "empresas")}
        acoes={
          aReajustar.length > 0 && escolhidas.length === 0 ? (
            <Button variant="secondary" size="sm" onClick={() => setSelecionadas(new Set(aReajustar.map((l) => l.companyId)))}>
              Selecionar as {aReajustar.length} a reajustar
            </Button>
          ) : undefined
        }
        lote={lote || undefined}
      >
        {linhas.length === 0 ? (
          <div className="c41-sem-linhas">
            <EmptyState
              icon={<FileSignature />}
              title={`Nenhum contrato com data-base em ${nomeDoMes(mes)}`}
              description="Só entram os contratos do honorário com o índice de reajuste e a data-base neste mês."
            />
          </div>
        ) : (
          <TabelaPadrao>
            <table className="w-full min-w-4xl">
              <thead>
                <tr className="whitespace-nowrap">
                  {gravaveis.length > 0 && (
                    <th className="w-11">
                      <Checkbox checked={todas} onChange={() => setSelecionadas(todas ? new Set() : new Set(gravaveis.map((l) => l.companyId)))} aria-label="Selecionar todas as que dá para reajustar" />
                    </th>
                  )}
                  <th>Empresa</th>
                  <th>Índice</th>
                  <th>Valor atual</th>
                  <th>Valor novo</th>
                  <th>Situação</th>
                  <CabecalhoDeAcoes />
                </tr>
              </thead>
              <tbody>
                {linhas.map((l) => {
                  const marcavel = gravaveis.some((g) => g.companyId === l.companyId);
                  const marcada = marcavel && selecionadas.has(l.companyId);
                  return (
                    <tr key={l.companyId} className={marcada ? "bg-selected-bg" : undefined}>
                      {gravaveis.length > 0 && (
                        <td>{marcavel && <Checkbox checked={marcada} onChange={() => alternar(l.companyId)} aria-label={`Selecionar ${l.nome} para o reajuste`} />}</td>
                      )}
                      <td>
                        <Link href={`/honorarios/empresa/${l.companyId}`} className="font-medium text-fg hover:underline">
                          {l.nome}
                        </Link>
                      </td>
                      <td className="whitespace-nowrap">
                        {ROTULO_INDICE[l.indice]}
                        {l.percentual !== null && <span className="block text-micro text-fg-muted">{paraPercentual(l.percentual)}</span>}
                      </td>
                      <td className="whitespace-nowrap tabular-nums">
                        {moeda(l.atual?.valor ?? null)}
                        {l.atual && <span className="block text-micro text-fg-muted">desde {dataCurta(l.atual.desde)}</span>}
                      </td>
                      <td className="whitespace-nowrap font-semibold tabular-nums">{moeda(l.novo)}</td>
                      <td>
                        <Selo tom={TOM[l.situacao]}>{ROTULO_SITUACAO_DO_REAJUSTE[l.situacao]}</Selo>
                      </td>
                      <td>
                        {l.situacao === "ja_reajustado" ? (
                          <Button href={`/honorarios/termo/${l.companyId}`} variant="secondary" size="xs">
                            Gerar termo
                          </Button>
                        ) : (
                          <Button href={`/honorarios/empresa/${l.companyId}`} variant="ghost" size="xs">
                            Contrato
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TabelaPadrao>
        )}
      </CascoDaTabela>
      {dialog}
    </>
  );
}
