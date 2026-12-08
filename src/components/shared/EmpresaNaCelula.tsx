import Link from "next/link";
import { AvatarImage } from "@/components/shared/AvatarImage";

type Props = {
  nome: string;
  /** A ficha da empresa (`enderecoDe("empresa", …)`). */
  href: string;
  logoUrl?: string | null;
  className?: string;
};

/**
 * A empresa numa célula de outra lista (08/12/2026, Notion 07/12, ponto 7,
 * tema 10A, MEL-1187): o quadradinho do logo (ou as iniciais) e o nome em
 * texto normal, como no cadastro de Empresas. O nome continua link para a
 * ficha, mas só sublinha no passar do mouse — em azul, numa tabela de azul,
 * a lista ficava monocromática. Primeiro uso: Contatos.
 */
export function EmpresaNaCelula({ nome, href, logoUrl = null, className = "" }: Props) {
  return (
    <Link href={href} className={`inline-flex min-w-0 items-center gap-2 text-fg hover:underline ${className}`.trim()}>
      <AvatarImage src={logoUrl} name={nome} size={20} shape="lg" fontSize={9} />
      <span className="truncate" title={nome}>
        {nome}
      </span>
    </Link>
  );
}
