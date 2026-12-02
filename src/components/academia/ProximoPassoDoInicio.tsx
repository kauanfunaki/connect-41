import { CalendarCheck, Dumbbell, Zap } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ROTULO_DO_NIVEL, ROTULO_DO_TESTE, nomeDoMes } from "@/lib/academia/regras";
import type { ProximoPasso } from "@/lib/academia/inicio";
import { IconeDoTeste } from "./IconeDoTeste";

/** O título, a linha de apoio e o botão de cada sugestão. */
function textos(p: ProximoPasso, mes: string): { titulo: string; apoio: string; botao: string } {
  switch (p.tipo) {
    case "desafio":
      return { titulo: "Desafio do dia", apoio: "1 minuto de digitação · conta a sequência", botao: "Fazer o desafio" };
    case "meta":
      return { titulo: `${ROTULO_DO_TESTE[p.teste]} · ${ROTULO_DO_NIVEL[p.nivel]}`, apoio: "Rumo à sua meta", botao: "Começar" };
    case "estreia":
      return { titulo: `${ROTULO_DO_TESTE[p.teste]} · ${ROTULO_DO_NIVEL[p.nivel]}`, apoio: `Sem resultado valendo em ${nomeDoMes(mes)}`, botao: "Começar" };
    case "subir":
      return {
        titulo: `${ROTULO_DO_TESTE[p.teste]} · ${ROTULO_DO_NIVEL[p.nivel]}`,
        apoio: p.posicao ? `Você está em ${p.posicao}º de ${p.participantes}` : "Tentativa valendo livre hoje",
        botao: "Começar",
      };
    case "treino":
      return { titulo: `Treino livre · ${ROTULO_DO_TESTE[p.teste]}`, apoio: "As tentativas valendo de hoje acabaram", botao: "Treinar" };
  }
}

/**
 * O próximo passo sugerido no Início (Ajustes Gerais 7B, MEL-971): uma ação
 * só, pela regra de `proximoPasso` (src/lib/academia/inicio.ts), e o caminho
 * para o catálogo. Na cor da área (o grupo da Academia no menu).
 */
export function ProximoPassoDoInicio({ passo, mes, className = "" }: { passo: ProximoPasso | null; mes: string; className?: string }) {
  if (!passo) return null;
  const t = textos(passo, mes);
  const icone =
    passo.tipo === "desafio" ? <CalendarCheck size={18} /> : passo.tipo === "treino" ? <Dumbbell size={18} /> : <IconeDoTeste teste={passo.teste} size={18} />;
  return (
    <Card as="section" aria-labelledby="proximo-passo-titulo" className={`flex flex-col gap-3 border-grupo/40 p-4 sm:p-5 ${className}`.trim()}>
      <span className="inline-flex items-center gap-1.5 text-helper font-semibold uppercase tracking-wide text-grupo-fg">
        <Zap size={13} aria-hidden /> Próximo passo
      </span>
      <div className="flex items-center gap-3">
        <span aria-hidden className="flex size-10 flex-shrink-0 items-center justify-center rounded-md bg-grupo/10 text-grupo">
          {icone}
        </span>
        <div className="min-w-0">
          <h2 id="proximo-passo-titulo" className="text-card-title font-semibold text-fg">{t.titulo}</h2>
          <p className="text-ui text-fg-muted tabular-nums">{t.apoio}</p>
        </div>
      </div>
      <div className="mt-auto flex flex-wrap gap-2 pt-1">
        <Button href={passo.href} className="min-h-11 sm:min-h-0">{t.botao}</Button>
        <Button href="/academia/testes" variant="ghost" className="min-h-11 sm:min-h-0">Outro teste</Button>
      </div>
    </Card>
  );
}
