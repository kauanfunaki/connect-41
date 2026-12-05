"use client";

// Importar os contratos do consignado pelo arquivo do Crédito do Trabalhador
// (04/12/2026, funcionalidade-911): o arquivo (JSON ou CSV do Emprega Brasil) ou
// o conteúdo colado, a prévia do que casou e do que ficou de fora, e o "Gravar"
// só depois de conferir. O envio é por onSubmit, como o da planilha do DP 2,
// para o arquivo escolhido ficar no campo entre a prévia e a gravação.

import { startTransition, useActionState } from "react";
import { Button } from "@/components/ui/Button";
import { CampoForm } from "@/components/ui/CampoForm";
import { CampoMes } from "@/components/ui/CampoMes";
import { Checkbox } from "@/components/ui/Checkbox";
import { Selo, type TomDoSelo } from "@/components/ui/Selo";
import { Textarea } from "@/components/ui/Textarea";
import { TD, TD_NUM, TH, TH_NUM, TR, SubtituloComDica } from "@/components/dp2/Secao";
import { TabelaPadrao } from "@/components/shared/ListaResponsiva";
import { importarConsignadosAction } from "@/app/(app)/dp2/acoes/consignado";
import type { AcaoDaLinha } from "@/lib/dp2/creditoDoTrabalhador";

const SITUACAO: Record<AcaoDaLinha, { rotulo: string; tom: TomDoSelo }> = {
  CRIAR: { rotulo: "novo", tom: "sucesso" },
  ATUALIZAR: { rotulo: "atualiza", tom: "marca" },
  IGUAL: { rotulo: "já igual", tom: "neutro" },
  SEM_PAR: { rotulo: "sem colaborador", tom: "atencao" },
  PROBLEMA: { rotulo: "não entra", tom: "perigo" },
};

const brl = (v: number) => Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const mesBr = (m: string) => m.split("-").reverse().join("/");
const cpfBr = (c: string) => (c.length === 11 ? c.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4") : c);

export function ImportarConsignados({ companyId, mesAtual }: { companyId: string; mesAtual: string }) {
  const [estado, enviar, enviando] = useActionState(importarConsignadosAction, null);

  const aoEnviar = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const botao = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    fd.set("modo", botao?.value === "gravar" ? "gravar" : "previa");
    startTransition(() => enviar(fd));
  };

  const previa = estado?.gravado ? undefined : estado?.previa;
  const aGravar = previa ? previa.linhas.filter((l) => l.acao === "CRIAR" || l.acao === "ATUALIZAR").length : 0;
  const temAusentes = !!previa && previa.ausentes.length > 0;
  // Regra a confirmar (encerrarQuemNaoVeio, em creditoDoTrabalhador.ts): sem ela, os ausentes só aparecem.
  const encerraAusentes = temAusentes && previa.regras.encerrarQuemNaoVeio;

  return (
    <form onSubmit={aoEnviar} className="flex flex-col gap-3">
      <SubtituloComDica
        titulo="Importar do Crédito do Trabalhador"
        dica="O arquivo da competência que o Portal Emprega Brasil gera (Crédito do Trabalhador › Arquivos de Empréstimos), em JSON ou CSV. Casa pelo CPF e pelo número do contrato: importar de novo atualiza, não duplica."
      />
      <input type="hidden" name="companyId" value={companyId} />
      <div className="flex flex-wrap items-end gap-3">
        <input type="file" name="arquivo" accept=".json,.csv,.txt,.xlsx" aria-label="Arquivo do Crédito do Trabalhador (JSON ou CSV)" className="text-fs-2" />
        <CampoForm label="Competência" htmlFor="cons-import-comp" dica="Vale a do arquivo; esta só entra se ele não trouxer.">
          <CampoMes id="cons-import-comp" name="competencia" defaultValue={mesAtual} />
        </CampoForm>
      </div>
      <Textarea name="texto" rows={2} className="font-mono text-fs-2" placeholder="Ou cole o conteúdo do arquivo (JSON ou CSV com cabeçalho)" aria-label="Ou cole o conteúdo do arquivo" />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" value="previa" variant="secondary" size="sm" disabled={enviando}>
          {enviando ? "Lendo…" : "Ver a prévia"}
        </Button>
        {previa && (aGravar > 0 || encerraAusentes) && (
          <Button type="submit" value="gravar" size="sm" disabled={enviando}>
            Gravar
          </Button>
        )}
        {estado && (
          <span role="status" className={`text-fs-2 ${estado.ok ? "text-success-fg" : "text-danger"}`}>
            {estado.texto}
          </span>
        )}
      </div>

      {previa && previa.linhas.length > 0 && (
        <TabelaPadrao>
          <table className="w-full min-w-3xl">
            <thead>
              <tr>
                <th className={TH}>Linha</th>
                <th className={TH}>Colaborador</th>
                <th className={TH}>Instituição e contrato</th>
                <th className={TH_NUM}>Parcela</th>
                <th className={TH}>Situação</th>
              </tr>
            </thead>
            <tbody>
              {previa.linhas.map((l) => (
                <tr key={`${l.linha}-${l.contrato}`} className={TR}>
                  <td className={TD}>{l.linha}</td>
                  <td className={TD}>
                    {l.pessoa}
                    {l.cpf && <div className="text-fs-1 text-fg-muted">{cpfBr(l.cpf)}</div>}
                  </td>
                  <td className={TD}>
                    {l.contrato ? (
                      <>
                        {l.instituicao} · {l.nomeDaInstituicao}
                        <div className="text-fs-1 text-fg-muted">{l.contrato}</div>
                      </>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className={TD_NUM}>
                    {l.valorParcela !== null && l.parcelas !== null ? `${brl(l.valorParcela)} × ${l.parcelas}` : "—"}
                    {l.primeira && <div className="text-fs-1 text-fg-muted">desde {mesBr(l.primeira)}</div>}
                  </td>
                  <td className={TD}>
                    <Selo tom={SITUACAO[l.acao].tom}>{SITUACAO[l.acao].rotulo}</Selo>
                    {l.detalhe && <div className="text-fs-1 text-fg-muted mt-1">{l.detalhe}</div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TabelaPadrao>
      )}

      {temAusentes && (
        <div className="flex flex-col gap-2">
          <SubtituloComDica
            titulo="Não vieram no arquivo desta competência"
            dica={
              encerraAusentes
                ? `O arquivo traz só os contratos com parcela a descontar em ${previa.competencia ? mesBr(previa.competencia) : "na competência"}: quem não veio foi quitado, encerrado ou portado no portal. Ao gravar, eles deixam de descontar, menos os marcados para manter.`
                : `O arquivo traz só os contratos com parcela a descontar em ${previa.competencia ? mesBr(previa.competencia) : "na competência"}. Estes não vieram; confira no portal e encerre à mão o que foi quitado.`
            }
          />
          <ul className="flex flex-col gap-2">
            {previa.ausentes.map((x) => (
              <li key={x.existenteId} className="flex flex-wrap items-center gap-x-4 gap-y-1 text-fs-2">
                <span>
                  {x.pessoa} — {x.instituicao} · {x.nomeDaInstituicao}, contrato {x.contrato} ({brl(x.valorParcela)} por mês):{" "}
                  <span className="text-fg-muted">não veio no arquivo desta competência</span>
                </span>
                {encerraAusentes && <Checkbox id={`manter-${x.existenteId}`} name="manter" value={x.existenteId} label="Manter descontando" />}
              </li>
            ))}
          </ul>
        </div>
      )}
    </form>
  );
}
