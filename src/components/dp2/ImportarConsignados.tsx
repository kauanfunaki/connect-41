"use client";

// Importar os contratos do consignado pelo arquivo do Crédito do Trabalhador
// (04/12/2026, funcionalidade-911): o arquivo (JSON ou CSV do Emprega Brasil) ou
// o conteúdo colado, a prévia do que casou e do que ficou de fora, e o "Gravar"
// só depois de conferir. O envio é por onSubmit, como o da planilha do DP 2,
// para o arquivo escolhido ficar no campo entre a prévia e a gravação.
//
// Consulta na Dataprev (08/12/2026, funcionalidade-1105): o Assinador do
// Connect, neste computador, busca os contratos da competência na API da
// Dataprev com o certificado ligado; o JSON entra no campo de texto e segue
// para a mesma prévia do arquivo.

import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { Select } from "@/components/ui/Select";
import { BotaoBaixarAssinador } from "@/components/dp2/BaixarAssinador";
import { certificadoDaEmpresa, consultarConsignadosNaDataprev, dataprevEmHomologacao, statusDoAssinador, type CertificadoNoWindows } from "@/lib/dp2/esocial/assinador";
import { Button } from "@/components/ui/Button";
import { CampoForm } from "@/components/ui/CampoForm";
import { CampoMes } from "@/components/ui/CampoMes";
import { FileDropzoneField } from "@/components/ui/FileDropzoneField";
import { Checkbox } from "@/components/ui/Checkbox";
import { Selo, type TomDoSelo } from "@/components/ui/Selo";
import { Textarea } from "@/components/ui/Textarea";
import { TD, TD_NUM, TH, TH_NUM, TR, SubtituloComDica } from "@/components/dp2/Secao";
import { TabelaPadrao } from "@/components/shared/ListaResponsiva";
import { importarConsignadosAction } from "@/app/(app)/dp/acoes/consignado";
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

