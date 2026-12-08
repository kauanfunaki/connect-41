"use client";

// Questões fiscais (05/12/2026, MIG-1056): a lista com a situação de cada
// pergunta ao fiscal, a "Nova questão" numa janela e o painel ao lado para
// responder ou reabrir. Quem pergunta e quem responde é o usuário logado,
// gravado sozinho: o formulário não tem campo de nome; a lista mostra "Por".

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { SlideOver } from "@/components/ui/SlideOver";
import { CampoForm } from "@/components/ui/CampoForm";
import { FormFooter } from "@/components/ui/FormFooter";
import { Input } from "@/components/ui/Input";
import { Textarea } from "@/components/ui/Textarea";
import { Select } from "@/components/ui/Select";
import { CampoDeEmpresa } from "@/components/shared/CampoDeEmpresa";
import { Checkbox } from "@/components/ui/Checkbox";
import { Selo } from "@/components/ui/Selo";
import { useConfirm } from "@/components/ui/useConfirm";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { TextoDaCelula } from "@/components/shared/ListaResponsiva";
import { TabelaFiscal } from "@/components/fiscal/previa/Compartilhados";
import { AvisoDoResultado, type Resultado } from "@/components/fiscal/motor/EscritasComuns";
import { criarQuestaoFiscal, reabrirQuestaoFiscal, responderQuestaoFiscal } from "@/app/(app)/sped-fiscal/questoes-actions";
import { bloqueiaAEntrega, type QuestaoFiscal } from "@/lib/fiscal/sped/questoes";
import { competenciaLegivel } from "@/lib/fiscal/rotulos";
import { dataHora } from "@/lib/fiscal/motor/formato";

const REAIS = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
// O dia no fuso do escritório: a data gravada é UTC, e a pergunta das 22h não pode virar o dia seguinte.
const DIA = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "America/Sao_Paulo" });

export type EstabelecimentoDaQuestao = { companyId: string; rotulo: string };

/** "Nova questão" no alto da tela: a janela com pergunta, contexto, valor, empresa, competência e "bloqueia a entrega". */
export function NovaQuestao({ raiz, competencia, estabelecimentos, companyIdDoFiltro, pode, discreto = false }: {
  raiz: string;
  competencia: string;
  estabelecimentos: EstabelecimentoDaQuestao[];
  companyIdDoFiltro: string | null;
  pode: boolean;
  /** No cartão "Questões do mês" do Progresso (06/12/2026, MEL-1132): secundário e pequeno, porque a ação da tela é outra. */
  discreto?: boolean;
}) {
  const [aberto, setAberto] = useState(false);
  const [resultado, setResultado] = useState<Resultado | null>(null);
  if (!pode) return null;
  return <div className="flex flex-col items-end gap-1">
    <Button {...(discreto ? { variant: "secondary" as const, size: "sm" as const } : {})} onClick={() => { setResultado(null); setAberto(true); }}><Plus size={14} /> Nova questão</Button>
    <AvisoDoResultado resultado={resultado} />
    <Modal open={aberto} title="Nova questão" onClose={() => setAberto(false)} maxWidth="max-w-2xl">
      {aberto && <FormularioDaQuestao raiz={raiz} competencia={competencia} estabelecimentos={estabelecimentos} companyIdDoFiltro={companyIdDoFiltro}
        fechar={(r) => { setAberto(false); if (r) setResultado(r); }} />}
    </Modal>
  </div>;
}

