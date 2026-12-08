import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/Button";

/**
 * O caminho de volta acima do título (04/12/2026, MEL-1068): `href` para a
 * lista de onde a tela veio; `onClick` quando sair pede confirmação (a
 * avaliação com alteração não salva). Onde a hierarquia é fixa, a trilha
 * (`Breadcrumb`) já é o caminho de volta — não use os dois.
 */
export type VoltarDoCabecalho = { rotulo: string; href: string } | { rotulo: string; onClick: () => void };

type Props = {
  /** Normalmente string. Aceita ReactNode porque em algumas telas o título é
   *  o próprio nome da pessoa/candidato envolvido em <Link>. */
  title: React.ReactNode;
  /** ReactNode, não string: a maioria dos subtítulos do app interpola
   *  contagem e pluralização ("{n} ações registradas neste workspace"). */
  subtitle?: React.ReactNode;
  /** As ações da tela. Quando não cabem ao lado do título, descem; e, se o
   *  grupo for `flex-wrap`, quebram dentro da largura da tela (04/12/2026: o
   *  "Excluir" da ficha da empresa saía do cartão em 375 px). */
  action?: React.ReactNode;
  /** Linha de selos e datas embaixo do título (situação, prazo, setor, id
   *  curto, "aberto em") — as telas de detalhe montavam isso à mão depois do
   *  cabeçalho, a 40px do título (02/10/2026). Desde 04/12/2026 (MEL-1068)
   *  também a das fichas de empresa e de pessoa. */
  meta?: React.ReactNode;
  /** Linha em caixa alta acima do título, ao lado do traço (a data do Início, 02/12/2026). */
  sobretitulo?: React.ReactNode;
  /** Ver `VoltarDoCabecalho`. */
  voltar?: VoltarDoCabecalho;
  /** A foto ou o logo da ficha, à esquerda do título (04/12/2026, MEL-1068:
   *  empresa e pessoa, que montavam o cabeçalho à mão por causa dele). */
  imagem?: React.ReactNode;
  /**
   * O conteúdo começa 16px abaixo do cabeçalho, e não 28px (07/12/2026, Notion
   * 07/12, ponto 2): o detalhe da tarefa, em que a primeira seção (Campos) é
   * continuação do título. Ver docs/DESIGN-SYSTEM-CABECALHO.md.
   */
  colado?: boolean;
};

export function PageHeader({ title, subtitle, action, meta, sobretitulo, voltar, imagem, colado = false }: Props) {
  const textos = (
    <>
      {/* O traço na cor do setor é a assinatura da tela (polimento de 30/09):
          diz de quem ela é sem ocupar uma linha de texto. Fora de setor, e no
          portal, é o azul da marca. */}
      {sobretitulo ? (
        <p className="mb-2.5 flex items-center gap-2 text-fs-2 font-bold uppercase tracking-[0.06em] text-brand">
          <span aria-hidden className="block h-[3px] w-7 flex-shrink-0 rounded-full bg-[var(--c41-setor)]" />
          {sobretitulo}
        </p>
      ) : (
        <span aria-hidden className="block h-[3px] w-7 rounded-full bg-[var(--c41-setor)] mb-3" />
      )}
      {/* O título na letra da área de uso, no Connect da equipe (28/10/2026, `--c41-titulo`).
          No celular um degrau abaixo (11/11/2026, polimento do portal): os
          30px do `display` quebravam o título em três linhas e empurravam a
          tela para baixo. Vale para o Connect da equipe também — no celular
          dele o problema é o mesmo; do `sm` para cima nada muda. O
          `break-words` segura o nome comprido sem espaço (razão social, nome
          de avaliação) dentro da tela. */}
      <h1 className="text-title sm:text-display font-bold text-[var(--c41-titulo,var(--c41-fg))] tracking-[-0.02em] leading-tight break-words">{title}</h1>
      {/* Subtítulo em 14px e no cinza do texto de apoio, não no "mudo" (revisão
          de 05/10: o Kauan achava títulos e descrições apagados demais). */}
      {subtitle && <p className="text-label text-fg-secondary mt-2 max-w-[78ch] leading-relaxed">{subtitle}</p>}
      {meta && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 mt-3 text-helper text-fg-secondary">{meta}</div>
      )}
    </>
  );

  // Quando título e ações não cabem lado a lado, as ações descem para a linha
  // de baixo. Sem o `flex-wrap`, ações largas espremiam o título numa coluna
  // estreita e a página ganhava rolagem lateral (visto em /processos, 30/09).
  return (
    <div className={`flex flex-wrap items-end justify-between ${colado ? "mb-4" : "mb-7"} gap-x-4 gap-y-3`}>
      <div className="min-w-0 flex-1 basis-72">
        {voltar && (
          <div className="mb-3">
            {"href" in voltar ? (
              <Button href={voltar.href} variant="linkMuted" size="sm">
                <ArrowLeft size={16} aria-hidden /> {voltar.rotulo}
              </Button>
            ) : (
              <Button variant="linkMuted" size="sm" onClick={voltar.onClick}>
                <ArrowLeft size={16} aria-hidden /> {voltar.rotulo}
              </Button>
            )}
          </div>
        )}
        {imagem ? (
          <div className="flex items-start gap-4">
            <div className="flex-shrink-0">{imagem}</div>
            <div className="min-w-0 flex-1">{textos}</div>
          </div>
        ) : (
          textos
        )}
      </div>
      {/* `[&>div]:flex-wrap` (04/12/2026, BUG-1075): o grupo de botões que a
          tela passa quebra linha mesmo que ela esqueça o `flex-wrap` — com 3+
          botões em 375 px, a ação principal saía da tela (Processos, Licenças,
          Valora). */}
      {action && <div className="flex-shrink-0 max-w-full [&>div]:flex-wrap">{action}</div>}
    </div>
  );
}