export function ImportarConsignados({ companyId, cnpj, mesAtual }: { companyId: string; cnpj: string | null; mesAtual: string }) {
  const [estado, enviar, enviando] = useActionState(importarConsignadosAction, null);
  const formulario = useRef<HTMLFormElement>(null);
  const campoDeTexto = useRef<HTMLTextAreaElement>(null);
  const [certs, setCerts] = useState<CertificadoNoWindows[] | null>(null);
  const [semAssinador, setSemAssinador] = useState(false);
  const [thumbprint, setThumbprint] = useState("");
  const [consultando, setConsultando] = useState(false);
  const [avisoDaDataprev, setAvisoDaDataprev] = useState<{ ok: boolean; texto: string } | null>(null);
  const comCnpj = (cnpj ?? "").replace(/\D/g, "").length === 14;

  useEffect(() => {
    if (!comCnpj) return;
    let vivo = true;
    void statusDoAssinador().then((s) => {
      if (!vivo) return;
      setSemAssinador(!s.ok);
      const ligados = s.ok ? s.certificados.filter((c) => c.chaveAcessivel) : [];
      setCerts(ligados);
      setThumbprint((t) => t || certificadoDaEmpresa(ligados, cnpj)?.thumbprint || ligados[0]?.thumbprint || "");
    });
    return () => {
      vivo = false;
    };
  }, [cnpj, comCnpj]);

  const consultarNaDataprev = async () => {
    const form = formulario.current;
    if (!form || !cnpj) return;
    const competencia = String(new FormData(form).get("competencia") ?? "");
    if (!/^\d{4}-\d{2}$/.test(competencia)) {
      setAvisoDaDataprev({ ok: false, texto: "Escolha a competência." });
      return;
    }
    setConsultando(true);
    setAvisoDaDataprev(null);
    const homologacao = dataprevEmHomologacao(window.location.hostname);
    const r = await consultarConsignadosNaDataprev({ cnpj, competencia, thumbprint, homologacao });
    setConsultando(false);
    if (!r.ok) {
      setAvisoDaDataprev({ ok: false, texto: r.erro });
      return;
    }
    const onde = r.ambiente === "homologacao" ? " (homologação da Dataprev: dados simulados)" : "";
    if (r.semContratos) {
      setAvisoDaDataprev({ ok: true, texto: `A Dataprev não tem contratos para descontar em ${mesBr(competencia)}${onde}.` });
      return;
    }
    if (campoDeTexto.current) campoDeTexto.current.value = r.json;
    setAvisoDaDataprev({ ok: true, texto: `Consultado na Dataprev com ${r.certificado}${onde}.` });
    const fd = new FormData(form);
    fd.delete("arquivo");
    fd.set("texto", r.json);
    fd.set("modo", "previa");
    startTransition(() => enviar(fd));
  };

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
    // MEL-1349 (15/12/2026): o arquivo e a competência lado a lado, na grade de
    // três colunas (o arquivo em duas), o texto colado na largura toda e os
    // botões embaixo. O arquivo é o `FileDropzoneField` (procurar ou arrastar,
    // com o nome do escolhido), no lugar do input nativo "Procurar… Nenhum
    // arquivo selecionado"; a explicação que era do subtítulo foi para o "?".
    <form ref={formulario} onSubmit={aoEnviar} className="flex flex-col gap-4">
      <input type="hidden" name="companyId" value={companyId} />
      <div className="grid gap-4 sm:grid-cols-3 sm:items-start">
        <CampoForm
          label="Arquivo do Crédito do Trabalhador"
          htmlFor="cons-import-arquivo"
          className="sm:col-span-2"
          dica="O arquivo da competência que o Portal Emprega Brasil gera (Crédito do Trabalhador › Arquivos de Empréstimos), em JSON ou CSV, ou a consulta na Dataprev pelo Assinador do Connect, com o e-CNPJ da empresa ou um certificado com procuração dela no e-CAC. Os dados de uma competência saem entre os dias 21 e 25. Casa pelo CPF e pelo número do contrato: importar de novo atualiza, não duplica."
        >
          <FileDropzoneField id="cons-import-arquivo" name="arquivo" accept=".json,.csv,.txt,.xlsx" maxSizeMb={5} compacto convite="Procurar o arquivo" />
        </CampoForm>
        <CampoForm label="Competência" htmlFor="cons-import-comp" dica="Vale a do arquivo; esta só entra se ele não trouxer.">
          <CampoMes id="cons-import-comp" name="competencia" defaultValue={mesAtual} />
        </CampoForm>
      </div>
      <CampoForm label="Ou cole o conteúdo do arquivo" htmlFor="cons-import-texto">
        <Textarea ref={campoDeTexto} id="cons-import-texto" name="texto" rows={2} className="font-mono text-fs-2" placeholder="JSON ou CSV com cabeçalho" />
      </CampoForm>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" value="previa" variant="secondary" size="sm" disabled={enviando}>
          {enviando ? "Lendo…" : "Ver a prévia"}
        </Button>
        {comCnpj && certs && certs.length > 0 && (
          <>
            {certs.length > 1 && (
              <Select value={thumbprint} onChange={(e) => setThumbprint(e.target.value)} aria-label="Certificado para a Dataprev" className="w-64">
                {certs.map((c) => (
                  <option key={c.thumbprint} value={c.thumbprint}>
                    {c.nome}
                  </option>
                ))}
              </Select>
            )}
            <Button type="button" variant="secondary" size="sm" disabled={enviando || consultando || !thumbprint} onClick={() => void consultarNaDataprev()}>
              {consultando ? "Consultando…" : "Consultar na Dataprev"}
            </Button>
          </>
        )}
        {/* Sem o Assinador, a consulta na Dataprev fica a um download (FUN-1353). */}
        {comCnpj && semAssinador && (
          <span className="flex items-center gap-1 text-helper text-fg-muted">
            Para consultar na Dataprev, use o Assinador do Connect: <BotaoBaixarAssinador variante="link" />
          </span>
        )}
        {previa && (aGravar > 0 || encerraAusentes) && (
          <Button type="submit" value="gravar" size="sm" disabled={enviando}>
            Gravar
          </Button>
        )}
        {avisoDaDataprev && (
          <span role={avisoDaDataprev.ok ? "status" : "alert"} className={`text-fs-2 ${avisoDaDataprev.ok ? "text-fg-muted" : "text-danger"}`}>
            {avisoDaDataprev.texto}
          </span>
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
