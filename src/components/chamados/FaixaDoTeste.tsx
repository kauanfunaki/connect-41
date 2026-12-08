"use client";

import { useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, CircleAlert, CircleCheck, CircleX, FlaskConical, Paperclip, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Checkbox } from "@/components/ui/Checkbox";
import { CampoForm } from "@/components/ui/CampoForm";
import { IconButton } from "@/components/ui/IconButton";
import { RadioGroup } from "@/components/ui/RadioGroup";
import { Selo } from "@/components/ui/Selo";
import { Textarea } from "@/components/ui/Textarea";
import { mudar } from "@/app/(app)/chamados/actions";
import { tamanhoDoArquivo } from "@/lib/chamados/linhaDoTempo";
import { uploadComProgresso } from "@/lib/uploadComProgresso";
import { ROTULOS_DO_RETORNO, itensDoQueTestar, type Retorno } from "@/lib/chamados/teste";

/** As três respostas em cartão; "Não consegui testar" é o botão discreto do pé. */
type Resposta = "ok" | "ressalva" | "problema" | "nao_testou";

/** Imagens que o chamado aceita (`FORMATOS`), até 10 MB, como a caixa de mensagem. */
const IMAGENS = ".png,.jpg,.jpeg";
const LIMITE = 10 * 1024 * 1024;

/** O botão principal muda com a escolha (tema 16A): o que ele faz, dito nele. */
const ROTULO_DO_ENVIO: Record<Resposta, string> = {
  ok: "Concluir o chamado",
  ressalva: "Concluir o chamado",
  problema: "Voltar ao atendimento",
  nao_testou: "Avisar quem atende",
};
/** O campo de texto muda com a escolha: só "Funcionou" dispensa o texto (`retornoDoTesteSchema`). */
const ROTULO_DO_TEXTO: Record<Resposta, string> = {
  ok: "Comentário (opcional)",
  ressalva: "Qual é a ressalva",
  problema: "O que aconteceu",
  nao_testou: "Por que não conseguiu testar",
};
const EFEITO: Record<Resposta, string> = {
  ok: "O chamado é concluído.",
  ressalva: "O chamado é concluído, e a ressalva fica no histórico.",
  problema: "O chamado volta para o atendimento.",
  nao_testou: "O chamado continua em teste, e quem atende decide se prorroga o prazo ou conclui.",
};

type Pendente = { id: string; file: File; enviado: boolean };

type Props = {
  chamado: { id: string; draftId: string; version: number; testInstructions: string | null };
  /** "até 10/12" ou "o prazo era 10/12", e "faltam 3 dias" (nulo quando venceu). */
  prazo: { dia: string; falta: string | null; vencido: boolean };
  /** Quem abriu, ou o administrador: responde o teste. */
  responde: boolean;
  /** Quem atende: prorroga e conclui. */
  conduz: boolean;
  /** O retorno que espera a decisão de quem atende ("Não consegui testar", "Outro"). */
  retornoPendente: { retorno: Retorno; texto: string; quem: string; quando: string } | null;
  /** Outra ação da tela está gravando. */
  ocupado: boolean;
  concluindo: boolean;
  onProrrogar: () => void;
  onConcluir: () => void;
};

/**
 * A faixa de teste do chamado (07/12/2026, escolha A do tema 16, MEL-1215,
 * Notion 07/12, ponto 38). Era um aviso âmbar com o prazo, o "o que testar"
 * num parágrafo, uma explicação longa e quatro botões pequenos, cada um
 * abrindo uma janela com um campo de texto. Agora é um cartão de "sua vez":
 *
 * - o prazo com os dias que faltam;
 * - o "O que testar" como lista que quem testa marca (só na tela, para
 *   acompanhar; não é gravado);
 * - "Como foi?" em três cartões grandes — Funcionou, Funcionou com ressalva,
 *   Não funcionou —, com o comentário e a imagem na própria faixa, sem janela;
 * - "Não consegui testar agora" discreto, no pé;
 * - o botão principal diz o que acontece: "Concluir o chamado" ou "Voltar ao
 *   atendimento".
 *
 * A cor é o âmbar de atenção (o roxo é de "tela em teste"). As imagens sobem
 * antes do retorno como anexos do chamado (aparecem na conversa); depois vai
 * o retorno, com a versão que o envio devolveu. Um arquivo que já subiu não
 * sobe de novo se o retorno falhar.
 */
