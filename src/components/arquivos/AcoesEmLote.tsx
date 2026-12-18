"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { ArrowRight, CircleCheck, Info, Undo2, X } from "lucide-react";
import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { CampoForm } from "@/components/ui/CampoForm";
import { FormFooter } from "@/components/ui/FormFooter";
import { IconButton } from "@/components/ui/IconButton";
import { Modal } from "@/components/ui/Modal";
import { Select } from "@/components/ui/Select";
import { Selo } from "@/components/ui/Selo";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";
import { useToast } from "@/components/ui/Toast";
import { MAXIMO_DE_LEITURAS, contarArquivos, contarItensDoLote, fraseDoLote, type AcaoDoLote, type LoteFeito, type PreviaDoLote, type TipoDaAcao } from "@/lib/drive/lote";
import { DEFINICAO_DO_TIPO, PADROES_NO_LOTE } from "@/lib/drive/regrasDaPasta/tipos";
import type { DestinoNaTela } from "@/lib/drive/tela";
import { desfazerLote, excluirEmLote, moverEmLote, renomearEmLote, verPreviaDoLote } from "@/app/(app)/arquivos/loteActions";

const FALHA = "Não deu para falar com o Connect. Tente de novo.";

const TITULO: Record<TipoDaAcao, string> = { mover: "Mover", renomear: "Renomear", lixeira: "Mandar para a lixeira" };

/** O botão de confirmar diz quantos arquivos (e pastas, ao mover) mudam. */
function rotuloDoBotao(tipo: TipoDaAcao, linhas: readonly { pasta?: boolean }[]): string {
  if (linhas.length === 0) return TITULO[tipo];
  const quantos = contarDaPrevia(linhas);
  return tipo === "lixeira" ? `Mandar ${quantos} para a lixeira` : `${TITULO[tipo]} ${quantos}`;
}

/** "2 pastas e 3 arquivos": as linhas da prévia, separando as pastas. */
const contarDaPrevia = (linhas: readonly { pasta?: boolean }[]) => {
  const pastas = linhas.filter((l) => l.pasta).length;
  return contarItensDoLote(pastas, linhas.length - pastas);
};

/**
 * Uma ação sobre os arquivos escolhidos (16/12/2026, FUN-1400, R7): escolhe o
 * destino ou o padrão do nome, vê arquivo por arquivo o que muda e confirma. O
 * que não pode ir aparece primeiro, com o motivo, e fica como está.
 */
