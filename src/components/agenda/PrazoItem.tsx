"use client";

import Link from "next/link";
import { BadgeCheck, Briefcase, CalendarDays, CreditCard, FileSignature, FileWarning, HandCoins, KeyRound, Landmark, ListTodo, MessageSquareWarning, Palmtree, Receipt, Scale, Stethoscope, Wrench } from "lucide-react";
import type { PrazoDaAgenda, TipoDePrazo } from "@/lib/prazosDaAgendaRegras";
import { horaDoInstante, quemDoRegistro, type RegistroDaAgenda } from "@/lib/agendaRegistros";
import { IconeDoRegistro, estiloDoRegistro, useAbrirRegistro } from "./RegistroDaAgenda";
import { Button } from "@/components/ui/Button";

/** O chip da faixa de dia inteiro: o mesmo para o prazo e para o registro da Agenda. */
const CHIP =
  "flex w-full min-w-0 items-center gap-1 h-5 pl-1 pr-1.5 rounded-[4px] border-l-2 text-micro leading-none text-fg hover:brightness-95 dark:hover:brightness-125 transition-[filter]";

/** Nome e cor de cada setor, do cadastro do tenant. */
export type SetoresDaAgenda = Record<string, { rotulo: string; cor: string }>;

const ICONE: Record<TipoDePrazo, React.ReactNode> = {
  // O controle interno do Tech (lote C de 03/11/2026).
  tech: <Wrench />,
  tarefa: <ListTodo />,
  "conta-pagar": <Receipt />,
  "conta-receber": <HandCoins />,
  pendencia: <MessageSquareWarning />,
  processo: <FileSignature />,
  ferias: <Palmtree />,
  exame: <Stethoscope />,
  vaga: <Briefcase />,
  certificado: <KeyRound />,
  // Os prazos do Societário que vieram da Minha área (fila única, 28/10/2026).
  exigencia: <FileWarning />,
  taxa: <Landmark />,
  licenca: <BadgeCheck />,
  // As fontes novas de 10/11/2026: a data legal da obrigação e a guia a pagar.
  obrigacao: <Scale />,
  guia: <CreditCard />,
  // O registro da própria Agenda (04/12/2026, FUN-1039).
  registro: <CalendarDays />,
};

/**
 * Um prazo no calendário: etiqueta de dia inteiro, na cor do setor que
 * responde por ele, com o ícone do tipo. Clicar leva à tela do prazo (ou à
 * lista, quando a etiqueta junta vários).
 */
export function PrazoItem({ prazo, setores }: { prazo: PrazoDaAgenda; setores: SetoresDaAgenda }) {
  if (prazo.registro) return <RegistroItem prazo={prazo} registro={prazo.registro} setores={setores} />;
  const setor = setores[prazo.setor];
  // Sem setor, a cor de Gestão pelo token (era o hex cru, repetido em 15 lugares).
  const cor = setor?.cor ?? "var(--c41-sector-gestao)";
  const dica = [prazo.titulo, [prazo.detalhe, setor?.rotulo].filter(Boolean).join(" · ")].filter(Boolean).join("\n");
  return (
    <Link
      href={prazo.href}
      data-dica={dica}
      className={CHIP}
      style={{ borderLeftColor: cor, background: `color-mix(in srgb, ${cor} 14%, transparent)` }}
    >
      <span className="flex-shrink-0 [&>svg]:size-[11px]" style={{ color: cor }} aria-hidden>
        {ICONE[prazo.tipo]}
      </span>
      <span className="truncate font-medium">{prazo.titulo}</span>
      {prazo.quantos > 1 && prazo.detalhe && <span className="flex-shrink-0 text-fg-muted">· {prazo.detalhe}</span>}
    </Link>
  );
}

/**
 * O registro da Agenda (04/12/2026, FUN-1039) na faixa de dia inteiro e no Meu
 * dia: o público na cor do setor, o privado listrado e com cadeado. Na Agenda
 * abre a janela do registro; fora dela (o Meu dia) leva ao dia na Agenda e diz
 * "Agenda" na frente, porque ali ele divide a lista com os prazos.
 */
function RegistroItem({ prazo, registro, setores }: { prazo: PrazoDaAgenda; registro: RegistroDaAgenda; setores: SetoresDaAgenda }) {
  const abrir = useAbrirRegistro();
  const setor = registro.sectorCode ? setores[registro.sectorCode] : undefined;
  const hora = registro.diaInteiro ? null : horaDoInstante(registro.inicio);
  const quem = quemDoRegistro(registro, setor?.rotulo);
  const dica = [`Agenda · ${registro.titulo}`, [hora, registro.empresa?.nome, quem].filter(Boolean).join(" · ")].join("\n");
  const conteudo = (
    <>
      <span className="flex-shrink-0 text-fg-secondary" aria-hidden>
        <IconeDoRegistro registro={registro} />
      </span>
      {!abrir && <span className="flex-shrink-0 font-semibold text-fg-secondary">Agenda ·</span>}
      {hora && <span className="flex-shrink-0 tnum text-fg-muted">{hora}</span>}
      <span className="truncate font-medium text-fg">{registro.titulo}</span>
      {registro.visibilidade === "privado" && <span className="sr-only"> (privado, só você vê)</span>}
    </>
  );
  if (abrir) {
    // O `Button` sem caixa: o chip desenha a forma; a cor do título vai no span.
    return (
      <Button variant="linkMuted" data-dica={dica} onClick={() => abrir(registro)} className={`${CHIP} text-left`} style={estiloDoRegistro(registro, setor?.cor)}>
        {conteudo}
      </Button>
    );
  }
  return (
    <Link href={prazo.href} data-dica={dica} className={`${CHIP} text-left`} style={estiloDoRegistro(registro, setor?.cor)}>
      {conteudo}
    </Link>
  );
}
