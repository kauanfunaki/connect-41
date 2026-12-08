import Link from "next/link";
import { ChevronRight, MessageCircle } from "lucide-react";
import { Selo, type TomDoSelo } from "@/components/ui/Selo";
import { AvatarImage } from "@/components/shared/AvatarImage";
import { formatInstantDate } from "@/lib/format";
import type { AtendimentoDoCadastro } from "@/lib/atendimento/doCadastro";
import type { Situacao } from "@/lib/atendimento/regras";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";

// Os mesmos tons da caixa do Atendimento.
const TOM_DA_SITUACAO: Record<Situacao, TomDoSelo> = {
  TRIAGEM: "atencao",
  NO_SETOR: "perigo",
  EM_ATENDIMENTO: "marca",
  AGUARDANDO_CLIENTE: "neutro",
  ENCERRADO: "sucesso",
};

/**
 * A aba Conversas da ficha de empresa e de pessoa (02/12/2026, MIG-967): os
 * atendimentos do WhatsApp do escritório, cada linha abre a conversa no
 * Atendimento. Era a lista do Chatwoot, que abria as mensagens ali mesmo.
 *
 * No visual do WhatsApp desde 07/12/2026 (Notion, ponto 28, opção A): era a
 * data, o selo e o setor em cinza; agora o rosto de quem falou, o nome e a
 * situação na primeira linha, e o setor com a prévia da última mensagem na
 * segunda. A marca do setor é a bolinha na cor dele, antes do nome do setor.
 */
export function AtendimentosDoCadastro({ atendimentos }: { atendimentos: AtendimentoDoCadastro[] }) {
  if (atendimentos.length === 0) {
    return <VazioDeSecao icone={<MessageCircle />}>Nenhum atendimento registrado.</VazioDeSecao>;
  }
  return (
    <ul className="divide-y divide-border">
      {atendimentos.map((a) => (
        <li key={a.id}>
          <Link
            href={`/atendimento/${a.id}`}
            className="flex w-full min-w-0 items-center gap-3 rounded-md px-1 py-2.5 text-left transition-colors hover:bg-surface-hover"
          >
            <AvatarImage src={null} name={a.contato} size={36} />
            <span className="min-w-0 flex-1">
              <span className="flex min-w-0 items-center gap-2">
                <span className="min-w-0 truncate text-ui font-semibold text-fg">{a.contato}</span>
                <Selo tom={TOM_DA_SITUACAO[a.situacao]} className="flex-shrink-0">
                  {a.situacaoRotulo}
                </Selo>
              </span>
              <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-helper text-fg-muted">
                {a.setorCor && <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: a.setorCor }} />}
                <span className="shrink-0">{[a.setor ?? "Triagem", a.atendente].filter(Boolean).join(" · ")}</span>
                {(a.previa || a.desfecho) && <span className="min-w-0 truncate">· {a.previa ? `“${a.previa}”` : a.desfecho}</span>}
              </span>
            </span>
            <span className="flex-shrink-0 text-micro text-fg-muted tabular-nums">{formatInstantDate(a.abertoEm)}</span>
            <ChevronRight size={14} className="flex-shrink-0 text-fg-muted" aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  );
}
