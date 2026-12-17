import type { CampoDeFiltro } from "@/components/shared/FiltrosDaTela";
import { mesLongo, ultimosMeses } from "@/lib/controladoria/datas";

const maiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** O filtro de mês das telas da Controladoria: os últimos 12, do mais novo para o mais antigo. */
export function campoDeMes(mesDeHoje: string, padrao = mesDeHoje): CampoDeFiltro {
  return {
    chave: "mes",
    rotulo: "Mês",
    padrao,
    sempreVisivel: true,
    opcoes: ultimosMeses(mesDeHoje, 12).reverse().map((m) => ({ value: m, label: maiuscula(mesLongo(m)) })),
  };
}
