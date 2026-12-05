"use client";

// A Conferência do Omie da Prévia de fechamento (05/12/2026, MIG-1084,
// desenho B): a decisão na linha, como no SPED Generator, e em lote, pela
// barra de seleção do Connect. Quem decide é a pessoa logada — o motor grava o
// ator da sessão —, e a lista mostra quem foi ("Por").

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { FormFooter } from "@/components/ui/FormFooter";
import { Select } from "@/components/ui/Select";
import { Selo } from "@/components/ui/Selo";
import { BulkActionBar } from "@/components/shared/BulkActionBar";
import { CampoFiscal, TabelaFiscal } from "@/components/fiscal/previa/Compartilhados";
import { decidirDocumentoDaConferenciaNoMotor, decidirDocumentosDaConferenciaEmLoteNoMotor } from "@/app/(app)/sped-fiscal/escritas-actions";
import type { PermissaoDeEscrita } from "@/lib/fiscal/motor/escrita";
import { DECISOES_DO_OMIE, rotuloDaDecisao, type DecisaoDoOmie } from "@/lib/financeiro/previaDeFechamento";
import { AvisoDoResultado, MotivoSemEscrita, type Resultado } from "./EscritasComuns";
import { useChaveDeIdempotencia, useChavesPorAcao } from "./useChaveDeIdempotencia";

/** Um documento do relatório, já formatado no servidor. */
export type DocumentoDoOmieNaTela = {
  id: number;
  numero: string;
  fornecedor: string;
  valor: string;
  valorDaNota: string;
  situacao: string;
  notaAchada: string;
  chaveDaNota: string;
  decisao: string;
  observacao: string;
  decididoPor: string;
  decididoEm: string;
};

