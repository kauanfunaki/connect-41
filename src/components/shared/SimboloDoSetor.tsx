import {
  BriefcaseBusiness,
  Calculator,
  ClipboardCheck,
  ClipboardList,
  Columns3,
  FileSignature,
  LayoutGrid,
  Layers,
  Package,
  ReceiptText,
  ShieldCheck,
  UserRoundCog,
  UserSearch,
  WalletCards,
  type LucideIcon,
} from "lucide-react";
import { iconeDoSetor, type IconeDoSetor } from "@/lib/setores/iconeDoSetor";

/** O desenho de cada chave de `ICONES_DO_SETOR`. */
export const DESENHO_DO_ICONE: Readonly<Record<IconeDoSetor, LucideIcon>> = {
  "prancheta-lista": ClipboardList,
  calculadora: Calculator,
  recibo: ReceiptText,
  contrato: FileSignature,
  "pessoa-engrenagem": UserRoundCog,
  "pessoa-busca": UserSearch,
  maleta: BriefcaseBusiness,
  colunas: Columns3,
  "prancheta-check": ClipboardCheck,
  escudo: ShieldCheck,
  carteira: WalletCards,
  grade: LayoutGrid,
  pacote: Package,
  camadas: Layers,
};

/**
 * O tamanho do quadrado: `xs` 22 px (o botão do topo), `sm` 30 px (a lista de
 * setores), `md` 32 px (a janela de troca), `lg` 40 px (o cabeçalho do setor) e
 * `xl` 56 px (a prévia do Editar setor).
 */
export type TamanhoDoSimbolo = "xs" | "sm" | "md" | "lg" | "xl";

const QUADRADO: Record<TamanhoDoSimbolo, string> = {
  xs: "size-5.5 rounded-md",
  sm: "size-7.5 rounded-lg",
  md: "size-8 rounded-lg",
  lg: "size-10 rounded-lg",
  xl: "size-14 rounded-xl",
};

const ICONE: Record<TamanhoDoSimbolo, number> = { xs: 13, sm: 16, md: 17, lg: 21, xl: 29 };

type Props = {
  /** O setor: o ícone escolhido (`icon`) ou, sem ele, o padrão do código. */
  setor?: { code: string; icon?: string | null };
  /** Um ícone direto, no lugar do setor — a prévia do Editar setor. */
  icone?: IconeDoSetor;
  /** A cor do setor. */
  cor: string;
  tamanho?: TamanhoDoSimbolo;
  className?: string;
};

/**
 * O símbolo do setor (04/12/2026, MEL-1061, escolha A do ponto 16): o ícone na
 * cor do setor sobre um quadrado com 15% da cor — o mesmo desenho dos cartões
 * das áreas de Configurações. No tema escuro o traço clareia
 * (`.c41-simbolo-do-setor`, globals.css). Decorativo: o nome do setor vem
 * sempre ao lado.
 */
export function SimboloDoSetor({ setor, icone, cor, tamanho = "md", className = "" }: Props) {
  const chave = icone ?? iconeDoSetor(setor ?? { code: "" });
  const Desenho = DESENHO_DO_ICONE[chave];
  return (
    <span
      aria-hidden
      className={`c41-simbolo-do-setor inline-flex flex-shrink-0 items-center justify-center ${QUADRADO[tamanho]} ${className}`.trim()}
      style={{ "--c41-cor-do-setor": cor } as React.CSSProperties}
    >
      <Desenho size={ICONE[tamanho]} />
    </span>
  );
}

/**
 * Só o desenho do ícone do setor, sem o quadrado nem a cor: o menu lateral e o
 * seletor do Apoio, onde a cor do setor seria ruído (decisão de 28/10/2026 —
 * o menu já tem a cor da área de uso). Era o `SECTOR_ICONS`, fixo no código.
 */
export function IconeDoSetor({ setor, size = 16 }: { setor: { code: string; icon?: string | null }; size?: number }) {
  const Desenho = DESENHO_DO_ICONE[iconeDoSetor(setor)];
  return <Desenho size={size} aria-hidden />;
}
