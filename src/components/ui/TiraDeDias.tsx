/**
 * A tira dos últimos dias de uma rotina diária (09/12/2026, FUN-1296): um
 * quadradinho por dia, do mais antigo ao de hoje — cheio verde quando deu
 * certo, cheio vermelho quando falhou, contorno tracejado vermelho quando não
 * rodou e contorno cinza no dia que ainda não chegou na hora. Mostra o buraco
 * que a frase do dia esconderia ("ontem falhou, hoje deu certo").
 *
 * Nunca só pela cor: cada dia tem o texto ("28/11: a cópia falhou") na dica e
 * para o leitor de tela, e quem usa põe o resumo ao lado ("28/11 falhou").
 * Regra em docs/DESIGN-SYSTEM-TIRA-DE-DIAS.md.
 */

export type EstadoDoDiaNaTira = "ok" | "falha" | "vazio" | "pendente";

export type DiaNaTira = { chave: string; estado: EstadoDoDiaNaTira; rotulo: string };

const DESENHO: Record<EstadoDoDiaNaTira, string> = {
  ok: "bg-success",
  falha: "bg-danger",
  vazio: "border border-dashed border-danger",
  pendente: "border border-dashed border-border-strong",
};

/**
 * A linha inteira da tira, como a tela mostra (10/12/2026, BUG-1321): o
 * título ("Últimos 14 dias"), a tira e o resumo, **centralizados** na largura
 * da página, entre a faixa de totais e as abas. Encostada à esquerda, a tira
 * parecia um pedaço solto da faixa de cima. No celular, se não couber, o
 * resumo desce para a linha de baixo, ainda no centro.
 */
export function FaixaDaTira({
  titulo,
  resumo,
  dias,
  rotulo,
  className = "",
}: {
  /** "Últimos 14 dias". */
  titulo: React.ReactNode;
  /** O problema por escrito: "14 de 14 certas", "28/11 falhou". */
  resumo: React.ReactNode;
  dias: readonly DiaNaTira[];
  /** O nome da lista para o leitor de tela. */
  rotulo: string;
  className?: string;
}) {
  return (
    <div className={`flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-center text-ui ${className}`.trim()}>
      <span className="text-fg-muted">{titulo}</span>
      <TiraDeDias rotulo={rotulo} dias={dias} className="justify-center" />
      <span className="text-helper text-fg-secondary">{resumo}</span>
    </div>
  );
}

export function TiraDeDias({ dias, rotulo, className = "" }: { dias: readonly DiaNaTira[]; rotulo: string; className?: string }) {
  return (
    <ol aria-label={rotulo} className={`flex flex-wrap items-center gap-1 ${className}`.trim()}>
      {dias.map((d) => (
        <li key={d.chave} title={d.rotulo} className={`size-3.5 shrink-0 rounded-sm ${DESENHO[d.estado]}`}>
          <span className="sr-only">{d.rotulo}</span>
        </li>
      ))}
    </ol>
  );
}
