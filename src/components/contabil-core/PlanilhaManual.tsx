"use client";

import { useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Download, Upload } from "lucide-react";
import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { CampoForm } from "@/components/ui/CampoForm";
import { Checkbox } from "@/components/ui/Checkbox";
import { TabelaPadrao } from "@/components/shared/ListaResponsiva";
import { useToast } from "@/components/ui/Toast";
import { SearchableSelect, type Opcao } from "@/components/shared/SearchableSelect";
import type { PreviaDaPlanilhaManual } from "@/lib/contabil-core/servidor/importacao";
import { moeda } from "@/lib/contabil-core/tela";

// A planilha manual no lugar do extrato do banco (09/12/2026, porte da aba "Planilha manual" do contabil-front
// `3ca3a45b`). O escritório digita os lançamentos no modelo (DATA, HISTORICO, VALOR, SALDO) e importa no lugar
// do extrato. Ao escolher o arquivo, a planilha é validada sem gravar: com problema, a tabela diz linha, coluna e
// o que corrigir, e nada é importado; válida, mostra o resumo e os avisos. Importar só depois de marcar que
// conferiu com o extrato do banco (vai para a auditoria).

const dataBr = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

export function PlanilhaManual({ empresaId, agencias }: { empresaId: string; agencias: Opcao[] }) {
  const base = useId();
  const arquivoRef = useRef<HTMLInputElement>(null);
  const [agenciaId, setAgenciaId] = useState(agencias.length === 1 ? agencias[0].value : "");
  const [conferindo, setConferindo] = useState(false);
  const [importando, setImportando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [previa, setPrevia] = useState<PreviaDaPlanilhaManual | null>(null);
  const [ciente, setCiente] = useState(false);
  const router = useRouter();
  const toast = useToast();

  function formulario(acao: "previa" | "importar"): FormData | null {
    const arquivo = arquivoRef.current?.files?.[0];
    if (!agenciaId) {
      setErro("Escolha a conta bancária da planilha.");
      return null;
    }
    if (!arquivo) {
      setErro("Escolha a planilha.");
      return null;
    }
    const form = new FormData();
    form.set("acao", acao);
    form.set("empresaId", empresaId);
    form.set("agenciaId", agenciaId);
    form.set("arquivo", arquivo);
    if (acao === "importar" && ciente) form.set("cienteDoRisco", "1");
    return form;
  }

  // Valida sozinho ao escolher o arquivo (ou trocar a conta, que muda o aviso de transações no período).
  async function conferir() {
    setErro(null);
    setPrevia(null);
    setCiente(false);
    if (!arquivoRef.current?.files?.[0] || !agenciaId) return;
    const form = formulario("previa");
    if (!form) return;
    setConferindo(true);
    const resp = await fetch("/api/contabil-core/planilha-manual", { method: "POST", body: form }).catch(() => null);
    setConferindo(false);
    const corpo = (await resp?.json().catch(() => null)) as { previa?: PreviaDaPlanilhaManual; error?: string } | null;
    if (!resp?.ok || !corpo?.previa) return setErro(corpo?.error ?? "Não deu para conferir a planilha. Tente de novo.");
    setPrevia(corpo.previa);
  }

  async function importar() {
    setErro(null);
    const form = formulario("importar");
    if (!form) return;
    setImportando(true);
    const resp = await fetch("/api/contabil-core/planilha-manual", { method: "POST", body: form }).catch(() => null);
    setImportando(false);
    const corpo = (await resp?.json().catch(() => null)) as { importadas?: number; duplicadas?: number; error?: string } | null;
    if (!resp?.ok || !corpo) return setErro(corpo?.error ?? "Não deu para importar a planilha. Tente de novo.");
    toast.success(`Planilha importada: ${corpo.importadas ?? 0} lançamento(s)${corpo.duplicadas ? `, ${corpo.duplicadas} já existia(m)` : ""}.`);
    setPrevia(null);
    setCiente(false);
    if (arquivoRef.current) arquivoRef.current.value = "";
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-3">
      <Aviso tom="atencao">
        A planilha manual substitui o extrato do banco e é digitada à mão. O sistema confere o formato e, quando informado, o saldo, mas não tem como
        saber se o conteúdo corresponde ao que aconteceu na conta. Use o modelo e confira com o extrato antes de importar.
      </Aviso>
      <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <CampoForm label="Conta bancária" htmlFor={`${base}-ag`} required>
          <SearchableSelect
            id={`${base}-ag`}
            name="agenciaId"
            options={agencias}
            defaultValue={agenciaId}
            onChange={(v) => {
              setAgenciaId(v);
              setPrevia(null);
            }}
            placeholder="Escolha a conta"
          />
        </CampoForm>
        <CampoForm label="Planilha" htmlFor={`${base}-arq`} required dica="O modelo preenchido: .xlsx, .xls ou .csv. Até 5.000 lançamentos.">
          <input
            id={`${base}-arq`}
            ref={arquivoRef}
            type="file"
            accept=".xlsx,.xlsm,.xls,.csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
            className="block w-full text-ui"
            onChange={conferir}
          />
        </CampoForm>
        <Button href="/api/contabil-core/planilha-manual" variant="secondary">
          <Download size={14} aria-hidden /> Baixar modelo
        </Button>
      </div>

      {conferindo && <p className="text-ui text-fg-muted">Conferindo a planilha…</p>}
      {erro && (
        <p role="alert" className="text-helper text-danger">
          {erro}
        </p>
      )}

      {previa && !previa.valido && (
        <div className="flex flex-col gap-2">
          <Aviso tom="perigo">
            A planilha tem {previa.erros.length} problema(s) e nada foi importado. Corrija tudo na planilha e escolha o arquivo de novo.
          </Aviso>
          <TabelaPadrao>
            <table className="w-full text-ui">
              <thead>
                <tr className="text-left text-label text-fg-muted">
                  <th className="py-2 pr-3 font-medium">Linha</th>
                  <th className="py-2 pr-3 font-medium">Coluna</th>
                  <th className="py-2 font-medium">O que corrigir</th>
                </tr>
              </thead>
              <tbody>
                {previa.erros.map((e, i) => (
                  <tr key={i} className="border-t border-border/60">
                    <td className="py-2 pr-3 tabular-nums">{e.linha ?? "—"}</td>
                    <td className="py-2 pr-3">{e.coluna ?? "—"}</td>
                    <td className="py-2">{e.mensagem}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TabelaPadrao>
        </div>
      )}

      {previa?.valido && (
        <div className="flex flex-col gap-3">
          <Aviso tom={previa.saldoConferido ? "sucesso" : "atencao"}>
            <p>
              {previa.lancamentos} lançamento(s) de {dataBr(previa.periodoInicio)} a {dataBr(previa.periodoFim)}: entradas {moeda(previa.totalEntradas)}, saídas{" "}
              {moeda(previa.totalSaidas)}.
            </p>
            {previa.saldoInicial !== null && previa.saldoFinal !== null && (
              <p>
                Saldo de {moeda(previa.saldoInicial)} para {moeda(previa.saldoFinal)}
                {previa.saldoConferido ? ", conferido linha a linha." : ", sem conferência."}
              </p>
            )}
          </Aviso>
          {previa.avisos.length > 0 && (
            <Aviso tom="atencao">
              <ul className="list-disc space-y-1 pl-4">
                {previa.avisos.map((a) => (
                  <li key={a}>{a}</li>
                ))}
              </ul>
            </Aviso>
          )}
          <Checkbox checked={ciente} onChange={(e) => setCiente(e.target.checked)} label="Conferi a planilha com o extrato do banco e assumo que os lançamentos estão certos." />
          <div>
            <Button type="button" onClick={importar} loading={importando} loadingLabel="Importando…" disabled={!ciente}>
              <Upload size={14} aria-hidden /> Importar {previa.lancamentos} lançamento(s)
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
