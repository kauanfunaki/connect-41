type Props = {
  /** Normalmente string. Aceita ReactNode porque em algumas telas o título é
   *  o próprio nome da pessoa/candidato envolvido em <Link>. */
  title: React.ReactNode;
  /** ReactNode, não string: a maioria dos subtítulos do app interpola
   *  contagem e pluralização ("{n} ações registradas neste workspace"). */
  subtitle?: React.ReactNode;
  action?: React.ReactNode;
  /** Linha de selos e datas embaixo do título (situação, prazo, "aberto em")
   *  — as telas de detalhe montavam isso à mão depois do cabeçalho, a 40px do
   *  título (02/10/2026). */
  meta?: React.ReactNode;
  /** Linha em caixa alta acima do título, ao lado do traço (a data do Início, 02/12/2026). */
  sobretitulo?: React.ReactNode;
};

export function PageHeader({ title, subtitle, action, meta, sobretitulo }: Props) {
  // Quando título e ações não cabem lado a lado, as ações descem para a linha
  // de baixo. Sem o `flex-wrap`, ações largas espremiam o título numa coluna
  // estreita e a página ganhava rolagem lateral (visto em /processos, 30/09).
  return (
    <div className="flex flex-wrap items-end justify-between mb-7 gap-x-4 gap-y-3">
      <div className="min-w-0 flex-1 basis-[18rem]">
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
            dele o problema é o mesmo; do `sm` para cima nada muda. */}
        <h1 className="text-title sm:text-display font-bold text-[var(--c41-titulo,var(--c41-fg))] tracking-[-0.02em] leading-tight">{title}</h1>
        {/* Subtítulo em 14px e no cinza do texto de apoio, não no "mudo" (revisão
            de 05/10: o Kauan achava títulos e descrições apagados demais). */}
        {subtitle && <p className="text-label text-fg-secondary mt-2 max-w-[78ch] leading-relaxed">{subtitle}</p>}
        {meta && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 mt-3 text-helper text-fg-secondary">{meta}</div>
        )}
      </div>
      {action && <div className="flex-shrink-0">{action}</div>}
    </div>
  );
}
