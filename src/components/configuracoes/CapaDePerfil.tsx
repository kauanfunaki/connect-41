import { Card } from "@/components/ui/Card";

type Props = {
  /** A foto (ou a logo), já com o botão de trocar. 120px no desktop. */
  avatar: React.ReactNode;
  /** O nome, com o lápis de editar quando der. */
  titulo: React.ReactNode;
  /** A linha de baixo do nome: o e-mail da pessoa, o CNPJ da empresa. */
  linha?: React.ReactNode;
  /** Chips do papel e dos setores, da situação e do plano. */
  chips?: React.ReactNode;
  /** À direita do nome: o botão de tema, os números do workspace. */
  acoes?: React.ReactNode;
  /**
   * A cor da faixa. Sem ela, a cor de destaque em uso (`--c41-brand`), e aí a
   * faixa já é a prévia da cor escolhida.
   */
  cor?: string;
};

/**
 * A capa de perfil (Ajustes Gerais 6A, escolha P4 · A1 do Kauan, 02/12/2026):
 * faixa na cor de destaque, foto grande sobre a faixa e, ao lado, nome, linha
 * e chips. É a mesma cabeça do Meu perfil, do Tenant e do Workspace — a foto
 * da pessoa ou a logo da empresa no lugar do avatar.
 *
 * No celular a foto sobe para cima do nome, e as ações descem para baixo dele.
 */
export function CapaDePerfil({ avatar, titulo, linha, chips, acoes, cor }: Props) {
  return (
    <Card className="overflow-visible">
      <div
        aria-hidden
        className="h-24 sm:h-32 rounded-t-[inherit] [background:radial-gradient(circle_at_86%_18%,rgb(255_255_255/.22)_0_64px,transparent_65px),radial-gradient(circle_at_70%_130%,rgb(255_255_255/.16)_0_96px,transparent_97px),linear-gradient(115deg,var(--capa),color-mix(in_srgb,var(--capa)_58%,#BFD6FF))] dark:[background:radial-gradient(circle_at_86%_18%,rgb(255_255_255/.1)_0_64px,transparent_65px),linear-gradient(115deg,color-mix(in_srgb,var(--capa)_75%,#000),color-mix(in_srgb,var(--capa)_45%,#1C2230))]"
        style={{ "--capa": cor ?? "var(--c41-brand)" } as React.CSSProperties}
      />
      <div className="relative flex flex-col gap-4 px-5 pb-5 sm:min-h-[104px] sm:flex-row sm:items-start sm:gap-4 sm:px-6 sm:pb-6 sm:pl-[164px] sm:pt-4">
        <div className="-mt-14 sm:absolute sm:left-7 sm:-top-[60px] sm:mt-0">{avatar}</div>
        <div className="min-w-0 flex-1">
          {titulo}
          {linha && <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-body text-fg-secondary [&_svg]:size-4 [&_svg]:flex-shrink-0 [&_svg]:text-fg-muted">{linha}</div>}
          {chips && <div className="mt-3 flex flex-wrap gap-1.5">{chips}</div>}
        </div>
        {acoes && <div className="flex flex-wrap items-start gap-2 sm:ml-auto sm:justify-end">{acoes}</div>}
      </div>
    </Card>
  );
}

/** O chip do papel e do plano: na cor de destaque, com ícone. */
export function ChipDestaque({ icone, children }: { icone?: React.ReactNode; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-brand/25 bg-brand-subtle px-2.5 py-1 text-fs-2 font-medium text-brand [&_svg]:size-3.5">
      {icone}
      {children}
    </span>
  );
}
