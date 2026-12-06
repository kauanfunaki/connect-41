"use client";

import { useRef, useState, useTransition, type ReactNode } from "react";
import { Lock, Send } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Aviso } from "@/components/ui/Aviso";
import { useToast } from "@/components/ui/Toast";
import { CampoDaMensagem, CompositorDaConversa, type ModoDoCompositor } from "@/components/shared/CompositorDaConversa";
import { CAMPO_DA_PASTA, type DestinoNaTela } from "@/lib/drive/tela";
import { DEPOIS_DA_RESPOSTA } from "@/lib/solicitacoes/regras";
import { CampoDeAnexos } from "./CampoDeAnexos";

type RespostaDaAcao = { error: string } | { ok: true; aviso?: string | null };

const MODOS: ModoDoCompositor[] = [
  { chave: "cliente", rotulo: "Responder ao cliente", icone: <Send /> },
  { chave: "nota", rotulo: "Nota interna", icone: <Lock /> },
];

/**
 * A caixa de escrever da conversa com o cliente, na tela da equipe
 * (06/12/2026, MEL-1138): a moldura comum das conversas
 * (`CompositorDaConversa`), parada embaixo das mensagens, no lugar do
 * formulário de Mensagem, Anexos, "Depois de enviar" e a caixa de marcar da
 * nota interna.
 *
 * O que viaja para a action é o mesmo de antes (`ResponderPendencia`): o
 * `alvo` no `campo`, `body`, `anexos`, e, na solicitação, `interna` e
 * `depois`; a pasta do "Guardar também em Arquivos" no mesmo nome de campo. A
 * nota interna virou aba, como no Atendimento.
 *
 * - `notaInterna`: mostra as abas Responder ao cliente · Nota interna.
 * - `depois`: o "Depois" ao lado do Enviar (a situação da solicitação).
 * - `clienteTravado`: por que não dá para responder ao cliente agora
 *   (solicitação encerrada) — a aba fica apagada, com o motivo na dica, e a
 *   caixa abre na nota.
 * - `destinos`: as pastas da empresa para guardar uma cópia dos anexos.
 */
export function ResponderNaConversa({
  alvo,
  campo = "requestId",
  acao,
  linhaDoCliente,
  notaInterna = false,
  depois = false,
  clienteTravado = null,
  destinos = null,
}: {
  alvo: string;
  campo?: string;
  acao: (formData: FormData) => Promise<RespostaDaAcao>;
  /** Como a resposta chega ao cliente, na linha de cima da caixa. */
  linhaDoCliente: ReactNode;
  notaInterna?: boolean;
  depois?: boolean;
  clienteTravado?: string | null;
  destinos?: DestinoNaTela[] | null;
}) {
  const [modoEscolhido, setModo] = useState<"cliente" | "nota">("cliente");
  const modo = notaInterna && (clienteTravado || modoEscolhido === "nota") ? "nota" : "cliente";
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [texto, setTexto] = useState("");
  // Trocar a chave remonta o formulário: limpa os arquivos escolhidos sem
  // controlar campo de arquivo por estado, que o navegador não deixa.
  const [versao, setVersao] = useState(0);
  const [pendente, startTransition] = useTransition();
  const form = useRef<HTMLFormElement>(null);
  const toast = useToast();
  const nota = modo === "nota";

  const modos = notaInterna ? MODOS.map((m) => (m.chave === "cliente" && clienteTravado ? { ...m, desabilitado: true, dica: clienteTravado } : m)) : undefined;

  return (
    <form
      ref={form}
      key={versao}
      className="shrink-0"
      onSubmit={(e) => {
        e.preventDefault();
        const dados = new FormData(e.currentTarget);
        setErro(null);
        setAviso(null);
        startTransition(async () => {
          const r = await acao(dados);
          if ("error" in r) {
            setErro(r.error);
            return;
          }
          setTexto("");
          setVersao((v) => v + 1);
          if (r.aviso) setAviso(r.aviso);
          toast.success(nota ? "Nota interna gravada." : "Mensagem enviada.");
        });
      }}
    >
      <input type="hidden" name={campo} value={alvo} />
      {nota && <input type="hidden" name="interna" value="1" />}
      <CompositorDaConversa
        modos={modos}
        modo={modo}
        aoMudarModo={(k) => setModo(k as "cliente" | "nota")}
        linha={nota ? "Só a equipe vê. Não vai para o cliente." : linhaDoCliente}
        avisos={
          erro || aviso ? (
            <>
              {erro && <Aviso>{erro}</Aviso>}
              {aviso && <Aviso tom="atencao">{aviso}</Aviso>}
            </>
          ) : null
        }
        ferramentas={
          <>
            <CampoDeAnexos idBase={`anexo-${alvo}`} variante="botao" />
            {destinos && destinos.length > 0 && (
              // Fica sempre à vista (o campo pedido aparece sempre); vale para os anexos desta mensagem.
              <Select
                aria-label="Guardar os anexos também em Arquivos"
                data-dica="Uma cópia dos anexos vai para a pasta escolhida da empresa. O anexo continua aqui."
                name={CAMPO_DA_PASTA}
                defaultValue=""
                compact
                className="w-auto max-w-56"
              >
                <option value="">Não guardar em Arquivos</option>
                {destinos.map((d) => (
                  <option key={d.id} value={d.id}>
                    Guardar em {d.rotulo}
                  </option>
                ))}
              </Select>
            )}
          </>
        }
        acoes={
          <>
            {depois && !nota && (
              <label className="flex items-center gap-2 text-micro text-fg-muted">
                Depois:
                <Select name="depois" defaultValue="EM_ANDAMENTO" compact className="w-auto" aria-label="Depois de enviar">
                  {DEPOIS_DA_RESPOSTA.map((d) => (
                    <option key={d.valor} value={d.valor}>
                      {d.rotulo}
                    </option>
                  ))}
                </Select>
              </label>
            )}
            <Button type="submit" size="sm" loading={pendente} loadingLabel="Enviando…">
              <Send size={14} /> {nota ? "Anotar" : "Enviar"}
            </Button>
          </>
        }
        pe="Ctrl+Enter envia."
      >
        <CampoDaMensagem
          id={`resposta-${alvo}`}
          name="body"
          maxLength={5000}
          aria-label={nota ? "Nota interna" : "Resposta ao cliente"}
          placeholder={nota ? "Escreva para a equipe" : "Escreva para o cliente"}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && !pendente) {
              e.preventDefault();
              form.current?.requestSubmit();
            }
          }}
        />
      </CompositorDaConversa>
    </form>
  );
}
