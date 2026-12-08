"use client";

// "Atualizado há X" e "Atualizar do Omie", para qualquer espelho do Omie
// (08/12/2026, FUN-1227). Nasceu no Estoque do cliente (BUG-1200, escolha E2 =
// A do Kauan) e saiu de lá quando a Produção precisou do mesmo: a peça é uma
// só, e cada tela diz só qual leitura pede e a dica do botão
// (`AtualizarEstoqueDoOmie`, `AtualizarProducaoDoOmie`).
//
// No alto da tela, ao lado do botão: quando foi a última atualização
// ("Atualizado há 7 h · hoje às 03:12, automática"), ou que está atualizando
// e há quanto tempo; o minuto do Omie aparece antes do clique, no próprio
// botão ("Pode atualizar às 10:43"); e a leitura de mais de um dia, ou que
// falhou, fica em amarelo com "Tentar de novo". As frases saem de
// `lib/integracoes/omie/atualizacaoDoEstoque.ts`; aqui só o relógio que as
// mantém em dia.
//
// O relógio começa na hora do servidor (`agoraDoServidor`), para o primeiro
// desenho no navegador ser igual ao do servidor, e anda de segundo em segundo
// enquanto há o que contar (atualizando, ou esperando o minuto do Omie); fora
// disso, a cada 30 s.

import { useEffect, useState, useTransition } from "react";
import { Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { podeAtualizarEm, textoDaAtualizacao, type LeituraNaTela } from "@/lib/integracoes/omie/atualizacaoDoEstoque";

export type PedirAtualizacao = (companyId: string) => Promise<{ success: true; jaLendo: boolean } | { error: string }>;

export function AtualizarDoOmie({
  companyId,
  leitura,
  agoraDoServidor,
  atualizar,
  dica,
}: {
  companyId: string;
  leitura: LeituraNaTela | null;
  agoraDoServidor: number;
  /** A Server Action da tela, que pede a leitura em segundo plano. */
  atualizar: PedirAtualizacao;
  /** A dica do botão: quando o Connect atualiza sozinho e o que a leitura faz. */
  dica: string;
}) {
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, startTransition] = useTransition();
  const [relogio, setRelogio] = useState(agoraDoServidor);
  // A página relida pelo servidor traz uma hora mais nova: vale a maior.
  const agora = Math.max(relogio, agoraDoServidor);
  const contando = !!leitura && (leitura.lendo || podeAtualizarEm(leitura, agora) !== null);
  useEffect(() => {
    const proximo = setTimeout(() => setRelogio(Date.now()), contando ? 1000 : 30_000);
    return () => clearTimeout(proximo);
  }, [relogio, contando]);
  const t = leitura ? textoDaAtualizacao(leitura, agora) : null;
  const amarelo = t?.estado === "atrasada" || t?.estado === "falhou";

  return (
    <span className="inline-flex flex-wrap items-center justify-end gap-x-3 gap-y-1.5">
      {erro && (
        <span role="status" className="text-helper text-danger max-w-xs">
          {erro}
        </span>
      )}
      {t && (
        <span className={`inline-flex items-center gap-1.5 text-helper ${amarelo ? "text-warning-fg" : "text-fg-secondary"}`}>
          {t.estado === "atualizando" ? (
            <Loader2 className="size-3.5 shrink-0 animate-spin text-brand" aria-hidden />
          ) : (
            <span aria-hidden className={`size-2 shrink-0 rounded-full ${amarelo ? "bg-warning" : t.estado === "em-dia" ? "bg-success" : "bg-border"}`} />
          )}
          <span>
            {t.frase}
            {t.detalhe && <span className={amarelo ? undefined : "text-fg-muted"}> · {t.detalhe}</span>}
          </span>
        </span>
      )}
      <Button
        type="button"
        variant="secondary"
        size="sm"
        data-dica={dica}
        disabled={!!t?.travado && !leitura?.lendo}
        loading={pendente || !!leitura?.lendo}
        loadingLabel="Atualizando…"
        onClick={() => {
          setErro(null);
          startTransition(async () => {
            const r = await atualizar(companyId);
            if ("error" in r) setErro(r.error);
          });
        }}
      >
        {t?.travado ? (
          t.botao
        ) : (
          <>
            <RefreshCw size={14} aria-hidden /> {t?.botao ?? "Atualizar do Omie"}
          </>
        )}
      </Button>
    </span>
  );
}
