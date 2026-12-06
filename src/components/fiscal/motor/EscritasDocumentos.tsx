"use client";

// As escritas de Documentos e importações (API-CONNECT §13.1 a §13.3).

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { FormFooter } from "@/components/ui/FormFooter";
import { Selo } from "@/components/ui/Selo";
import { Checkbox } from "@/components/ui/Checkbox";
import { CircleCheck, Copy, Info, TriangleAlert } from "lucide-react";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { CampoFiscal, MetricasFiscais, TabelaFiscal } from "@/components/fiscal/previa/Compartilhados";
import { Select } from "@/components/ui/Select";
import { apurarCoberturaNoMotor, reprocessarQuarentenaNoMotor, resolverRejeitadoNoMotor } from "@/app/(app)/sped-fiscal/escritas-actions";
import type { PermissaoDeEscrita } from "@/lib/fiscal/motor/escrita";
import type { EnvioDeDocumentos } from "@/lib/sped/escritasDoMotor";
import { AvisoDoResultado, EnvioDeArquivo, MotivoSemEscrita, type Resultado } from "./EscritasComuns";
import { useChaveDeIdempotencia } from "./useChaveDeIdempotencia";

/**
 * "Apurar cobertura" (§13.1): vira um pedido na fila do motor (a apuração
 * varre o índice inteiro, ~2 min). A tela mostra o pedido e leva à fila, onde
 * o log se acompanha. Competência já apurando é `409 cobertura_em_andamento`;
 * pedido igual aberto, a confirmação de pedir de novo.
 */
