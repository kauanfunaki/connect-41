import Link from "next/link";
import {
  AlarmClock,
  ArrowRightLeft,
  BadgeCheck,
  BriefcaseBusiness,
  Cake,
  Calculator,
  CalendarCheck,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  FileBadge,
  FileSignature,
  Gauge,
  HandCoins,
  Landmark,
  Loader,
  MessageSquareWarning,
  Palmtree,
  PlayCircle,
  Receipt,
  ShieldCheck,
  Stethoscope,
  Ticket,
  UserMinus,
  UserPlus,
  UserSearch,
  Users,
  Video,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Contador } from "@/components/ui/Contador";
import { Selo } from "@/components/ui/Selo";
import { SecaoDoDia } from "@/components/tarefas/SecaoDoDia";
import type { DadosDoBlocoDeAcao } from "@/lib/meuDia/blocosServidor";
import type { IconeDoBloco } from "@/lib/taskWidgets";

/** O ícone de cada bloco do catálogo do Meu dia, pelo nome (02/12/2026). */
export const ICONE_DO_BLOCO: Record<IconeDoBloco, React.ReactNode> = {
  alarme: <AlarmClock />,
  andando: <Loader />,
  comecar: <PlayCircle />,
  video: <Video />,
  calendario: <CalendarDays />,
  processo: <FileSignature />,
  dinheiro: <HandCoins />,
  banco: <Landmark />,
  aprovacao: <BadgeCheck />,
  obrigacao: <CalendarCheck />,
  guia: <Receipt />,
  // 2C-2 (02/12/2026): os ícones dos módulos de onde os blocos vêm, quando há.
  admissao: <UserPlus />,
  ferias: <Palmtree />,
  exame: <Stethoscope />,
  desligamento: <UserMinus />,
  folha: <Calculator />,
  revisao: <ClipboardCheck />,
  transferencia: <ArrowRightLeft />,
  licenca: <FileBadge />,
  certidao: <ShieldCheck />,
  candidatura: <UserSearch />,
  vaga: <BriefcaseBusiness />,
  // A galeria do Meu dia (07/12/2026, MEL-1185): os do Início para o mesmo assunto.
  feito: <CheckCircle2 />,
  solicitacao: <MessageSquareWarning />,
  carga: <Gauge />,
  equipe: <Users />,
  chamado: <Ticket />,
  aniversario: <Cake />,
};

/**
 * Um bloco de ação do Meu dia (02/12/2026, FUN-948): a lista do que fazer, com
 * o botão da ação em cada linha — o número fica no Início. Recolhe como os
 * outros: começa fechado, com a contagem na linha. `dados` nulo é a consulta
 * que falhou.
 */
export function BlocoDeAcao({
  chave,
  titulo,
  icone,
  dados,
}: {
  chave: string;
  titulo: string;
  icone: React.ReactNode;
  dados: DadosDoBlocoDeAcao | null;
}) {
  const total = dados?.total ?? 0;
  const resto = dados ? total - dados.linhas.length : 0;
  return (
    <SecaoDoDia
      chave={chave}
      titulo={titulo}
      icone={icone}
      resumo={dados ? <Contador valor={total} teto={Number.MAX_SAFE_INTEGER} /> : undefined}
      recolhivel={total > 0}
    >
      {!dados ? (
        <p className="px-4 py-5 text-body text-fg-muted">Não deu para carregar este bloco agora.</p>
      ) : total === 0 ? (
        <p className="px-4 py-5 text-body text-fg-muted">{dados.vazio}</p>
      ) : (
        <ul className="divide-y divide-border">
          {dados.linhas.map((l) => (
            <li key={l.id} className="flex items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                {l.href ? (
                  <Link href={l.href} className="block truncate text-ui font-medium leading-snug text-fg hover:text-brand transition-colors">
                    {l.titulo}
                  </Link>
                ) : (
                  <p className="truncate text-ui font-medium leading-snug text-fg">{l.titulo}</p>
                )}
                <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-fs-2 text-fg-muted">
                  <span className="min-w-0 truncate">{l.detalhe}</span>
                  {l.selo && <Selo tom={l.selo.tom}>{l.selo.texto}</Selo>}
                </div>
              </div>
              {l.valor && <span className="shrink-0 text-fs-3 text-fg tnum">{l.valor}</span>}
              {l.href && l.acao && (
                <Button href={l.href} variant="secondary" size="xs" className="shrink-0">
                  {l.acao}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {dados && total > 0 && (
        <div className="flex flex-wrap items-center gap-2 px-4 py-2.5 border-t border-border">
          {resto > 0 && (
            <p className="mr-auto text-fs-2 text-fg-muted">
              + {resto} {resto === 1 ? "outro" : "outros"}
            </p>
          )}
          <Button href={dados.verTodas.href} variant="secondary" size="xs" className="ml-auto">
            {dados.verTodas.rotulo}
          </Button>
        </div>
      )}
    </SecaoDoDia>
  );
}
