import { Card } from "@/components/ui/Card";
import { AjudaDoCampo } from "@/components/ui/CampoForm";

/**
 * Um bloco das telas de configuração, no padrão comum (02/12/2026,
 * melhoria-974, decisão 55 do Kauan): um cartão por bloco, o título dentro do
 * cartão com a explicação no "?" (a dica do app, `AjudaDoCampo`), os campos
 * embaixo e o rodapé do formulário no fim. É o desenho de Chamados ›
 * Configurações, de Setores e do Cálculo de rescisão.
 *
 * Antes (escolha 1B de 15/10/2026) eram duas colunas: à esquerda ícone de
 * 40px, título e um parágrafo do que a seção faz; à direita os campos, muitas
 * vezes num segundo cartão. Só Sua conta, Empresa (tenant) e Workspace usavam;
 * o resto das configurações já era o cartão — duas telas de configuração com
 * desenhos diferentes. O parágrafo virou o "?" (a regra do "Menos texto").
 *
 * `id` é o destino de um link para o meio da tela (`#aparencia-do-portal`).
 * `acao` fica à direita do título (um "Restaurar padrão", um contador).
 */
export function SecaoDeConfiguracao({
  titulo,
  descricao,
  acao,
  id,
  className = "",
  children,
}: {
  titulo: string;
  /** O que o bloco faz — vai para o "?" ao lado do título, não para um parágrafo. */
  descricao?: string;
  acao?: React.ReactNode;
  id?: string;
  className?: string;
  children: React.ReactNode;
}) {
  const idDoTitulo = `${id ?? `secao-${paraId(titulo)}`}-titulo`;
  return (
    <Card as="section" id={id} aria-labelledby={idDoTitulo} className={`scroll-mt-6 flex flex-col gap-4 p-5 ${className}`.trim()}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <h2 id={idDoTitulo} className="text-card-title font-semibold text-fg">
            {titulo}
          </h2>
          {descricao && <AjudaDoCampo texto={descricao} rotulo={titulo} />}
        </div>
        {acao}
      </div>
      {/* `flex-1`: com dois cartões lado a lado na mesma altura (`h-full`), o
          miolo ocupa o resto e o rodapé pode descer para o pé (04/12/2026). */}
      <div className="flex min-w-0 flex-1 flex-col gap-3">{children}</div>
    </Card>
  );
}

/** "Contabilista responsável" → "contabilista-responsavel": um id estável do título. */
export function paraId(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** A pilha dos blocos de uma tela de configuração: um embaixo do outro, com o mesmo respiro. */
export function BlocosDeConfiguracao({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`flex flex-col gap-4 ${className}`.trim()}>{children}</div>;
}