export function FaixaDoTeste({ chamado, prazo, responde, conduz, retornoPendente, ocupado, concluindo, onProrrogar, onConcluir }: Props) {
  const router = useRouter();
  const id = useId();
  const itens = itensDoQueTestar(chamado.testInstructions);
  const [marcados, setMarcados] = useState<boolean[]>(() => itens.map(() => false));
  const [resposta, setResposta] = useState<Resposta | null>(null);
  const [texto, setTexto] = useState("");
  const [imagens, setImagens] = useState<Pendente[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const seletor = useRef<HTMLInputElement>(null);
  // A versão que o próximo envio usa: a do chamado, ou a que a última imagem enviada devolveu.
  const versao = useRef(chamado.version);

  function adicionar(lista: File[]) {
    const recusados: string[] = [];
    const novas = lista.flatMap(f => {
      const ext = `.${f.name.split(".").pop()?.toLowerCase() ?? ""}`;
      if (f.size === 0 || f.size > LIMITE || !IMAGENS.split(",").includes(ext)) { recusados.push(f.name); return []; }
      // Print colado chega como "image.png"; um nome com a hora separa um do outro.
      const file = /^image\.\w+$/i.test(f.name) ? new File([f], `print-do-teste-${new Date().toTimeString().slice(0, 8).replaceAll(":", "")}${ext}`, { type: f.type }) : f;
      return [{ id: crypto.randomUUID(), file, enviado: false }];
    });
    setErro(recusados.length ? `Não anexado: ${recusados.join(", ")}. Envie imagens PNG ou JPG de até 10 MB.` : "");
    if (novas.length) setImagens(atual => [...atual, ...novas]);
  }

  async function enviar() {
    if (!resposta || enviando) return;
    setEnviando(true); setErro("");
    versao.current = Math.max(versao.current, chamado.version);
    try {
      for (const a of imagens) {
        if (a.enviado) continue;
        const f = new FormData();
        f.set("id", a.id); f.set("draftId", chamado.draftId); f.set("ticketId", chamado.id); f.set("version", String(versao.current)); f.set("file", a.file);
        const r = await uploadComProgresso("/api/chamados/anexos", f, () => {});
        if (!r.ok) throw new Error(`${a.file.name}: ${r.erro}`);
        versao.current = (r.body as { version: number }).version;
        setImagens(lista => lista.map(x => x.id === a.id ? { ...x, enviado: true } : x));
      }
      const r = await mudar(chamado.id, versao.current, "teste_retorno", { retorno: resposta, texto });
      if (!r.ok) throw new Error(r.error);
      router.refresh();
    } catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível enviar. Atualize a página."); }
    finally { setEnviando(false); }
  }

  const travado = ocupado || enviando;
  const textoObrigatorio = resposta !== null && resposta !== "ok";
  const opcoes = [
    { valor: "ok" as const, rotulo: ROTULOS_DO_RETORNO.ok, descricao: "Conclui o chamado", icone: <CircleCheck className="text-success" /> },
    { valor: "ressalva" as const, rotulo: ROTULOS_DO_RETORNO.ressalva, descricao: "Conclui e registra a ressalva", icone: <CircleAlert className="text-warning-fg" /> },
    { valor: "problema" as const, rotulo: ROTULOS_DO_RETORNO.problema, descricao: "Volta para o atendimento", icone: <CircleX className="text-danger" /> },
  ];

  return (
    <Card as="section" aria-labelledby={`${id}-titulo`} className="space-y-4 border-t-4 border-t-warning p-5">
      <div className="flex flex-wrap items-center gap-3">
        <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-md bg-warning-bg text-warning-fg">
          <FlaskConical size={18} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id={`${id}-titulo`} className="text-card-title font-semibold text-fg">{responde ? "Sua vez: teste a entrega" : "Teste da entrega"}</h2>
          <p className="text-helper text-fg-secondary tabular-nums">
            {prazo.vencido ? `O prazo era ${prazo.dia}` : `Até ${prazo.dia}${prazo.falta ? ` · ${prazo.falta}` : ""}`}
          </p>
        </div>
        {prazo.vencido && <Selo tom="perigo" className="font-semibold">Teste vencido</Selo>}
      </div>

      {itens.length > 0 && (
        <div className="space-y-1.5">
          <p className="c41-rotulo">O que testar</p>
          <ul className="space-y-1.5">
            {itens.map((item, i) => (
              <li key={i}>
                {responde
                  ? <Checkbox id={`${id}-item-${i}`} label={item} checked={marcados[i] ?? false} onChange={e => setMarcados(m => m.map((v, j) => j === i ? e.target.checked : v))} />
                  : <span className="flex gap-2 text-label text-fg-secondary"><span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-fg-muted" />{item}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {retornoPendente && (
        <p className="whitespace-pre-wrap break-words text-label text-fg">
          <span className="font-medium">{retornoPendente.quem} respondeu “{ROTULOS_DO_RETORNO[retornoPendente.retorno]}” em {retornoPendente.quando}: </span>
          {retornoPendente.texto}
        </p>
      )}

      {responde && (
        <form className="space-y-3" onSubmit={e => { e.preventDefault(); void enviar(); }}>
          <RadioGroup
            legenda="Como foi?"
            valor={resposta === "nao_testou" ? null : resposta}
            onChange={v => setResposta(v)}
            opcoes={opcoes}
            colunas="sm:grid-cols-3"
            disabled={travado}
          />
          {resposta && (
            <>
              <CampoForm label={ROTULO_DO_TEXTO[resposta]} htmlFor={`${id}-texto`} required={textoObrigatorio} helper={EFEITO[resposta]}>
                <Textarea id={`${id}-texto`} value={texto} onChange={e => setTexto(e.target.value)} required={textoObrigatorio} minLength={textoObrigatorio ? 5 : undefined} maxLength={2000} rows={3} disabled={travado}
                  placeholder="Cole um print com Ctrl+V, se ajudar."
                  onPaste={e => { const files = [...e.clipboardData.files]; if (files.length && !e.clipboardData.getData("text/plain")) { e.preventDefault(); adicionar(files); } }} />
              </CampoForm>
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" variant="ghost" size="sm" disabled={travado} onClick={() => seletor.current?.click()}><Paperclip size={14} aria-hidden />Anexar imagem</Button>
                <input ref={seletor} type="file" multiple accept={IMAGENS} hidden aria-hidden tabIndex={-1} onChange={e => { adicionar([...e.target.files ?? []]); e.target.value = ""; }} />
                {imagens.length > 0 && (
                  <ul aria-label="Imagens para enviar" className="flex flex-wrap gap-2">
                    {imagens.map(a => (
                      <li key={a.id} className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-border bg-surface-hover py-1 pl-2 pr-1 text-helper text-fg-secondary">
                        <span className="min-w-0 truncate text-fg">{a.file.name}</span>
                        <span className="shrink-0 text-fg-muted">{tamanhoDoArquivo(a.file.size)}</span>
                        {!a.enviado && <IconButton size="sm" title={`Retirar ${a.file.name}`} disabled={travado} onClick={() => setImagens(lista => lista.filter(x => x.id !== a.id))}><X size={12} /></IconButton>}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          )}
          {erro && <p role="alert" className="text-helper text-danger">{erro}</p>}
          <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
            {/* Discreto, e não um quarto cartão (tema 16A): escolhê-lo troca o campo e o botão. */}
            <Button type="button" variant="ghost" size="sm" aria-pressed={resposta === "nao_testou"} disabled={travado}
              className={resposta === "nao_testou" ? "bg-surface-hover text-fg" : ""}
              onClick={() => setResposta(r => r === "nao_testou" ? null : "nao_testou")}>
              Não consegui testar agora
            </Button>
            <span className="flex-1" />
            {conduz && <ConducaoDoTeste ocupado={travado} concluindo={concluindo} pendente={!!retornoPendente} onProrrogar={onProrrogar} onConcluir={onConcluir} />}
            <Button type="submit" disabled={!resposta || travado} loading={enviando} loadingLabel="Enviando…">
              {resposta ? ROTULO_DO_ENVIO[resposta] : "Enviar retorno"}
            </Button>
          </div>
        </form>
      )}

      {!responde && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <p className="min-w-0 flex-1 text-label text-fg-secondary">
            {conduz
              ? retornoPendente ? "Decida: prorrogue o prazo do teste ou conclua o chamado." : "Aguardando o retorno de quem pediu. Você pode prorrogar o prazo ou concluir sem o retorno."
              : "Quem pediu está testando a entrega e responde aqui."}
          </p>
          {conduz && <ConducaoDoTeste ocupado={ocupado} concluindo={concluindo} pendente={!!retornoPendente} onProrrogar={onProrrogar} onConcluir={onConcluir} />}
        </div>
      )}
    </Card>
  );
}

/** Para quem atende: prorrogar o prazo e concluir (com o retorno que espera decisão, ou sem retorno). */
function ConducaoDoTeste({ ocupado, concluindo, pendente, onProrrogar, onConcluir }: { ocupado: boolean; concluindo: boolean; pendente: boolean; onProrrogar: () => void; onConcluir: () => void }) {
  return (
    <span className="flex flex-wrap gap-2">
      <Button type="button" size="sm" variant="secondary" disabled={ocupado} onClick={onProrrogar}><CalendarClock size={14} aria-hidden />Prorrogar</Button>
      <Button type="button" size="sm" variant="secondary" disabled={ocupado} loading={concluindo} loadingLabel="Concluindo…" onClick={onConcluir}>{pendente ? "Concluir" : "Concluir sem retorno"}</Button>
    </span>
  );
}
