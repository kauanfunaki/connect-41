import Link from "next/link";
import { LayoutGrid, Users } from "lucide-react";
import { Selo } from "@/components/ui/Selo";
import { StatusDot } from "@/components/shared/StatusDot";
import { SimboloDoSetor } from "@/components/shared/SimboloDoSetor";

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
// O neutro do Selo com o número no cinza do texto secundário: é um dado, não uma situação encerrada.
const COR_DO_NUMERO = "bg-surface-2 text-fg-secondary border-border";

type Props = {
  href: string;
  nome: string;
  /** O código do setor: dá o ícone padrão quando não há um escolhido. */
  codigo?: string;
  /** O ícone escolhido no Editar setor (04/12/2026, MEL-1061). */
  icone?: string | null;
  /** A cor do setor, a do símbolo. */
  cor: string;
  ativo: boolean;
  /** É o setor aberto à direita. */
  atual: boolean;
  modulosLigados: number;
  pessoas: number;
};

/**
 * Um setor na lista de Configurações › Setores e módulos. Desde 04/12/2026
 * (MEL-1036, alternativa B "Pílulas com ícone"): embaixo do nome, dois selos
 * pequenos com ícone — módulos ligados e pessoas —, a frase inteira na dica e
 * no leitor de tela. Antes era a frase "X módulos ligados · X pessoas" em
 * letra miúda e apagada, que cortava nos nomes longos.
 */
export function LinhaDoSetor({ href, nome, codigo = "", icone, cor, ativo, atual, modulosLigados, pessoas }: Props) {
  const fraseDosModulos = plural(modulosLigados, "módulo ligado", "módulos ligados");
  const fraseDasPessoas = plural(pessoas, "pessoa", "pessoas");
  return (
    <Link
      href={href}
      scroll={false}
      aria-current={atual ? "page" : undefined}
      className={`relative flex items-start gap-2.5 px-4 py-3 transition-colors ${atual ? "bg-brand-subtle" : "hover:bg-surface-hover"}`}
    >
      {atual && <span className="absolute inset-y-2 left-0 w-0.75 rounded-r-full bg-brand" aria-hidden />}
      {/* O símbolo do setor no lugar da bolinha (04/12/2026, MEL-1061). */}
      <SimboloDoSetor setor={{ code: codigo, icon: icone }} cor={cor} tamanho="sm" className="mt-0.5" />
      <span className="min-w-0 flex-1">
        <span className={`block truncate text-fs-3 font-medium ${ativo ? "text-fg" : "text-fg-muted"}`}>{nome}</span>
        <span className="mt-1.5 flex flex-wrap gap-1.5">
          <Selo cor={COR_DO_NUMERO} icone={<LayoutGrid />} dica={fraseDosModulos} className="tabular-nums">
            <span aria-hidden>{modulosLigados}</span>
            <span className="sr-only">{fraseDosModulos}</span>
          </Selo>
          <Selo cor={COR_DO_NUMERO} icone={<Users />} dica={fraseDasPessoas} className="tabular-nums">
            <span aria-hidden>{pessoas}</span>
            <span className="sr-only">{fraseDasPessoas}</span>
          </Selo>
        </span>
      </span>
      {/* Inativo pela bolinha, a do ativo/inativo de cadastro (escolha 2A, 08/10/2026). */}
      {!ativo && <StatusDot color="var(--c41-fg-muted)" label="Inativo" className="mt-0.5 flex-shrink-0" />}
    </Link>
  );
}
