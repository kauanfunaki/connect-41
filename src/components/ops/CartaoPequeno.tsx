import { UserRound } from "lucide-react";
import { AvatarImage } from "@/components/shared/AvatarImage";
import { Card } from "@/components/ui/Card";

/**
 * A grade dos cartões: um no celular, dois ou três no meio e até quatro na
 * tela larga. Eram seis no `2xl` (uns 200px cada, com a lateral aberta), e o
 * nome do robô saía cortado num cartão aglomerado; antes do MEL-1144 eram três
 * cartões grandes. O meio-termo (Notion 07/12, ponto 14: "fomos de 100 para
 * 10, almejava 35~50"): quatro por linha, com uns 300px cada.
 */
export const GRADE_DE_CARTOES = "grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4";

/**
 * O cartão do Orquestrador (06/12/2026, MEL-1144, alternativa A do tema 12):
 * três linhas, para caber até seis numa linha na tela larga. Linha 1: a marca
 * (a bolinha da situação do robô, ou o ícone do site/app), o nome e o "⋯";
 * linha 2: o responsável; linha 3: os números de hoje (robô) ou o endereço
 * (site/app). O resto (descrição, pastas, último evento, instabilidade) fica
 * no "⋯" e no "Ver detalhes". Robôs, Sites e Apps usam o mesmo cartão.
 *
 * Desde 07/12/2026 (Notion 07/12, ponto 14) o cartão é o de tamanho médio:
 * respiro de cartão (`p-4`), o nome em até duas linhas antes de cortar e as
 * linhas mais afastadas.
 */
export function CartaoPequeno({
  marca,
  rotuloDaMarca,
  titulo,
  menu,
  responsavel,
  linha3,
  className = "",
}: {
  /** A bolinha ou o ícone, só visual (`aria-hidden`). */
  marca: React.ReactNode;
  /** O que a marca diz, para o leitor de tela ("Online", "Desativado"): a situação nunca é só cor. */
  rotuloDaMarca?: string;
  titulo: string;
  menu: React.ReactNode;
  responsavel: string | null;
  linha3: React.ReactNode;
  className?: string;
}) {
  return (
    <Card role="article" className={`flex min-w-0 flex-col gap-2.5 p-4 transition-[border-color,box-shadow] hover:border-brand/30 hover:shadow-md ${className}`.trim()}>
      <div className="flex min-w-0 items-start gap-2">
        <span aria-hidden className="flex h-6 shrink-0 items-center" data-dica={rotuloDaMarca}>{marca}</span>
        <h3 className="min-w-0 flex-1 line-clamp-2 break-words py-0.5 text-label font-semibold leading-snug text-fg" title={titulo}>
          {rotuloDaMarca && <span className="sr-only">{rotuloDaMarca}: </span>}
          {titulo}
        </h3>
        {menu}
      </div>
      <div className="flex min-w-0 items-center gap-2">
        {responsavel ? (
          <AvatarImage src={null} name={responsavel} size={20} bordered={false} />
        ) : (
          <span aria-hidden className="flex size-5 shrink-0 items-center justify-center rounded-full bg-surface-2 text-fg-muted"><UserRound size={12} /></span>
        )}
        <span className="min-w-0 truncate text-helper text-fg-secondary">
          <span className="sr-only">Responsável: </span>
          {responsavel || "Sem responsável"}
        </span>
      </div>
      <div className="min-w-0 text-helper text-fg-muted tabular-nums">{linha3}</div>
    </Card>
  );
}
