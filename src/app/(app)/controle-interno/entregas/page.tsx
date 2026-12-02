import { redirect } from "next/navigation";
import { enderecoDasEntregas } from "@/lib/tech-interno/regras";

/**
 * A aba Entregas saiu do Controle interno (02/12/2026, melhoria-956, decisão
 * 11): o período virou o filtro "Concluído em" da lista e o PR, coluna; os
 * números por pessoa foram para o Resumo. O endereço antigo (e o link salvo
 * com `?periodo=`) abre a lista no mesmo recorte: todos os responsáveis, os
 * concluídos no período.
 */
export default async function EntregasDoControlePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  redirect(enderecoDasEntregas((await searchParams).periodo));
}
