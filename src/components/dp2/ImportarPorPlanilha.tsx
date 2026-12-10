"use client";

// A importação por planilha do DP 2 (01/12/2026, funcionalidade-860): o
// arquivo (Excel ou CSV) ou o texto colado, a prévia do que casou e do que
// ficou de fora, e o "Gravar" só depois de conferir. O envio é por onSubmit
// (não por `action`): assim o arquivo escolhido fica no campo entre a prévia
// e a gravação.

import { startTransition, useActionState, useRef } from "react";
import { Button } from "@/components/ui/Button";
import { Textarea } from "@/components/ui/Textarea";
import { FileDropzoneField } from "@/components/ui/FileDropzoneField";
import { TD, TD_NUM, TH, TH_NUM, TR } from "@/components/dp2/Secao";
import { TabelaPadrao } from "@/components/shared/ListaResponsiva";
import type { EstadoDaImportacao } from "@/app/(app)/dp2/acoes/importacaoPorPlanilha";

type Acao = (anterior: EstadoDaImportacao, dados: FormData) => Promise<EstadoDaImportacao>;

const num = (v: number | null) => (v === null ? "—" : Number(v).toLocaleString("pt-BR", { maximumFractionDigits: 2 }));

export function ImportarPorPlanilha({
  acao,
  modeloHref,
  exemploColado,
  children,
}: {
  acao: Acao;
  modeloHref: string;
  exemploColado: string;
  /** Campos a mais do formulário (a competência, a empresa, a origem). */
  children?: React.ReactNode;
}) {
  const [estado, enviar, enviando] = useActionState(acao, null);
  const formulario = useRef<HTMLFormElement>(null);

  const aoEnviar = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const botao = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    fd.set("modo", botao?.value === "gravar" ? "gravar" : "previa");
    startTransition(() => enviar(fd));
  };

  const lancamentos = estado?.gravado ? undefined : estado?.lancamentos;
  const cadastros = estado?.cadastros;
  const prontos = lancamentos ? lancamentos.filter((l) => !l.problema).length : cadastros ? cadastros.filter((l) => !l.problema).length : 0;

  return (
    <form ref={formulario} onSubmit={aoEnviar} className="flex flex-col gap-3">
      {children}
      {/* A área de soltar arquivo (09/12/2026, MEL-1280): era o campo de arquivo cru. O nome é o mesmo, "arquivo". */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1 basis-72">
          <FileDropzoneField name="arquivo" accept=".xlsx,.csv,.txt" maxSizeMb={10} compacto convite="Escolher a planilha (Excel ou CSV)" />
        </div>
        <Button href={modeloHref} variant="ghost" size="sm" download>
          Baixar o modelo
        </Button>
      </div>
      <Textarea name="texto" rows={3} className="font-mono text-fs-2" placeholder={exemploColado} aria-label="Ou cole a planilha" />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" value="previa" variant="secondary" size="sm" disabled={enviando}>
          {enviando ? "Lendo…" : "Ver a prévia"}
        </Button>
        {prontos > 0 && !estado?.gravado && (
          <Button type="submit" value="gravar" size="sm" disabled={enviando}>
            Gravar {prontos}
          </Button>
        )}
        {estado && (
          <span role="status" className={`text-fs-2 ${estado.ok ? "text-success-fg" : "text-danger"}`}>
            {estado.texto}
          </span>
        )}
      </div>

      {lancamentos && lancamentos.length > 0 && (
        <TabelaPadrao>
          <table className="w-full min-w-170">
            <thead>
              <tr>
                <th className={TH}>Linha</th>
                <th className={TH}>Colaborador</th>
                <th className={TH}>Rubrica</th>
                <th className={TH_NUM}>Quantidade</th>
                <th className={TH_NUM}>Valor</th>
                <th className={TH}>Situação</th>
              </tr>
            </thead>
            <tbody>
              {lancamentos.map((l, i) => (
                <tr key={i} className={TR}>
                  <td className={TD}>{l.linha || "—"}</td>
                  <td className={TD}>{l.pessoa ?? "—"}</td>
                  <td className={TD}>{l.rubrica ?? "—"}</td>
                  <td className={TD_NUM}>{num(l.quantidade)}</td>
                  <td className={TD_NUM}>{num(l.valor)}</td>
                  <td className={`${TD} ${l.problema ? "text-danger" : "text-success-fg"}`}>{l.problema ?? "entra"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TabelaPadrao>
      )}

      {cadastros && cadastros.length > 0 && (
        <TabelaPadrao>
          <table className="w-full min-w-155">
            <thead>
              <tr>
                <th className={TH}>Linha</th>
                <th className={TH}>Nome</th>
                <th className={TH}>CPF</th>
                <th className={TH}>Admissão</th>
                <th className={TH_NUM}>Salário</th>
                <th className={TH}>Situação</th>
              </tr>
            </thead>
            <tbody>
              {cadastros.map((l) => (
                <tr key={l.linha} className={TR}>
                  <td className={TD}>{l.linha}</td>
                  <td className={TD}>{l.nome || "—"}</td>
                  <td className={TD}>{l.cpf ? l.cpf.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4") : "—"}</td>
                  <td className={TD}>{l.cadastro ? l.cadastro.admissao.split("-").reverse().join("/") : "—"}</td>
                  <td className={TD_NUM}>{l.cadastro ? num(l.cadastro.salario) : "—"}</td>
                  <td className={`${TD} ${l.problema ? "text-danger" : "text-success-fg"}`}>{l.problema ?? "entra"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TabelaPadrao>
      )}
    </form>
  );
}
