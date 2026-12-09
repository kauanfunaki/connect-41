"use client";

import { AvatarImage } from "@/components/shared/AvatarImage";
import { CartaoDaPessoa } from "@/components/shared/CartaoDaPessoa";
import { nomesAVista } from "@/lib/empresas/responsaveisDoServico";

export type PessoaEmpilhada = {
  /** O id do usuário, para o cartão de perfil; `null` deixa só o nome. */
  id: string | null;
  nome: string;
  foto?: string | null;
};

/** Quantos avatares aparecem antes do "+N". */
const AVATARES_A_VISTA = 3;

/**
 * Mais de uma pessoa numa linha só (09/12/2026, MEL-1283, escolha 1.1 A): os
 * avatares empilhados mostram que são várias, e ao lado os nomes escritos —
 * "Bruno Lima e Carla Melo", "Bruno Lima, Carla Melo e mais 3". O nome não
 * depende de dica (que não existe no toque), e o cartão fica sempre com uma
 * linha, alinhado ao vizinho.
 *
 * Cada foto e cada nome escrito abrem o cartão de perfil
 * (DESIGN-SYSTEM-CARTAO-DE-PERFIL.md): a foto com `repete`, fora do Tab. Quem
 * fica no "e mais N" vai por extenso para o leitor de tela.
 */
export function PessoasEmpilhadas({
  pessoas,
  vazio = "Sem responsável",
  className = "",
}: {
  pessoas: readonly PessoaEmpilhada[];
  /** O texto sem ninguém. */
  vazio?: string;
  className?: string;
}) {
  if (pessoas.length === 0) return <p className={`text-ui text-fg-muted ${className}`.trim()}>{vazio}</p>;

  const avatares = pessoas.slice(0, AVATARES_A_VISTA);
  const sobraDeAvatares = pessoas.length - avatares.length;
  const { aVista, resto } = nomesAVista(pessoas.map((p) => p.nome));
  const escritas = pessoas.slice(0, aVista.length);
  const restantes = pessoas.slice(aVista.length);

  return (
    <div className={`flex min-w-0 items-center gap-2 ${className}`.trim()}>
      <span className="flex shrink-0 -space-x-1.5">
        {avatares.map((p) => (
          <CartaoDaPessoa key={p.id ?? p.nome} usuarioId={p.id} nome={p.nome} repete className="rounded-full">
            <AvatarImage src={p.foto ?? null} name={p.nome} size={22} className="ring-2 ring-surface" />
          </CartaoDaPessoa>
        ))}
        {sobraDeAvatares > 0 && (
          <span
            aria-hidden
            className="flex size-5.5 shrink-0 items-center justify-center rounded-full bg-surface-hover text-micro font-semibold text-fg-secondary ring-2 ring-surface tabular-nums"
          >
            +{sobraDeAvatares}
          </span>
        )}
      </span>
      <p className="min-w-0 truncate text-ui text-fg-secondary">
        {escritas.map((p, i) => (
          <span key={p.id ?? p.nome}>
            {i > 0 && (resto > 0 ? ", " : " e ")}
            <CartaoDaPessoa usuarioId={p.id} nome={p.nome}>
              {p.nome}
            </CartaoDaPessoa>
          </span>
        ))}
        {resto > 0 && (
          <>
            {` e mais ${resto}`}
            <span className="sr-only">: {restantes.map((p) => p.nome).join(", ")}</span>
          </>
        )}
      </p>
    </div>
  );
}
