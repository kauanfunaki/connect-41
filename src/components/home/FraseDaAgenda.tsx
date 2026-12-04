import { Fragment } from "react";
import type { AuthContext } from "@/lib/auth/context";
import { scopedSectors } from "@/lib/auth/context";
import { agendaDeHoje } from "@/lib/home/entradaDoDiaServidor";

// A primeira linha do cartão do dia (04/12/2026, FUN-1066): o que a Agenda
// junta hoje para os setores da pessoa, e quantos dias úteis faltam para
// fechar o mês. Vem de dado do Connect: nada para manter. Em Suspense na
// página — o cartão aparece com a folhinha e a curiosidade sem esperar a
// agenda.

function deQuem(ctx: AuthContext): string {
  const n = (scopedSectors(ctx) ?? ctx.sectors).length;
  return n === 0 ? "do escritório" : n === 1 ? "do seu setor" : "dos seus setores";
}

/** Enquanto a agenda é lida: a mesma linha, sem os números. */
export function FraseDaAgendaCarregando({ ctx, fechamento }: { ctx: AuthContext; fechamento: string }) {
  return (
    <p>
      <span className="text-fg-muted">Olhando a agenda {deQuem(ctx)}…</span> {fechamento}
    </p>
  );
}

export async function FraseDaAgenda({ ctx, hoje, fechamento }: { ctx: AuthContext; hoje: string; fechamento: string }) {
  const agenda = await agendaDeHoje(ctx, hoje).catch((err: unknown) => {
    console.error("[cartão do dia] agenda de hoje", err);
    return null;
  });
  if (!agenda) return <p>{fechamento}</p>;
  const { partes, outros } = agenda;
  if (partes.length === 0) {
    return (
      <p>
        Nada marcado para hoje na agenda {deQuem(ctx)}. {fechamento}
      </p>
    );
  }
  // "a, b e c" — os números em negrito, o resto ("mais 3 prazos") sem.
  const itens: React.ReactNode[] = partes.map((p) => <strong key={p.texto} className="font-semibold">{p.texto}</strong>);
  if (outros > 0) itens.push(`mais ${outros} ${outros === 1 ? "prazo" : "prazos"}`);
  return (
    <p>
      Na agenda {deQuem(ctx)}:{" "}
      {itens.map((item, i) => (
        <Fragment key={i}>
          {i > 0 && (i === itens.length - 1 ? " e " : ", ")}
          {item}
        </Fragment>
      ))}
      . {fechamento}
    </p>
  );
}
