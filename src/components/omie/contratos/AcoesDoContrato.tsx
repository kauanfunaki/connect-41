"use client";

// As ações do contrato de serviço que gravam no Omie (08/12/2026, FUN-1262),
// na gaveta do contrato e no "Mais ações" do cabeçalho. Cada uma abre a
// prévia (`PreviaNoOmie`) numa janela e só grava no "Confirmar".
//
// - Editar no Omie (o formulário, `FormularioDoContrato.tsx`);
// - Ativar, Suspender e Reativar no Omie, conforme a situação;
// - Faturar agora e, no "Mais ações" do cabeçalho, "Faturar o mês": desligados
//   enquanto a NFS-e estiver em pausa (decisão C5) — aparecem apagados, com o
//   motivo (a regra do campo pedido que aparece sempre).

import { useState, useTransition } from "react";
import { CirclePause, Play, ReceiptText } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { ItemDoMenu } from "@/components/ui/Popover";
import { MenuDeMaisAcoes } from "@/components/ui/MenuDeMaisAcoes";
import { useToast } from "@/components/ui/Toast";
import { PreviaNoOmie } from "@/components/omie/PreviaNoOmie";
import { ACOES_DE_SITUACAO, acoesDaSituacao, PAUSA_DO_FATURAMENTO, type AcaoDeSituacao, type ContratoNaTela } from "@/lib/integracoes/omie/contratos";
import type { PreviaParaATela } from "@/lib/integracoes/omie/contasNoOmieFluxo";
import {
  confirmarFaturamentoDoContrato,
  confirmarFaturamentoDoMes,
  confirmarSituacaoDoContrato,
  previaDaSituacaoDoContrato,
  previaDoFaturamentoDoContrato,
  previaDoFaturamentoDoMes,
} from "@/app/(app)/contratos-de-servico/actions";
import { EditarContratoNoOmie } from "./FormularioDoContrato";
import { RodapeDaJanela } from "@/components/ui/RodapeDaJanela";

type PreviaPronta = Extract<PreviaParaATela, { ok: true }>;
type Resultado = { ok: true; mensagem: string; aviso: string | null } | { ok: false; erro: string };

type Gravacao = {
  titulo: string;
  rotuloDoConfirmar: string;
  pedirPrevia: () => Promise<PreviaParaATela>;
  confirmar: (p: PreviaPronta) => Promise<Resultado>;
};

/**
 * A janela da prévia: pede a prévia ao abrir e grava no "Confirmar". A prévia
 * que falha (porta, situação, o Omie) aparece na própria janela, no lugar dela.
 * Devolve quem abre e a janela, que mora fora do botão ou do menu.
 */
function useJanelaComPrevia(g: Gravacao): { abrir: () => void; janela: React.ReactNode } {
  const [aberto, setAberto] = useState(false);
  const [previa, setPrevia] = useState<PreviaParaATela | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, startTransition] = useTransition();
  const toast = useToast();
  const fechar = () => {
    if (pendente) return;
    setAberto(false);
    setPrevia(null);
    setErro(null);
  };
  const abrir = () => {
    setAberto(true);
    setPrevia(null);
    setErro(null);
    startTransition(async () => setPrevia(await g.pedirPrevia()));
  };
  const janela = (
    <Modal open={aberto} onClose={fechar} title={g.titulo} maxWidth="max-w-xl">
      {previa === null ? (
        <p className="py-6 text-center text-fs-2 text-fg-muted">Preparando a prévia…</p>
      ) : !previa.ok ? (
        <div className="flex flex-col gap-4">
          <Aviso tom="atencao">{previa.erro}</Aviso>
          <RodapeDaJanela>
            <Button variant="secondary" onClick={fechar}>
              Fechar
            </Button>
          </RodapeDaJanela>
        </div>
      ) : (
        <PreviaNoOmie
          empresa={previa.empresa}
          previas={previa.previas}
          pendente={pendente}
          erro={erro}
          rotuloDoConfirmar={g.rotuloDoConfirmar}
          onVoltar={fechar}
          onConfirmar={() => {
            setErro(null);
            startTransition(async () => {
              const r = await g.confirmar(previa);
              if (!r.ok) {
                setErro(r.erro);
                return;
              }
              setAberto(false);
              setPrevia(null);
              if (r.aviso) toast.show(`${r.mensagem} ${r.aviso}`);
              else toast.success(r.mensagem);
            });
          }}
        />
      )}
    </Modal>
  );
  return { abrir, janela };
}

