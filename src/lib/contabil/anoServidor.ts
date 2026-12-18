// "O ano" (passo 7, 18/12/2026, MIG-1085, desenho B): os doze meses da empresa
// numa tabela, antes de baixar — o que entrou, o que a Domínio já tem, o que
// sobe, os pagamentos sem nota e as saídas, e se o mês pode duplicar.

import "server-only";
import { painelDasSaidas, painelDoContabil, type EmpresaDoContabil } from "./servidor";
import { relatorioDosPagamentos } from "./pagamentosServidor";
import { competenciasDoAno, estadoDaCompetencia, type MesDoAno } from "./lote";

/** Um mês por vez: doze painéis juntos seriam doze leituras do acervo de uma vez. Os meses por vir não são lidos. */
export async function oAno(tenantId: string, empresa: EmpresaDoContabil, ano: number, mesDeHoje: string): Promise<MesDoAno[]> {
  const meses: MesDoAno[] = [];
  for (const competencia of competenciasDoAno(ano)) {
    const estado = estadoDaCompetencia(competencia, mesDeHoje);
    const vazio: MesDoAno = { competencia, estado, entradas: 0, jaNaDominio: 0, vaoSubir: 0, naoSobem: 0, fornecedoresSemRegra: 0, semNota: null, diasDeSaida: null, conferivel: true };
    if (estado === "futuro") {
      meses.push(vazio);
      continue;
    }
    try {
      const [painel, pagamentos, saidas] = await Promise.all([
        painelDoContabil(tenantId, empresa, competencia, { sugestoes: false }),
        relatorioDosPagamentos(tenantId, empresa, competencia).catch(() => null),
        painelDasSaidas(tenantId, empresa, competencia).catch(() => null),
      ]);
      const c = painel.conta;
      meses.push({
        ...vazio,
        entradas: c.entradas,
        jaNaDominio: c.naDominioPeloSped + c.naDominioPeloRelatorio,
        vaoSubir: c.vaoSubir,
        naoSobem: c.naoVaoSubir,
        fornecedoresSemRegra: c.fornecedoresSemDePara,
        semNota: pagamentos ? pagamentos.lancamentos.length : null,
        diasDeSaida: saidas ? saidas.dias.length : null,
        conferivel: painel.dominio.conferivel,
      });
    } catch (err) {
      console.error("[contabil/o ano]", competencia, err);
      meses.push({ ...vazio, erro: "não foi possível ler o mês" });
    }
  }
  return meses;
}
