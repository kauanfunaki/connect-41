"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Aviso } from "@/components/ui/Aviso";
import { Selo } from "@/components/ui/Selo";
import { FormFooter } from "@/components/ui/FormFooter";
import { enviarGuiaAction, type OpcoesDoEnvio } from "@/app/(app)/autorizacoes/guias/actions";

export type GuiaParaEnviar = {
  id: string;
  empresa: string;
  descricao: string;
  valor: string;
  vencimento: string;
  arquivoId: string | null;
  para: { nome: string; email: string }[];
  opcoes?: OpcoesDoEnvio;
};

type Resposta = { situacao: "enviando" } | { situacao: "enviada"; aviso: string | null } | { situacao: "falhou"; erro: string; confirmar: boolean };

/**
 * A conferência antes de mandar (16/12/2026, FUN-1373): o que vai e para quem,
 * guia por guia, e o andamento do envio na mesma janela. Uma por vez: cada linha
 * mostra a resposta dela, e "Parar" deixa o resto na fila.
 */
export function EnviarGuias({ guias, onClose }: { guias: GuiaParaEnviar[]; onClose: () => void }) {
  const router = useRouter();
  const [respostas, setRespostas] = useState<Record<string, Resposta>>({});
  const [enviando, setEnviando] = useState(false);
  // Um objeto que não muda: o laço lê o valor de agora, não o do clique.
  const [controle] = useState(() => ({ parar: false }));
  const comecou = Object.keys(respostas).length > 0;
  const feitas = guias.filter((g) => respostas[g.id] && respostas[g.id].situacao !== "enviando").length;
  const enviadas = guias.filter((g) => respostas[g.id]?.situacao === "enviada").length;

  async function enviarUma(g: GuiaParaEnviar, extra: OpcoesDoEnvio = {}) {
    setRespostas((r) => ({ ...r, [g.id]: { situacao: "enviando" } }));
    const r = await enviarGuiaAction(g.id, { ...g.opcoes, ...extra }).catch(() => ({
      ok: false as const,
      erro: "A conexão caiu. Feche esta janela e confira na lista se a guia saiu antes de enviar de novo.",
      confirmar: false,
    }));
    setRespostas((antes) => ({
      ...antes,
      [g.id]: r.ok ? { situacao: "enviada", aviso: r.aviso } : { situacao: "falhou", erro: r.erro, confirmar: r.confirmar === true },
    }));
  }

  async function enviarTodas() {
    controle.parar = false;
    setEnviando(true);
    for (const g of guias) {
      if (controle.parar) break;
      await enviarUma(g);
    }
    setEnviando(false);
    router.refresh();
  }

  async function enviarConferida(g: GuiaParaEnviar) {
    setEnviando(true);
    await enviarUma(g, { pdfConferido: true });
    setEnviando(false);
    router.refresh();
  }

  function fechar() {
    // Fechar no meio para depois da guia que está saindo.
    controle.parar = true;
    router.refresh();
    onClose();
  }

  const quantas = guias.length === 1 ? "1 guia" : `${guias.length} guias`;
  return (
    <Modal open onClose={fechar} title={comecou ? `Enviadas ${enviadas} de ${guias.length}` : `Enviar ${quantas} por e-mail`} maxWidth="max-w-2xl">
      <div className="space-y-4">
        {!comecou && (
          <p className="text-helper text-fg-secondary">
            Cada contato recebe um e-mail com o PDF anexo. Confira a empresa e para quem vai: depois de enviado, não dá para desfazer.
          </p>
        )}
        <ul aria-live="polite" className="divide-y divide-border-soft rounded-lg border border-border">
          {guias.map((g) => {
            const r = respostas[g.id];
            return (
              <li key={g.id} className="space-y-1 px-4 py-3">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <span className="text-ui font-semibold text-fg">{g.empresa}</span>
                  {r?.situacao === "enviando" && <Selo tom="marca">Enviando…</Selo>}
                  {r?.situacao === "enviada" && <Selo tom={r.aviso ? "atencao" : "sucesso"}>{r.aviso ? "Enviada em parte" : "Enviada"}</Selo>}
                  {r?.situacao === "falhou" && <Selo tom="perigo">Não enviada</Selo>}
                </div>
                <p className="text-fs-2 text-fg">
                  {g.descricao} · {g.valor} · vence {g.vencimento}
                  {g.arquivoId && (
                    <>
                      {" · "}
                      <a href={`/api/arquivos/${g.arquivoId}?ver=1`} target="_blank" rel="noreferrer" className="text-brand underline">
                        Ver o PDF
                      </a>
                    </>
                  )}
                </p>
                <p className="text-fs-2 text-fg-secondary wrap-anywhere">Para: {g.para.map((d) => `${d.nome} <${d.email}>`).join(", ")}</p>
                {r?.situacao === "enviada" && r.aviso && <Aviso tom="atencao">{r.aviso}</Aviso>}
                {r?.situacao === "falhou" && (
                  <Aviso tom={r.confirmar ? "atencao" : "perigo"}>
                    <span>{r.erro}</span>
                    {r.confirmar && (
                      <Button size="xs" variant="secondary" className="ml-2" disabled={enviando} onClick={() => void enviarConferida(g)}>
                        Conferi o PDF, enviar
                      </Button>
                    )}
                  </Aviso>
                )}
              </li>
            );
          })}
        </ul>
        {!comecou ? (
          <FormFooter fixo="modal" pending={false} submitLabel={`Enviar ${quantas}`} onSubmit={() => void enviarTodas()} onCancel={fechar} />
        ) : (
          <FormFooter
            fixo="modal"
            pending={enviando}
            pendingLabel="Enviando…"
            submitLabel="Fechar"
            onSubmit={fechar}
            nota={enviando && guias.length > 1 ? `${feitas} de ${guias.length}` : undefined}
            secundaria={enviando && guias.length > 1 ? { rotulo: "Parar depois desta", onClick: () => (controle.parar = true), noEnvio: true } : undefined}
          />
        )}
      </div>
    </Modal>
  );
}