export function ApurarCobertura({ raiz, estabelecimentoId, competencia, permissao, hrefFila, rotulo = "Apurar cobertura", secundario = false }: {
  raiz: string;
  estabelecimentoId: number;
  competencia: string;
  permissao: PermissaoDeEscrita;
  /** A fila (Executar) com o recorte, sem o `execucao=`; `null` quando a pessoa não vê a fila. */
  hrefFila: string | null;
  /** O texto do botão: "Apurar" no alto da tela Cobertura (fase 3). */
  rotulo?: string;
  /** No alto do Progresso (06/12/2026, MEL-1132): botão secundário, como no desenho. */
  secundario?: boolean;
}) {
  const router = useRouter();
  const [chave, , depoisDe] = useChaveDeIdempotencia();
  const [pendente, startTransition] = useTransition();
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [execucaoId, setExecucaoId] = useState<number | null>(null);
  const [duplicado, setDuplicado] = useState<number | null>(null);
  const apurar = (confirmarDuplicado: boolean) => startTransition(async () => {
    const r = await apurarCoberturaNoMotor({ raiz, estabelecimentoId, competencia, confirmarDuplicado, chave });
    depoisDe(r);
    if (!r.ok && r.codigo === "execucao_duplicada") {
      const ex = r.detalhe?.existente as { id?: number } | undefined;
      setDuplicado(ex?.id ?? 0);
      setExecucaoId(ex?.id ?? null);
      setResultado({ ok: false, mensagem: `Já existe o pedido #${ex?.id ?? "?"} de cobertura desta competência na fila. Pedir de novo mesmo assim?` });
      return;
    }
    setDuplicado(null);
    setResultado({ ok: r.ok, mensagem: r.mensagem });
    if (r.ok && r.dados) { setExecucaoId(r.dados.id); router.refresh(); }
  });
  if (!permissao.visivel) return null;
  return <div className="space-y-2">
    <div className="flex flex-wrap items-center gap-2">
      <Button size="sm" variant={secundario ? "secondary" : "primary"} disabled={!permissao.pode} loading={pendente} loadingLabel="Enviando…" onClick={() => apurar(duplicado !== null)}>{duplicado !== null ? "Pedir de novo mesmo assim" : rotulo}</Button>
      {execucaoId && hrefFila && <Button size="sm" variant="secondary" href={`${hrefFila}&execucao=${execucaoId}`}>Acompanhar o pedido #{execucaoId}</Button>}
    </div>
    <MotivoSemEscrita permissao={permissao} />
    <AvisoDoResultado resultado={resultado} />
  </div>;
}

/**
 * "Reprocessar quarentena" (§14.2): relê os rejeitados da raiz com os parsers
 * de hoje, como pedido na fila (leva minutos). Já há um aberto: `409
 * reprocessamento_em_andamento`, e a tela leva a esse pedido em vez de criar
 * outro (não há "pedir de novo mesmo assim": os dois disputariam as mesmas
 * linhas).
 */
export function ReprocessarQuarentena({ raiz, classes, permissao, hrefFila }: {
  raiz: string;
  /** As classes da quarentena com rejeitados (do resumo), para escolher o que reler. */
  classes: string[];
  permissao: PermissaoDeEscrita;
  hrefFila: string | null;
}) {
  const router = useRouter();
  const [chave, , depoisDe] = useChaveDeIdempotencia();
  const [classe, setClasse] = useState("desconhecido");
  const [pendente, startTransition] = useTransition();
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [execucaoId, setExecucaoId] = useState<number | null>(null);
  if (!permissao.visivel) return null;
  const opcoes = [...new Set(["desconhecido", ...classes.filter((c) => /^[a-z_]{1,30}$/.test(c))])];
  const reprocessar = () => startTransition(async () => {
    const r = await reprocessarQuarentenaNoMotor({ raiz, classe, chave });
    depoisDe(r);
    setResultado({ ok: r.ok, mensagem: r.mensagem });
    if (r.ok && r.dados) { setExecucaoId(r.dados.id); router.refresh(); return; }
    const ex = !r.ok && r.codigo === "reprocessamento_em_andamento" ? (r.detalhe?.existente as { id?: number } | undefined) : undefined;
    setExecucaoId(ex?.id ?? null);
  });
  return <div className="space-y-2">
    <div className="flex flex-wrap items-end gap-3">
      <div className="w-64"><Select aria-label="Classe a reler" value={classe} disabled={!permissao.pode || pendente} onChange={(e) => setClasse(e.target.value)}>
        {opcoes.map((c) => <option key={c} value={c}>{c === "desconhecido" ? "Os que pedem decisão (desconhecido)" : `Classe ${c}`}</option>)}
        <option value="todas">Todas as classes</option>
      </Select></div>
      <Button size="sm" variant="secondary" disabled={!permissao.pode} loading={pendente} loadingLabel="Enviando…" onClick={reprocessar}>Reprocessar quarentena</Button>
      {execucaoId && hrefFila && <Button size="sm" variant="ghost" href={`${hrefFila}&execucao=${execucaoId}`}>Acompanhar o pedido #{execucaoId}</Button>}
    </div>
    <MotivoSemEscrita permissao={permissao} />
    <AvisoDoResultado resultado={resultado} />
  </div>;
}

/** "Resolver" (ou reabrir) um rejeitado da quarentena (§13.2). Resolver não apaga: o XML fica no motor. */
export function ResolverRejeitado({ raiz, id, resolvido, permissao }: { raiz: string; id: number; resolvido: boolean; permissao: PermissaoDeEscrita }) {
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const [observacao, setObservacao] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [chave, , depoisDe] = useChaveDeIdempotencia();
  const [pendente, startTransition] = useTransition();
  if (!permissao.visivel) return null;
  const enviar = () => startTransition(async () => {
    const r = await resolverRejeitadoNoMotor({ raiz, id, resolvido: !resolvido, observacao, chave });
    depoisDe(r);
    if (!r.ok) { setErro(r.mensagem); return; }
    setAberto(false);
    router.refresh();
  });
  return <>
    <Button size="xs" variant={resolvido ? "ghost" : "secondary"} disabled={!permissao.pode} title={permissao.motivo ?? undefined} onClick={() => { setErro(null); setAberto(true); }}>{resolvido ? "Reabrir" : "Resolver"}</Button>
    {/* O rodapé padrão (02/12/2026, melhoria-977): o "Resolver" vinha à esquerda do Cancelar. */}
    {aberto && <Modal open title={resolvido ? `Reabrir o rejeitado #${id}` : `Resolver o rejeitado #${id}`} onClose={() => setAberto(false)}>
      <form onSubmit={(e) => { e.preventDefault(); enviar(); }}>
        <p className="text-ui text-fg-secondary">{resolvido ? "O rejeitado volta a pendente na quarentena." : "Marca como resolvido. O XML continua guardado no motor; nada é apagado."}</p>
        <CampoFiscal nome="Observação" className="my-4"><Input maxLength={255} value={observacao} onChange={(e) => setObservacao(e.target.value)} placeholder={resolvido ? "" : "Ex.: evento, não documento"} /></CampoFiscal>
        <FormFooter pending={pendente} pendingLabel="Gravando…" submitLabel={resolvido ? "Reabrir" : "Resolver"} onCancel={() => setAberto(false)} erro={erro} />
      </form>
    </Modal>}
  </>;
}

const TOM_DA_SITUACAO = { novo: "sucesso", duplicado: "neutro", erro: "perigo", ignorado: "atencao" } as const;
const ROTULO_DA_SITUACAO = { novo: "Novo", duplicado: "Duplicado", erro: "Erro", ignorado: "Ignorado" } as const;

/**
 * "Enviar documentos" (§13.3, desenho B do MIG-1056): a área de soltar, a
 * marca das NFS-e canceladas e, depois do envio, os números e a tabela do que
 * o motor leu. XML, PDF, imagem, CSV de NFS-e e .zip; acima de 25 MB vai em
 * partes. Quem envia é o usuário logado (vai no `X-Connect-Ator`).
 */
export function EnviarDocumentos({ raiz, permissao, hrefRecusados }: {
  raiz: string;
  permissao: PermissaoDeEscrita;
  /** A aba Recusados com o recorte da tela; a tela acrescenta `&importacao=`. */
  hrefRecusados: string;
}) {
  const [relatorio, setRelatorio] = useState<EnvioDeDocumentos | null>(null);
  // A marca existe no SPED Generator, mas a rota do motor para o Connect
  // (`POST /documentos`) ainda não recebe campo nenhum: fica à vista e
  // desabilitada, com o porquê, até o motor aceitar.
  const marcaDasCanceladas = <Checkbox id="nfse-canceladas" disabled label="As NFS-e deste envio estão canceladas ou substituídas" helper="O motor ainda não recebe esta marca pelo Connect." />;
  const r = relatorio?.resumo;
  return <div className="space-y-5">
    <EnvioDeArquivo<EnvioDeDocumentos> destino="documentos" raiz={raiz} permissao={permissao} rotuloDoBotao="Enviar documentos" aoConcluir={setRelatorio} antesDoBotao={marcaDasCanceladas} />
    {relatorio && r && <section aria-label="Resultado do envio" className="space-y-4">
      <MetricasFiscais itens={[
        { rotulo: "Novos", valor: r.novos, icone: <CircleCheck />, tom: r.novos > 0 ? "text-success-fg" : undefined },
        { rotulo: "Duplicados descartados", valor: r.duplicados, icone: <Copy /> },
        { rotulo: "Ignorados", valor: r.ignorados, icone: <Info /> },
        { rotulo: "Erros", valor: r.erros, icone: <TriangleAlert />, tom: r.erros > 0 ? "text-danger" : undefined },
      ]} />
      <CascoDaTabela contagem={contarItens(relatorio.relatorio.length, "arquivo lido", "arquivos lidos")} acoes={<Button size="sm" variant="secondary" href={`${hrefRecusados}&importacao=${relatorio.importacao_id}`}>Ver os recusados deste envio</Button>}>
        <TabelaFiscal vazio="Nenhum arquivo lido." descricaoVazio="" colunas={["Situação", "Tipo", "Arquivo", "Chave", "Detalhe"]} linhas={relatorio.relatorio.map((l, i) => ({ id: `${i}`, celulas: [
          <Selo key="s" tom={TOM_DA_SITUACAO[l.situacao]}>{ROTULO_DA_SITUACAO[l.situacao]}</Selo>,
          l.tipo || "—",
          <span key="a" className="block max-w-64 break-all text-helper">{l.arquivo}</span>,
          l.chave ? <span key="c" className="block max-w-40 break-all text-helper">{l.chave}</span> : "—",
          <span key="d" className="block max-w-64 break-words text-helper">{l.detalhe || "—"}</span>,
        ] }))} />
      </CascoDaTabela>
    </section>}
  </div>;
}
