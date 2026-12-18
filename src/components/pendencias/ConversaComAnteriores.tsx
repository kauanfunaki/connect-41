"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Aviso } from "@/components/ui/Aviso";
import { ConversaDaPendencia } from "@/components/pendencias/ConversaDaPendencia";
import type { MensagemDaConversa } from "@/lib/financeiro/comunicacao/regras";

type Pagina = { mensagens: MensagemDaConversa[]; temAnteriores: boolean };
export type CarregarAnteriores = (cursor: { em: Date; id: string }) => Promise<{ error: string } | Pagina>;

/** Junta duas leituras da conversa sem repetir mensagem, na ordem da tela (data, depois id). */
function mesclar(antigas: MensagemDaConversa[], novas: MensagemDaConversa[]): MensagemDaConversa[] {
  const porId = new Map<string, MensagemDaConversa>();
  for (const m of antigas) porId.set(m.id, m);
  for (const m of novas) porId.set(m.id, m);
  return [...porId.values()].sort((a, b) => a.criadaEm.getTime() - b.criadaEm.getTime() || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/**
 * A conversa livre com o cliente com o "Carregar mensagens anteriores"
 * (18/12/2026, MEL-1480): abre nas mais novas e traz as de antes por cursor,
 * como a conversa do WhatsApp do Recrutamento. Era um teto de 300 com o aviso
 * "Mostrando as 300 mensagens mais recentes" e nenhum caminho para as outras.
 *
 * `base` é a página das mais novas que o servidor mandou por último: quando ela
 * muda (mensagem nova), as anteriores já carregadas continuam na tela.
 */
export function ConversaComAnteriores({
  inicial,
  carregar,
  baseDoDownload,
  ladoDeQuemVe,
  moldura,
}: {
  inicial: Pagina;
  carregar: CarregarAnteriores;
  baseDoDownload: string;
  ladoDeQuemVe: "EQUIPE" | "CLIENTE";
  moldura?: boolean;
}) {
  const [estado, setEstado] = useState<{ base: MensagemDaConversa[]; antigas: MensagemDaConversa[]; temAnteriores: boolean | null }>({
    base: inicial.mensagens,
    antigas: [],
    temAnteriores: null,
  });
  if (estado.base !== inicial.mensagens) {
    setEstado({
      base: inicial.mensagens,
      antigas: estado.antigas.length > 0 ? mesclar(estado.antigas, estado.base) : [],
      temAnteriores: estado.temAnteriores,
    });
  }
  const mensagens = estado.antigas.length > 0 ? mesclar(estado.antigas, inicial.mensagens) : inicial.mensagens;
  const temAnteriores = estado.temAnteriores ?? inicial.temAnteriores;
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function carregarAnteriores() {
    const primeira = mensagens[0];
    if (!primeira) return;
    setCarregando(true);
    setErro(null);
    try {
      const r = await carregar({ em: primeira.criadaEm, id: primeira.id });
      if ("error" in r) setErro(r.error);
      else setEstado((e) => ({ ...e, antigas: mesclar(r.mensagens, e.antigas), temAnteriores: r.temAnteriores }));
    } catch {
      setErro("Não deu para falar com o servidor. Confira a conexão e tente de novo.");
    } finally {
      setCarregando(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      {temAnteriores && mensagens.length > 0 && (
        <div className="flex justify-center">
          <Button size="sm" variant="secondary" disabled={carregando} onClick={() => void carregarAnteriores()}>
            {carregando ? "Carregando…" : "Carregar mensagens anteriores"}
          </Button>
        </div>
      )}
      {erro && <Aviso tom="perigo">{erro}</Aviso>}
      <ConversaDaPendencia mensagens={mensagens} baseDoDownload={baseDoDownload} ladoDeQuemVe={ladoDeQuemVe} moldura={moldura} />
    </div>
  );
}
