"use client";

import { Fragment, useId, useMemo, useRef, useState } from "react";
import { Download, ListChecks, Search } from "lucide-react";
import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { CampoForm } from "@/components/ui/CampoForm";
import { CampoDeBusca } from "@/components/ui/CampoDeBusca";
import { Checkbox } from "@/components/ui/Checkbox";
import { EmptyState } from "@/components/ui/EmptyState";
import { Selo } from "@/components/ui/Selo";
import { useToast } from "@/components/ui/Toast";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { COLUNA_PELO_CONTEUDO, TabelaPadrao } from "@/components/shared/ListaResponsiva";
import { SearchableSelect, type Opcao } from "@/components/shared/SearchableSelect";
import { formatDateBR, formatMoney } from "@/lib/contabil-core/extratoSispag/money";
import { DIVERGENT, RULE_LABEL, SITUATION_LABEL, SITUATIONS, type Situation, type SispagResult } from "@/lib/contabil-core/extratoSispag/tipos";
import { indexResult, itemMatches, itemMovements, itemPayments } from "@/lib/contabil-core/extratoSispag/view";

// Extrato × SISPAG (09/12/2026, porte do contabil-front `9d2849d7`, `bb089b32` e `033f323b`, que trouxeram a tela
// do Concilia BPO): a consulta de pagamentos do SISPAG contra o extrato do Itaú, dia a dia. O extrato é o já
// importado na conta (o padrão) ou um arquivo lido na hora. Não grava nada: o resultado fica na tela e na planilha
// de conferência, que sai igual à do BPO.

const TOM: Record<Situation, "sucesso" | "atencao" | "perigo" | "neutro" | "marca"> = {
  matched: "sucesso",
  returned: "neutro",
  returnedDone: "perigo",
  statementOnly: "perigo",
  reportOnly: "perigo",
  returnUnmatched: "perigo",
  otherModality: "marca",
  notDone: "neutro",
};