export function DialogoDoLote({
  tipo,
  pastaId,
  ids,
  pastaIds = [],
  destinos,
  onClose,
  onFeito,
}: {
  tipo: TipoDaAcao;
  pastaId: string;
  ids: string[];
  /** As subpastas marcadas (18/12/2026, MEL-1476, F1): só para mover. */
  pastaIds?: string[];
  destinos: DestinoNaTela[];
  onClose: () => void;
  onFeito: (feito: LoteFeito, frase: string) => void;
}) {
  const [escolha, setEscolha] = useState("");
  const [previa, setPrevia] = useState<PreviaDoLote | null>(null);
  const [carregando, setCarregando] = useState(tipo === "lixeira");
  const [erro, setErro] = useState<string | null>(null);
  const [aplicando, startAplicando] = useTransition();
  // Só vale a resposta do último pedido: trocar de destino depressa não mostra a prévia do anterior.
  const pedido = useRef(0);

  function pedir(acao: AcaoDoLote) {
    const este = ++pedido.current;
    verPreviaDoLote(pastaId, ids, acao, pastaIds)
      .catch(() => ({ error: FALHA }))
      .then((r) => {
        if (este !== pedido.current) return;
        setCarregando(false);
        if ("error" in r) setErro(r.error);
        else setPrevia({ linhas: r.linhas, avisos: r.avisos });
      });
  }

  // A lixeira não tem o que escolher: a prévia vem ao abrir.
  useEffect(() => {
    if (tipo !== "lixeira") return;
    pedir({ tipo: "lixeira" });
    const contador = pedido;
    return () => {
      contador.current++;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- uma vez por abertura: o diálogo monta a cada ação
  }, []);

  function escolher(valor: string) {
    setEscolha(valor);
    setPrevia(null);
    setErro(null);
    setCarregando(valor !== "");
    if (valor) pedir(tipo === "mover" ? { tipo: "mover", destinoId: valor } : { tipo: "renomear", padrao: valor });
    else pedido.current++;
  }

  const ficam = previa?.linhas.filter((l) => l.motivo) ?? [];
  const mudam = previa?.linhas.filter((l) => !l.motivo) ?? [];
  const opcoes = destinos.filter((d) => d.id !== pastaId);
  const demais = tipo === "renomear" && ids.length > MAXIMO_DE_LEITURAS;

  function aplicar() {
    setErro(null);
    startAplicando(async () => {
      const idsQueVao = mudam.filter((l) => !l.pasta).map((l) => l.arquivoId);
      const pastasQueVao = mudam.filter((l) => l.pasta).map((l) => l.arquivoId);
      const r = await (tipo === "mover"
        ? moverEmLote(pastaId, idsQueVao, escolha, pastasQueVao)
        : tipo === "renomear"
          ? renomearEmLote(pastaId, mudam.map((l) => ({ id: l.arquivoId, antes: l.nomeAntes, depois: l.nomeDepois! })))
          : excluirEmLote(pastaId, idsQueVao)
      ).catch(() => ({ error: FALHA }));
      if ("error" in r) {
        setErro(r.error);
        return;
      }
      onFeito(r.feito, fraseDoLote(r.feito, destinos.find((d) => d.id === escolha)?.rotulo ?? null));
    });
  }

  return (
    <Modal open onClose={() => !aplicando && onClose()} title={tipo === "lixeira" ? "Mandar para a lixeira" : `${TITULO[tipo]} ${contarItensDoLote(pastaIds.length, ids.length)}`} maxWidth="max-w-2xl">
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (mudam.length > 0) aplicar();
        }}
      >
        {tipo === "mover" &&
          (opcoes.length === 0 ? (
            <VazioDeSecao>Não há outra pasta onde você possa pôr o que foi marcado.</VazioDeSecao>
          ) : (
            <CampoForm label="Para" htmlFor="lote-destino">
              <Select id="lote-destino" value={escolha} disabled={aplicando} onChange={(e) => escolher(e.target.value)}>
                <option value="">Escolha a pasta</option>
                {opcoes.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.rotulo}
                  </option>
                ))}
              </Select>
            </CampoForm>
          ))}
        {tipo === "renomear" &&
          (demais ? (
            <Aviso tom="atencao" icone={<Info />}>
              O Connect abre e lê cada arquivo: escolha até {MAXIMO_DE_LEITURAS} por vez. Você escolheu {ids.length}.
            </Aviso>
          ) : (
            <CampoForm label="Padrão do nome" htmlFor="lote-padrao" helper="O Connect lê cada nota e monta o nome. Nada muda antes de você confirmar.">
              <Select id="lote-padrao" value={escolha} disabled={aplicando} onChange={(e) => escolher(e.target.value)}>
                <option value="">Escolha o padrão</option>
                {PADROES_NO_LOTE.map((p) => (
                  <option key={p.codigo} value={p.codigo}>
                    {DEFINICAO_DO_TIPO[p.tipo].rotulo}: {p.modelo}
                  </option>
                ))}
              </Select>
            </CampoForm>
          ))}
        {tipo === "lixeira" && <p className="text-ui text-fg-secondary">Os arquivos saem da tela e do portal. Ficam 30 dias na lixeira, e dá para restaurar.</p>}

        {carregando && <VazioDeSecao anunciar>{tipo === "renomear" ? `Lendo ${contarArquivos(ids.length)}…` : "Conferindo os arquivos…"}</VazioDeSecao>}
        {previa?.avisos.map((a) => (
          <Aviso key={a} tom="atencao" icone={<Info />}>
            {a}
          </Aviso>
        ))}
        {previa && previa.linhas.length > 0 && (
          <div className="flex flex-col gap-2">
            <p role="status" className="text-helper text-fg-muted">
              {mudam.length === 0 ? "Nada muda" : `${contarDaPrevia(mudam)} ${mudam.length === 1 ? "muda" : "mudam"}`}
              {ficam.length > 0 && ` e ${contarDaPrevia(ficam)} ${ficam.length === 1 ? "fica como está" : "ficam como estão"}`}.
            </p>
            <ul tabIndex={0} aria-label="Prévia" className="max-h-72 divide-y divide-border overflow-y-auto rounded-lg border border-border">
              {[...ficam, ...mudam].map((l) => (
                <li key={l.arquivoId} className="flex flex-col gap-1 px-3 py-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`min-w-0 truncate text-fs-3 ${l.nomeDepois ? "text-fg-muted" : "text-fg"}`} data-dica={l.nomeAntes}>
                      {l.nomeAntes}
                    </span>
                    {l.nomeDepois && <ArrowRight size={12} className="shrink-0 text-fg-muted" aria-label="vira" />}
                    {l.nomeDepois && (
                      <span className="min-w-0 truncate text-fs-3 font-medium text-fg" data-dica={l.nomeDepois}>
                        {l.nomeDepois}
                      </span>
                    )}
                    {l.motivo && (
                      <Selo tom="atencao" className="ml-auto shrink-0">
                        Fica como está
                      </Selo>
                    )}
                  </div>
                  {l.motivo && <p className="text-helper text-fg-muted">{l.motivo}</p>}
                </li>
              ))}
            </ul>
          </div>
        )}

        <FormFooter
          pending={aplicando}
          submitLabel={rotuloDoBotao(tipo, mudam)}
          pendingLabel={tipo === "mover" ? "Movendo…" : tipo === "renomear" ? "Renomeando…" : "Mandando…"}
          submitVariant={tipo === "lixeira" ? "danger" : "primary"}
          submitDisabled={mudam.length === 0}
          onCancel={onClose}
          erro={erro ?? undefined}
          fixo="modal"
        />
      </form>
    </Modal>
  );
}

