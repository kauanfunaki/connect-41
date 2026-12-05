"use client";

import { useId, useState, useTransition } from "react";
import { CheckCircle2, Download, FileQuestion, FileSearch, FileX2 } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { CampoForm } from "@/components/ui/CampoForm";
import { Textarea } from "@/components/ui/Textarea";
import { FileDropzone, type ArquivoNaFila } from "@/components/ui/FileDropzone";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { Aviso } from "@/components/ui/Aviso";
import { Selo } from "@/components/ui/Selo";
import { useToast } from "@/components/ui/Toast";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { TabelaFiscal } from "@/components/fiscal/previa/Compartilhados";
import { conferirListaDeChaves } from "@/app/(app)/documentos-fiscais/chaves-actions";
import { csvDaConferencia, type ResultadoDaConferencia } from "@/lib/fiscal/chaves";
import { cnpjFormatado } from "@/lib/fiscal/motor/formato";
import { salvarBlob, salvarResposta } from "./BaixarXmlsEmZip";

const INTEIRO = new Intl.NumberFormat("pt-BR");

/**
 * A aba "Conferir uma lista de chaves" de Documentos fiscais (04/12/2026,
 * MIG-1056, fase 4, desenho A): cole as chaves ou envie o arquivo (o retorno da
 * SEFAZ, uma planilha, um XML), e a tela diz quantas o acervo tem, por
 * situação, e junta as não encontradas por emitente e mês. Baixa o resultado
 * em CSV e os XML das que estão no sistema.
 */
export function ConferirChaves({ empresaId }: { empresaId: string }) {
  const idDoTexto = useId();
  const toast = useToast();
  const [texto, setTexto] = useState("");
  const [arquivos, setArquivos] = useState<ArquivoNaFila[]>([]);
  const [resultado, setResultado] = useState<ResultadoDaConferencia | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [conferindo, startTransition] = useTransition();
  const [baixando, setBaixando] = useState(false);

  const conferir = () => startTransition(async () => {
    const form = new FormData();
    form.set("empresa", empresaId);
    form.set("texto", texto);
    if (arquivos[0]) form.set("arquivo", arquivos[0].file);
    const r = await conferirListaDeChaves(form);
    if (!r.ok) { setErro(r.erro); setResultado(null); return; }
    setErro(null);
    setResultado(r.resultado);
  });

  const noSistema = resultado?.linhas.filter((l) => l.situacao === "no_sistema").map((l) => l.chave) ?? [];
  const baixarXmls = async () => {
    setBaixando(true);
    try {
      const resposta = await fetch("/api/documentos-fiscais/xml", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ empresa: empresaId, chaves: noSistema }) }).catch(() => null);
      const motivo = await salvarResposta(resposta, "xmls-conferencia.zip");
      if (motivo) toast.error(motivo);
    } finally {
      setBaixando(false);
    }
  };

  const nada = !texto.trim() && arquivos.length === 0;
  return (
    <div className="space-y-5">
      <Card className="space-y-4 p-5">
        <CampoForm label="Chaves de acesso" htmlFor={idDoTexto} helper="Uma por linha, ou o texto como veio: o retorno da SEFAZ, uma coluna do Excel, um XML.">
          <Textarea id={idDoTexto} rows={5} value={texto} onChange={(e) => setTexto(e.target.value)} className="font-mono" placeholder="41261111222333000181550010000182041000000197" disabled={conferindo} />
        </CampoForm>
        <FileDropzone accept=".txt,.csv,.xml,.xlsx" maxSizeMb={8} arquivos={arquivos} desabilitado={conferindo}
          onAdicionar={(files) => setArquivos(files.slice(0, 1).map((file) => ({ id: `${file.name}-${file.size}-${file.lastModified}`, file, progresso: 0, estado: "pendente" })))}
          onRemover={() => setArquivos([])} />
        <div className="flex flex-wrap items-center justify-end gap-3">
          {nada && <span className="text-helper text-fg-muted">Cole as chaves ou envie o arquivo.</span>}
          <Button onClick={conferir} disabled={nada} loading={conferindo} loadingLabel="Conferindo…"><FileSearch size={14} aria-hidden /> Conferir</Button>
        </div>
        {erro && <Aviso tom="atencao">{erro}</Aviso>}
      </Card>

      {resultado && (
        <>
          <FaixaDeTotais itens={[
            { rotulo: "No sistema", valor: INTEIRO.format(resultado.contagem.no_sistema), icone: <CheckCircle2 />, tom: "text-success-fg", detalhe: resultado.canceladas ? `${INTEIRO.format(resultado.canceladas)} canceladas` : undefined },
            { rotulo: "Só no catálogo", valor: INTEIRO.format(resultado.contagem.so_catalogo), icone: <FileQuestion />, tom: resultado.contagem.so_catalogo ? "text-warning-fg" : undefined },
            { rotulo: "Não encontrada", valor: INTEIRO.format(resultado.contagem.nao_encontrada), icone: <FileSearch />, tom: resultado.contagem.nao_encontrada ? "text-danger" : undefined },
            { rotulo: "Chave inválida", valor: INTEIRO.format(resultado.contagem.chave_invalida), icone: <FileX2 />, tom: resultado.contagem.chave_invalida ? "text-fg-muted" : undefined },
          ]} />
          <CascoDaTabela
            contagem={`${contarItens(resultado.total, "chave conferida", "chaves conferidas")} · ${contarItens(resultado.faltantes.length, "grupo de não encontradas", "grupos de não encontradas")}`}
            acoes={<div className="flex flex-wrap gap-2">
              <Button variant="secondary" size="sm" onClick={() => salvarBlob(new Blob([csvDaConferencia(resultado.linhas)], { type: "text/csv;charset=utf-8" }), "conferencia-de-chaves.csv")}>
                <Download size={14} aria-hidden /> Baixar resultado (CSV)
              </Button>
              <Button variant="secondary" size="sm" onClick={baixarXmls} disabled={noSistema.length === 0} loading={baixando} loadingLabel="Montando o ZIP…" title={noSistema.length === 0 ? "Nenhuma chave está no sistema." : undefined}>
                <Download size={14} aria-hidden /> Baixar os XML ({INTEIRO.format(noSistema.length)})
              </Button>
            </div>}
          >
            <TabelaFiscal vazio="Todas as chaves válidas estão no acervo." descricaoVazio="Nenhuma não encontrada nesta lista."
              colunas={["Emitente", "Emissão", "Modelo", "Chaves", "Grupo"]} linhas={resultado.faltantes.map((f) => ({
                id: `${f.cnpjEmitente}|${f.emissao}|${f.modelo}`,
                celulas: [
                  <span key="e" className="block max-w-72 break-words">{f.emitente || cnpjFormatado(f.cnpjEmitente)}{f.emitente && <span className="block text-helper text-fg-muted">{cnpjFormatado(f.cnpjEmitente)}</span>}</span>,
                  f.emissao,
                  f.modelo,
                  <span key="q" className="tabular-nums">{INTEIRO.format(f.quantidade)}</span>,
                  f.doGrupo ? <Selo key="g" tom="marca">Do grupo</Selo> : <Selo key="g" tom="neutro">Fora do grupo</Selo>,
                ],
              }))} />
          </CascoDaTabela>
        </>
      )}
    </div>
  );
}