function FormularioDaQuestao({ raiz, competencia, estabelecimentos, companyIdDoFiltro, fechar }: {
  raiz: string;
  competencia: string;
  estabelecimentos: EstabelecimentoDaQuestao[];
  companyIdDoFiltro: string | null;
  fechar: (r?: Resultado) => void;
}) {
  const router = useRouter();
  const [pergunta, setPergunta] = useState("");
  const [contexto, setContexto] = useState("");
  const [valor, setValor] = useState("");
  const [companyId, setCompanyId] = useState(companyIdDoFiltro ?? "");
  const [daCompetencia, setDaCompetencia] = useState("esta");
  const [bloqueia, setBloqueia] = useState(false);
  const [erro, setErro] = useState<{ texto: string; campos?: Record<string, string> } | null>(null);
  const [pendente, startTransition] = useTransition();

  const gravar = () => startTransition(async () => {
    const r = await criarQuestaoFiscal({ raiz, companyId: companyId || null, competencia: daCompetencia === "esta" ? competencia : null, pergunta, contexto, valor, bloqueia });
    if (!r.ok) { setErro({ texto: r.mensagem, campos: r.campos }); return; }
    router.refresh();
    fechar({ ok: true, mensagem: r.mensagem });
  });

  return <form onSubmit={(e) => { e.preventDefault(); gravar(); }} className="space-y-4">
    <CampoForm label="Pergunta" htmlFor="questao-pergunta" required error={erro?.campos?.pergunta}>
      <Input id="questao-pergunta" maxLength={500} value={pergunta} onChange={(e) => setPergunta(e.target.value)} autoFocus />
    </CampoForm>
    <CampoForm label="Contexto e evidência" htmlFor="questao-contexto" error={erro?.campos?.contexto} dica="O que se sabe, de onde saiu o número e o que acontece sem a resposta.">
      <Textarea id="questao-contexto" rows={4} maxLength={5000} value={contexto} onChange={(e) => setContexto(e.target.value)} />
    </CampoForm>
    <div className="grid gap-4 sm:grid-cols-2">
      <CampoForm label="Empresa" htmlFor="questao-empresa" error={erro?.campos?.companyId}>
        {/* O campo de empresa de todo formulário (escolha 19.4, 08/12/2026). */}
        <CampoDeEmpresa
          id="questao-empresa"
          opcoes={estabelecimentos.map((e) => ({ value: e.companyId, label: e.rotulo }))}
          value={companyId}
          onChange={setCompanyId}
          vazioLabel="Toda a raiz"
          placeholder="Toda a raiz"
          lembrarRecentes={false}
        />
      </CampoForm>
      <CampoForm label="Competência" htmlFor="questao-competencia" error={erro?.campos?.competencia}>
        <Select id="questao-competencia" value={daCompetencia} onChange={(e) => setDaCompetencia(e.target.value)}>
          <option value="esta">{competenciaLegivel(competencia)}</option>
          <option value="todas">Qualquer competência</option>
        </Select>
      </CampoForm>
      <CampoForm label="Valor envolvido" htmlFor="questao-valor" error={erro?.campos?.valor} dica="Em branco quando não se sabe (não é zero).">
        <Input id="questao-valor" inputMode="decimal" placeholder="0,00" maxLength={30} value={valor} onChange={(e) => setValor(e.target.value)} />
      </CampoForm>
    </div>
    <Checkbox id="questao-bloqueia" label="Bloqueia a entrega" helper="A entrega da competência avisa enquanto a questão estiver aberta." checked={bloqueia} onChange={(e) => setBloqueia(e.target.checked)} />
    <FormFooter pending={pendente} pendingLabel="Registrando…" submitLabel="Registrar questão" onCancel={() => fechar()} erro={erro?.texto} />
  </form>;
}

function SeloDaSituacao({ q }: { q: QuestaoFiscal }) {
  return <span className="inline-flex flex-wrap items-center justify-center gap-1">
    {q.situacao === "respondida" ? <Selo tom="sucesso">Respondida</Selo> : <Selo tom="atencao">Aberta</Selo>}
    {bloqueiaAEntrega(q) && <Selo tom="perigo">Bloqueia a entrega</Selo>}
  </span>;
}

/** A lista das questões do recorte, com o painel ao lado para responder ou reabrir. */
export function ListaDeQuestoes({ questoes, total, pode }: { questoes: QuestaoFiscal[]; total: number; pode: boolean }) {
  const [abertaId, setAbertaId] = useState<string | null>(null);
  const aberta = questoes.find((q) => q.id === abertaId) ?? null;
  return <>
    <CascoDaTabela contagem={contarItens(questoes.length, "questão", "questões")}>
      <TabelaFiscal
        vazio={total ? "Nenhuma questão neste recorte." : "Nenhuma questão fiscal nesta competência."}
        descricaoVazio={total ? "Clique de novo no número do alto para ver todas." : "Use “Nova questão” no alto da tela para registrar uma pergunta ao fiscal."}
        colunas={["Pergunta", "Empresa", "Comp.", "Valor", "Situação", "Por", "Ações"]}
        linhas={questoes.map((q) => ({ id: q.id, celulas: [
          <TextoDaCelula key="p" largura="max-w-80">{q.pergunta}</TextoDaCelula>,
          q.empresa ?? "Toda a raiz",
          q.competencia ? competenciaLegivel(q.competencia) : "Qualquer",
          q.valor === null ? "—" : <span key="v" className="tabular-nums">{REAIS.format(q.valor)}</span>,
          <SeloDaSituacao key="s" q={q} />,
          <span key="por" className="flex flex-col items-center"><span>{q.perguntadoPor}</span><span className="text-helper text-fg-muted">{DIA.format(new Date(q.perguntadoEm))}</span></span>,
          <Button key="a" size="xs" variant="secondary" onClick={() => setAbertaId(q.id)}>{q.situacao === "aberta" && pode ? "Responder" : "Ver"}</Button>,
        ] }))}
      />
    </CascoDaTabela>
    <SlideOver open={!!aberta} title="Questão fiscal" onClose={() => setAbertaId(null)} width="max-w-lg">
      {aberta && <PainelDaQuestao key={`${aberta.id}-${aberta.situacao}`} q={aberta} pode={pode} />}
    </SlideOver>
  </>;
}