/**
 * O lote que acabou de ser feito, com o "Desfazer". Fica acima da lista até a
 * pessoa fechar, fazer outro lote ou sair da tela: um aviso que some sozinho
 * não daria tempo de conferir a pasta antes de decidir.
 */
export function FaixaDoLote({ lote, onFechar, onDesfeito }: { lote: { feito: LoteFeito; frase: string } | null; onFechar: () => void; onDesfeito: () => void }) {
  const toast = useToast();
  const [desfazendo, startDesfazendo] = useTransition();

  function desfazer(feito: LoteFeito) {
    startDesfazendo(async () => {
      const r = await desfazerLote(feito).catch(() => ({ error: FALHA }));
      if ("error" in r) {
        toast.error(r.error);
        return;
      }
      toast.success(r.aviso ? `Lote desfeito. ${r.aviso}` : "Lote desfeito.");
      onDesfeito();
    });
  }

  // A região fica montada mesmo vazia: o leitor de tela só anuncia o que entra numa que já existia.
  return (
    <div role="status" className={lote ? undefined : "sr-only"}>
      {lote && (
        <Aviso tom="sucesso" icone={<CircleCheck />}>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <span className="min-w-0 flex-1">{lote.frase}</span>
            <Button type="button" variant="secondary" size="xs" onClick={() => desfazer(lote.feito)} loading={desfazendo} loadingLabel="Desfazendo…">
              <Undo2 size={13} aria-hidden /> Desfazer
            </Button>
            <IconButton size="sm" aria-label="Fechar aviso" onClick={onFechar} disabled={desfazendo}>
              <X size={14} />
            </IconButton>
          </div>
        </Aviso>
      )}
    </div>
  );
}