export function ExtratoSispag({ empresaId, agencias }: { empresaId: string; agencias: Opcao[] }) {
  const base = useId();
  const sispagRef = useRef<HTMLInputElement>(null);
  const extratoRef = useRef<HTMLInputElement>(null);
  const [agenciaId, setAgenciaId] = useState(agencias.length === 1 ? agencias[0].value : "");
  const [doArquivo, setDoArquivo] = useState(false);
  const [carregando, setCarregando] = useState<"" | "conferir" | "planilha">("");
  const [erro, setErro] = useState<string | null>(null);
  const [resposta, setResposta] = useState<{ resultado: SispagResult; avisos: string[] } | null>(null);
  const [filtro, setFiltro] = useState<Situation | "divergentes" | "todas">("divergentes");
  const [busca, setBusca] = useState("");
  const [aberto, setAberto] = useState<string | null>(null);
  const toast = useToast();

  function formulario(formato: "json" | "xlsx"): FormData | null {
    const sispag = sispagRef.current?.files?.[0];
    const extrato = extratoRef.current?.files?.[0];
    if (!agenciaId) return (setErro("Escolha a conta bancária."), null);
    if (!sispag) return (setErro("Escolha a consulta de pagamentos do SISPAG."), null);
    if (doArquivo && !extrato) return (setErro("Escolha o arquivo do extrato, ou use o extrato importado na conta."), null);
    const form = new FormData();
    form.set("empresaId", empresaId);
    form.set("agenciaId", agenciaId);
    form.set("sispag", sispag);
    if (doArquivo && extrato) form.set("extrato", extrato);
    form.set("formato", formato);
    return form;
  }

  async function conferir() {
    setErro(null);
    setResposta(null);
    const form = formulario("json");
    if (!form) return;
    setCarregando("conferir");
    const resp = await fetch("/api/contabil-core/extrato-sispag", { method: "POST", body: form }).catch(() => null);
    setCarregando("");
    const corpo = (await resp?.json().catch(() => null)) as { resultado?: SispagResult; avisos?: string[]; error?: string } | null;
    if (!resp?.ok || !corpo?.resultado) return setErro(corpo?.error ?? "Não deu para conferir os arquivos. Tente de novo.");
    setResposta({ resultado: corpo.resultado, avisos: corpo.avisos ?? [] });
    const divergentes = corpo.resultado.items.filter((i) => DIVERGENT.includes(i.situation)).length;
    setFiltro(divergentes ? "divergentes" : "todas");
  }

  async function baixar() {
    const form = formulario("xlsx");
    if (!form) return;
    setCarregando("planilha");
    const resp = await fetch("/api/contabil-core/extrato-sispag", { method: "POST", body: form }).catch(() => null);
    setCarregando("");
    if (!resp?.ok) {
      const corpo = (await resp?.json().catch(() => null)) as { error?: string } | null;
      return toast.error(corpo?.error ?? "Não deu para gerar a planilha.");
    }
    const nome = decodeURIComponent(/filename\*=UTF-8''([^;]+)/.exec(resp.headers.get("Content-Disposition") ?? "")?.[1] ?? "Conferência SISPAG.xlsx");
    const url = URL.createObjectURL(await resp.blob());
    const a = document.createElement("a");
    a.href = url;
    a.download = nome;
    a.click();
    URL.revokeObjectURL(url);
  }

  const r = resposta?.resultado ?? null;
  const indice = useMemo(() => (r ? indexResult(r) : null), [r]);
  const contagem = useMemo(() => {
    const c = new Map<Situation, number>();
    for (const i of r?.items ?? []) c.set(i.situation, (c.get(i.situation) ?? 0) + 1);
    return c;
  }, [r]);
  const itens = useMemo(() => {
    if (!r || !indice) return [];
    return r.items
      .filter((i) => (filtro === "todas" ? true : filtro === "divergentes" ? DIVERGENT.includes(i.situation) : i.situation === filtro))
      .filter((i) => !busca.trim() || itemMatches(i, indice, busca))
      .sort((a, b) => SITUATIONS.indexOf(a.situation) - SITUATIONS.indexOf(b.situation) || a.date.localeCompare(b.date));
  }, [r, indice, filtro, busca]);
  const divergentes = r ? r.items.filter((i) => DIVERGENT.includes(i.situation)).length : 0;

  return (
    <div className="flex flex-col gap-4">
      <Aviso tom="info">
        Confere a consulta de pagamentos do SISPAG com o extrato do Itaú, dia a dia, com as regras da ferramenta do BPO. Não grava nada: não mexe em
        lançamentos, regras, classificação nem no NEO.
      </Aviso>
      <div className="grid gap-4 lg:grid-cols-3 lg:items-end">
        <CampoForm label="Conta bancária" htmlFor={`${base}-ag`} required>
          <SearchableSelect id={`${base}-ag`} name="agenciaId" options={agencias} defaultValue={agenciaId} onChange={setAgenciaId} placeholder="Escolha a conta" />
        </CampoForm>
        <CampoForm label="Consulta de pagamentos do SISPAG" htmlFor={`${base}-sp`} required dica="Exportada do Itaú Empresas: Excel (.xls ou .xlsx) ou PDF.">
          <input id={`${base}-sp`} ref={sispagRef} type="file" accept=".xls,.xlsx,.pdf,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/pdf" className="block w-full text-ui" />
        </CampoForm>
        <div className="flex flex-col gap-2">
          <Checkbox checked={doArquivo} onChange={(e) => setDoArquivo(e.target.checked)} label="Usar um arquivo do extrato em vez do extrato importado" />
          {doArquivo && (
            <input
              ref={extratoRef}
              type="file"
              aria-label="Arquivo do extrato do Itaú"
              accept=".pdf,.ofx,.ofc,.xls,.xlsx,application/pdf,application/x-ofx,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="block w-full text-ui"
            />
          )}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={conferir} loading={carregando === "conferir"} loadingLabel="Conferindo…" disabled={!!carregando}>
          <Search size={14} aria-hidden /> Conferir
        </Button>
        {r && (
          <Button type="button" variant="secondary" onClick={baixar} loading={carregando === "planilha"} loadingLabel="Gerando…" disabled={!!carregando}>
            <Download size={14} aria-hidden /> Planilha de conferência
          </Button>
        )}
      </div>
      {erro && (
        <p role="alert" className="text-helper text-danger">
          {erro}
        </p>
      )}

      {r && indice && (
        <div className="flex flex-col gap-3">
          {resposta!.avisos.length > 0 && (
            <Aviso tom="atencao">
              <ul className="list-disc space-y-1 pl-4">
                {resposta!.avisos.map((a) => (
                  <li key={a}>{a}</li>
                ))}
              </ul>
            </Aviso>
          )}
          <Aviso tom={divergentes ? "atencao" : "sucesso"}>
            {formatDateBR(r.period.start)} a {formatDateBR(r.period.end)}: débitos do SISPAG no extrato {formatMoney(r.totals.debits)}, pagamentos efetuados{" "}
            {formatMoney(r.totals.done)}, devoluções {formatMoney(r.totals.returns)}, diferença {formatMoney(r.totals.difference)}.{" "}
            {divergentes ? `${divergentes} item(ns) para conferir.` : "Extrato e relatório fecham."}
          </Aviso>
          <CascoDaTabela
            contagem={contarItens(itens.length, "item", "itens")}
            recortes={
              <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filtrar por situação">
                {[
                  { chave: "divergentes" as const, rotulo: `Para conferir (${divergentes})` },
                  { chave: "todas" as const, rotulo: `Todas (${r.items.length})` },
                  ...SITUATIONS.filter((s) => contagem.get(s)).map((s) => ({ chave: s, rotulo: `${SITUATION_LABEL[s]} (${contagem.get(s)})` })),
                ].map((f) => (
                  <Button key={f.chave} type="button" size="xs" variant={filtro === f.chave ? "primary" : "secondary"} aria-pressed={filtro === f.chave} onClick={() => setFiltro(f.chave)}>
                    {f.rotulo}
                  </Button>
                ))}
              </div>
            }
            busca={
              <div className="w-64 max-w-full">
                <CampoDeBusca compact aria-label="Buscar favorecido, histórico ou valor" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Favorecido, histórico ou valor" />
              </div>
            }
          >
            {!itens.length ? (
              <EmptyState icon={<ListChecks />} title="Nada nesta seleção." />
            ) : (
              <TabelaPadrao>
                <table className="w-full min-w-225">
                  <thead>
                    <tr>
                      <th className={COLUNA_PELO_CONTEUDO}>Data</th>
                      <th className={COLUNA_PELO_CONTEUDO}>Situação</th>
                      <th>Como casou</th>
                      <th className={COLUNA_PELO_CONTEUDO}>Extrato</th>
                      <th className={COLUNA_PELO_CONTEUDO}>SISPAG</th>
                      <th>Observação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {itens.map((i) => (
                      <Fragment key={i.id}>
                        <tr
                          className="cursor-pointer border-t border-border/60"
                          onClick={(e) => {
                            // O clique dentro do detalhe aberto não fecha a linha.
                            if ((e.target as HTMLElement).closest("[data-detalhe]")) return;
                            setAberto(aberto === i.id ? null : i.id);
                          }}
                        >
                          <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{formatDateBR(i.date)}</td>
                          <td className={COLUNA_PELO_CONTEUDO}>
                            <Selo tom={TOM[i.situation]}>{SITUATION_LABEL[i.situation]}</Selo>
                          </td>
                          <td>{RULE_LABEL[i.rule]}</td>
                          <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{i.movementIds.length ? formatMoney(i.statementAmount) : "—"}</td>
                          <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{i.paymentIds.length ? formatMoney(i.reportAmount) : "—"}</td>
                          <td>
                            {i.note}
                            {i.hint && <span className="block text-helper text-fg-muted">{i.hint}</span>}
                            <Button
                              type="button"
                              variant="link"
                              size="xs"
                              className="mt-1"
                              aria-expanded={aberto === i.id}
                              onClick={(e) => {
                                e.stopPropagation();
                                setAberto(aberto === i.id ? null : i.id);
                              }}
                            >
                              {aberto === i.id ? "Fechar o detalhe" : `Ver ${i.movementIds.length} linha(s) do extrato e ${i.paymentIds.length} pagamento(s)`}
                            </Button>
                            {/* O detalhe abre aqui, na célula da observação (18/12/2026): era uma linha
                                com colSpan na largura toda, que o casco não aceita. */}
                            {aberto === i.id && (
                              <div className="mt-2 grid gap-3 rounded-md bg-surface-2 p-3 text-left" data-detalhe>
                                <div>
                                  <p className="text-label font-medium">Extrato</p>
                                  <ul className="text-helper">
                                    {itemMovements(i, indice).map((m) => (
                                      <li key={m.id} className="flex justify-between gap-3 border-b border-border/60 py-1">
                                        <span>
                                          {formatDateBR(m.date)} · {m.description}
                                        </span>
                                        <span className="tabular-nums">{formatMoney(m.amount)}</span>
                                      </li>
                                    ))}
                                    {!i.movementIds.length && <li className="text-fg-muted">Sem linha no extrato.</li>}
                                  </ul>
                                </div>
                                <div>
                                  <p className="text-label font-medium">Pagamentos do SISPAG</p>
                                  <ul className="text-helper">
                                    {itemPayments(i, indice).map((p) => (
                                      <li key={p.id} className="flex justify-between gap-3 border-b border-border/60 py-1">
                                        <span>
                                          {formatDateBR(p.date)} · {p.payee} · {p.type} · {p.status} (linha {p.row})
                                        </span>
                                        <span className="tabular-nums">{formatMoney(p.amount)}</span>
                                      </li>
                                    ))}
                                    {!i.paymentIds.length && <li className="text-fg-muted">Sem pagamento no relatório.</li>}
                                  </ul>
                                </div>
                              </div>
                            )}
                          </td>
                        </tr>
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              </TabelaPadrao>
            )}
          </CascoDaTabela>
        </div>
      )}
    </div>
  );
}