function PainelDaQuestao({ q, pode }: { q: QuestaoFiscal; pode: boolean }) {
  const router = useRouter();
  const [resposta, setResposta] = useState("");
  const [erro, setErro] = useState<{ texto: string; campos?: Record<string, string> } | null>(null);
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [pendente, startTransition] = useTransition();
  const { dialog, requestConfirm } = useConfirm();

  const responder = () => startTransition(async () => {
    const r = await responderQuestaoFiscal({ id: q.id, resposta });
    if (!r.ok) { setErro({ texto: r.mensagem, campos: r.campos }); return; }
    setResultado({ ok: true, mensagem: r.mensagem });
    router.refresh();
  });
  const reabrir = () => requestConfirm({
    title: "Reabrir a questão?",
    description: "Ela volta para as abertas. A resposta atual fica registrada como a anterior.",
    confirmLabel: "Reabrir",
  }, async () => {
    const r = await reabrirQuestaoFiscal({ id: q.id });
    if (!r.ok) { setResultado({ ok: false, mensagem: r.mensagem }); throw new Error(r.mensagem); }
    setResultado({ ok: true, mensagem: r.mensagem });
    router.refresh();
  });

  const onde = [q.empresa ?? "Toda a raiz", q.competencia ? competenciaLegivel(q.competencia) : "Qualquer competência", q.valor === null ? null : REAIS.format(q.valor)].filter(Boolean).join(" · ");
  return <div className="space-y-5">
    <div className="space-y-2">
      <p className="text-section text-fg break-words">{q.pergunta}</p>
      <SeloDaSituacao q={q} />
      <p className="text-helper text-fg-muted">{onde}</p>
      <p className="text-helper text-fg-muted">Perguntada por {q.perguntadoPor} em {dataHora(q.perguntadoEm)}</p>
    </div>
    {q.contexto && <div className="space-y-1">
      <p className="text-label text-fg-secondary">Contexto e evidência</p>
      <p className="text-ui text-fg whitespace-pre-wrap break-words">{q.contexto}</p>
    </div>}
    {q.resposta && <div className="space-y-1">
      <p className="text-label text-fg-secondary">{q.situacao === "respondida" ? "Resposta" : "Resposta anterior"}</p>
      <p className="text-ui text-fg whitespace-pre-wrap break-words">{q.resposta}</p>
      {q.respondidoPor && <p className="text-helper text-fg-muted">Respondida por {q.respondidoPor} em {dataHora(q.respondidoEm)}</p>}
    </div>}
    <AvisoDoResultado resultado={resultado} />
    {pode && q.situacao === "aberta" && <form onSubmit={(e) => { e.preventDefault(); responder(); }} className="space-y-4">
      <CampoForm label="Resposta do fiscal" htmlFor="questao-resposta" required error={erro?.campos?.resposta}>
        <Textarea id="questao-resposta" rows={5} maxLength={5000} value={resposta} onChange={(e) => setResposta(e.target.value)} />
      </CampoForm>
      <FormFooter pending={pendente} pendingLabel="Registrando…" submitLabel="Registrar resposta" erro={erro?.texto} />
    </form>}
    {pode && q.situacao === "respondida" && <div className="flex justify-end"><Button variant="secondary" onClick={reabrir}>Reabrir</Button></div>}
    {dialog}
  </div>;
}
