import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Selo, type TomDoSelo } from "@/components/ui/Selo";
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
 */
export function AtendimentosDoCadastro({ atendimentos }: { atendimentos: AtendimentoDoCadastro[] }) {
  if (atendimentos.length === 0) {
    return <VazioDeSecao>Nenhum atendimento registrado.</VazioDeSecao>;
  }
  return (
    <div className="divide-y divide-border">
      {atendimentos.map((a) => (
        <Link
          key={a.id}
          href={`/atendimento/${a.id}`}
          className="w-full flex items-center gap-2.5 px-1 py-2.5 text-left hover:bg-surface-hover rounded-md transition-colors"
        >
          <span className="text-fs-2 font-medium text-fg flex-shrink-0 tabular-nums">{formatInstantDate(a.abertoEm)}</span>
          <Selo tom={TOM_DA_SITUACAO[a.situacao]} className="flex-shrink-0">
            {a.situacaoRotulo}
          </Selo>
          <span className="text-fs-2 text-fg-muted truncate min-w-0">
            {[a.setor ?? "Triagem", a.atendente, a.desfecho].filter(Boolean).join(" · ")}
          </span>
          <ChevronRight size={14} className="ml-auto flex-shrink-0 text-fg-muted" aria-hidden />
        </Link>
      ))}
    </div>
  );
}