export function ConferenciaDoOmie({ raiz, documentos, permissao }: { raiz: string; documentos: DocumentoDoOmieNaTela[]; permissao: PermissaoDeEscrita }) {
  const router = useRouter();
  const [marcados, setMarcados] = useState<number[]>([]);
  const [decisaoDoLote, setDecisaoDoLote] = useState<DecisaoDoOmie>("aceito");
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [corrigir, setCorrigir] = useState<DocumentoDoOmieNaTela | null>(null);
  // Uma chave por documento e decisão: a falha de rede de uma linha não empresta a chave a outra.
  const [chaveDe, depoisDe] = useChavesPorAcao();
  const [chaveDoLote, , depoisDoLote] = useChaveDeIdempotencia();
  const [pendente, startTransition] = useTransition();
  const marcaveis = permissao.visivel;
  const visiveis = marcados.filter((id) => documentos.some((d) => d.id === id));

  const decidir = (d: DocumentoDoOmieNaTela, decisao: DecisaoDoOmie) => {
    // "Corrigido" aponta a nota: abre a janela, com a chave da nota opcional.
    if (decisao === "corrigido") { setCorrigir(d); return; }
    const acao = `${d.id}:${decisao}`;
    startTransition(async () => {
      const r = await decidirDocumentoDaConferenciaNoMotor({ raiz, id: d.id, decisao, observacao: d.observacao, chave: chaveDe(acao) });
      depoisDe(acao, r);
      setResultado({ ok: r.ok, mensagem: r.ok ? `${d.numero || `#${d.id}`}: ${r.mensagem}` : r.mensagem });
      if (r.ok) router.refresh();
    });
  };

  const aplicarLote = () => startTransition(async () => {
    const itens = documentos.filter((d) => visiveis.includes(d.id)).map((d) => ({ id: d.id, observacao: d.observacao }));
    const r = await decidirDocumentosDaConferenciaEmLoteNoMotor({ raiz, decisao: decisaoDoLote, itens, chave: chaveDoLote });
    depoisDoLote(r);
    setResultado({ ok: r.ok, mensagem: r.mensagem });
    const gravados = r.ok ? r.dados?.gravados : (r.detalhe?.gravados as number[] | undefined);
    if (gravados?.length) {
      setMarcados((m) => m.filter((id) => !gravados.includes(id)));
      router.refresh();
    }
  });

  const alternar = (id: number) => setMarcados((m) => (m.includes(id) ? m.filter((x) => x !== id) : [...m, id]));

  return <div className="space-y-3">
    {marcaveis && <MotivoSemEscrita permissao={permissao} />}
    <AvisoDoResultado resultado={resultado} />
    {marcaveis && permissao.pode && documentos.length > 1 && visiveis.length < documentos.length && <div>
      <Button size="sm" variant="ghost" onClick={() => setMarcados(documentos.map((d) => d.id))}>Marcar todos desta página ({documentos.length})</Button>
    </div>}
    <TabelaFiscal vazio="Nenhum documento neste filtro." descricaoVazio="Troque a decisão ou a situação no filtro." colunas={["Número", "Fornecedor", "Valor", "Valor da nota", "Por quê", "Nota achada", "Decisão", "Por"]} linhas={documentos.map((d) => ({ id: String(d.id), celulas: [
      <span key="n" className="inline-flex items-center gap-2">
        {marcaveis && <Checkbox aria-label={`Marcar o documento ${d.numero || `#${d.id}`}`} checked={visiveis.includes(d.id)} disabled={!permissao.pode} onChange={() => alternar(d.id)} />}
        {d.numero || "—"}
      </span>,
      <span key="f" className="block max-w-56 break-words">{d.fornecedor || "—"}</span>,
      <span key="v" className="tabular-nums">{d.valor}</span>,
      <span key="vn" className="tabular-nums">{d.valorDaNota}</span>,
      <Selo key="s" tom="neutro">{d.situacao}</Selo>,
      d.notaAchada ? <span key="c" className="block max-w-48 break-all text-helper" title={d.chaveDaNota || undefined}>{d.notaAchada}</span> : "—",
      marcaveis
        ? <Select key="d" compact aria-label={`Decisão do documento ${d.numero || `#${d.id}`}`} className="min-w-36" value={d.decisao} disabled={!permissao.pode || pendente} title={permissao.motivo ?? undefined} onChange={(e) => decidir(d, e.target.value as DecisaoDoOmie)}>
            <option value="">{d.decisao ? "Desfazer a decisão" : "Decidir"}</option>
            {DECISOES_DO_OMIE.map((o) => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
            {/* Decisão gravada pelo painel do motor com outro nome: aparece, mas não se escolhe aqui. */}
            {d.decisao && !DECISOES_DO_OMIE.some((o) => o.valor === d.decisao) && <option value={d.decisao} disabled>{d.decisao}</option>}
          </Select>
        : d.decisao ? rotuloDaDecisao(d.decisao) : <Selo key="d" tom="atencao">Sem decisão</Selo>,
      d.decididoPor ? <span key="p" className="text-helper">{d.decididoPor}<span className="block text-fg-muted">{d.decididoEm}</span></span> : "—",
    ] }))} />
    {corrigir && <JanelaDoCorrigido raiz={raiz} documento={corrigir} fechar={(r) => { setCorrigir(null); if (r) { setResultado(r); router.refresh(); } }} />}
    {marcaveis && <BulkActionBar count={visiveis.length} onClear={() => setMarcados([])} alcance="nesta página">
      <span className="text-label text-fg-secondary">Decisão</span>
      <Select compact aria-label="Decisão para os marcados" className="w-44" value={decisaoDoLote} onChange={(e) => setDecisaoDoLote(e.target.value as DecisaoDoOmie)}>
        {DECISOES_DO_OMIE.map((o) => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
        <option value="">Desfazer a decisão</option>
      </Select>
      <Button size="sm" disabled={!permissao.pode} loading={pendente} loadingLabel="Aplicando…" onClick={aplicarLote}>Aplicar</Button>
    </BulkActionBar>}
  </div>;
}

/** "Corrigido" (§13.10): a nota certa, pela chave de 44 dígitos — vazia, vale a do casamento automático. */
function JanelaDoCorrigido({ raiz, documento, fechar }: { raiz: string; documento: DocumentoDoOmieNaTela; fechar: (r?: Resultado) => void }) {
  const [chaveDaNota, setChaveDaNota] = useState("");
  const [observacao, setObservacao] = useState(documento.observacao);
  const [erro, setErro] = useState<string | null>(null);
  const [chave, , depoisDe] = useChaveDeIdempotencia();
  const [pendente, startTransition] = useTransition();
  const enviar = () => startTransition(async () => {
    const r = await decidirDocumentoDaConferenciaNoMotor({ raiz, id: documento.id, decisao: "corrigido", observacao, chaveDaNota: chaveDaNota.replace(/\D/g, ""), chave });
    depoisDe(r);
    if (!r.ok) { setErro(r.mensagem); return; }
    fechar({ ok: true, mensagem: `${documento.numero || `#${documento.id}`}: ${r.mensagem}` });
  });
  return <Modal open title={`Corrigido · ${documento.numero || `#${documento.id}`}`} onClose={() => fechar()}>
    <form onSubmit={(e) => { e.preventDefault(); enviar(); }}>
      <div className="mb-4 grid gap-4">
        <CampoFiscal nome="Chave da nota (44 dígitos, opcional)"><Input inputMode="numeric" value={chaveDaNota} placeholder={documento.chaveDaNota || "A do casamento automático"} onChange={(e) => setChaveDaNota(e.target.value)} /></CampoFiscal>
        <CampoFiscal nome="Observação"><Input maxLength={300} value={observacao} onChange={(e) => setObservacao(e.target.value)} /></CampoFiscal>
      </div>
      <FormFooter pending={pendente} pendingLabel="Gravando…" submitLabel="Gravar decisão" onCancel={() => fechar()} erro={erro} />
    </form>
  </Modal>;
}
