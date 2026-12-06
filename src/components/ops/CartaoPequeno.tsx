import { UserRound } from "lucide-react";
import { AvatarImage } from "@/components/shared/AvatarImage";
import { Card } from "@/components/ui/Card";

/**
 * A grade dos cartões: um no celular, dois ou três no meio e até seis na tela
 * larga (com a lateral aberta, cada um fica com uns 200px no `2xl`).
 */
export const GRADE_DE_CARTOES = "grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-6";

/**
 * O cartão do Orquestrador (06/12/2026, MEL-1144, alternativa A do tema 12):
 * três linhas, para caber até seis numa linha na tela larga. Linha 1: a marca
 * (a bolinha da situação do robô, ou o ícone do site/app), o nome e o "⋯";
 * linha 2: o responsável; linha 3: os números de hoje (robô) ou o endereço
 * (site/app). O resto (descrição, pastas, último evento, instabilidade) fica
 * no "⋯" e no "Ver detalhes". Robôs, Sites e Apps usam o mesmo cartão.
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
    <Card role="article" className={`flex min-w-0 flex-col gap-1.5 p-3 transition-[border-color,box-shadow] hover:border-brand/30 hover:shadow-md ${className}`.trim()}>
      <div className="flex min-w-0 items-center gap-2">
        <span aria-hidden className="flex shrink-0 items-center" data-dica={rotuloDaMarca}>{marca}</span>
        <h3 className="min-w-0 flex-1 truncate text-ui font-semibold text-fg" title={titulo}>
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