function BotaoComPrevia({ rotulo, icone, desabilitado, ...g }: Gravacao & { rotulo: string; icone: React.ReactNode; desabilitado: string | null }) {
  const { abrir, janela } = useJanelaComPrevia(g);
  return (
    <>
      <Button variant="secondary" size="sm" disabled={!!desabilitado} data-dica={desabilitado ?? undefined} onClick={abrir}>
        {icone} {rotulo}
      </Button>
      {janela}
    </>
  );
}

const ICONE: Record<AcaoDeSituacao, React.ReactNode> = {
  ativar: <Play size={14} aria-hidden />,
  suspender: <CirclePause size={14} aria-hidden />,
  reativar: <Play size={14} aria-hidden />,
};

/** O motivo de "Faturar agora" ficar apagado; nulo quando pode. */
export function motivoDeNaoFaturar(c: Pick<ContratoNaTela, "situacao" | "faturadoNoMes">, hojeISO: string, faturarLigado: boolean, semPermissao: string | null): string | null {
  if (semPermissao) return semPermissao;
  if (!faturarLigado) return PAUSA_DO_FATURAMENTO;
  if (c.situacao !== "ativo") return "Só contrato ativo se fatura.";
  if (c.faturadoNoMes === hojeISO.slice(0, 7)) return "O Omie já faturou este contrato neste mês.";
  return null;
}

/** As ações na gaveta do contrato. Sem permissão de gravar, os botões aparecem apagados com o motivo. */
export function AcoesDoContrato({
  companyId,
  hojeISO,
  contrato,
  semPermissao,
  faturarLigado,
}: {
  companyId: string;
  hojeISO: string;
  contrato: ContratoNaTela;
  /** O motivo de não poder gravar; nulo para quem é do setor. */
  semPermissao: string | null;
  faturarLigado: boolean;
}) {
  const cancelado = contrato.situacao === "cancelado";
  return (
    <div className="flex flex-wrap items-center gap-2">
      <EditarContratoNoOmie companyId={companyId} hojeISO={hojeISO} contrato={contrato} desabilitado={semPermissao ?? (cancelado ? "Contrato cancelado não se altera: inclua um novo." : null)} />
      {acoesDaSituacao(contrato.situacao).map((a) => (
        <BotaoComPrevia
          key={a}
          rotulo={ACOES_DE_SITUACAO[a].rotulo}
          icone={ICONE[a]}
          desabilitado={semPermissao}
          titulo={ACOES_DE_SITUACAO[a].titulo}
          rotuloDoConfirmar={ACOES_DE_SITUACAO[a].rotulo}
          pedirPrevia={() => previaDaSituacaoDoContrato(companyId, contrato.id, a)}
          confirmar={(p) => confirmarSituacaoDoContrato(companyId, contrato.id, a, p.versao)}
        />
      ))}
      <BotaoComPrevia
        rotulo="Faturar agora"
        icone={<ReceiptText size={14} aria-hidden />}
        desabilitado={motivoDeNaoFaturar(contrato, hojeISO, faturarLigado, semPermissao)}
        titulo="Faturar o contrato agora no Omie"
        rotuloDoConfirmar="Faturar no Omie"
        pedirPrevia={() => previaDoFaturamentoDoContrato(companyId, contrato.id)}
        confirmar={(p) => confirmarFaturamentoDoContrato(companyId, contrato.id, p.versao)}
      />
    </div>
  );
}

/**
 * O "Mais ações" do cabeçalho: "Faturar o mês", os contratos que o Omie diz
 * "a faturar até hoje", num lote só. Apagado com o motivo enquanto a NFS-e
 * estiver em pausa.
 */
export function MaisAcoesDosContratos({ companyId, semPermissao, faturarLigado }: { companyId: string; semPermissao: string | null; faturarLigado: boolean }) {
  const { abrir, janela } = useJanelaComPrevia({
    titulo: "Faturar os contratos do mês no Omie",
    rotuloDoConfirmar: "Faturar no Omie",
    pedirPrevia: () => previaDoFaturamentoDoMes(companyId),
    confirmar: (p) => confirmarFaturamentoDoMes(companyId, p.versao),
  });
  const motivo = semPermissao ?? (faturarLigado ? null : PAUSA_DO_FATURAMENTO);
  return (
    <>
      <MenuDeMaisAcoes size="md" sempreMenu width={300}>
        {({ close }) => (
          <ItemDoMenu
            icone={<ReceiptText size={14} aria-hidden />}
            disabled={!!motivo}
            descricao={motivo ?? "Os contratos que o Omie diz a faturar até hoje, num lote só, com a prévia."}
            onClick={() => {
              close();
              abrir();
            }}
          >
            Faturar o mês
          </ItemDoMenu>
        )}
      </MenuDeMaisAcoes>
      {janela}
    </>
  );
}
