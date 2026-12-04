// A curiosidade do dia do cartão do Início (04/12/2026, FUN-1066).
//
// Uma frase por dia, igual para todos que têm a mesma lista, trocada à
// meia-noite de Brasília. A lista é escrita aqui, uma vez, e revisada uma vez
// por ano: só fatos históricos e legais bem estabelecidos, que dá para
// conferir na lei citada ou num livro de história. Na dúvida, a frase não
// entra — menos frases certas valem mais que muitas duvidosas.
//
// Para acrescentar: uma linha na lista do setor (ou na geral), curta, com a
// lei ou o ano que permite conferir. A escolha do dia anda sozinha; nada mais
// muda. Para tirar: apague a linha.
//
// Puro, sem banco: o teste e o servidor importam daqui.

export type ListaDeCuriosidades = "geral" | "fiscal" | "contabil" | "dp" | "bpo" | "societario" | "recrutamento";

export const CURIOSIDADES: Record<ListaDeCuriosidades, readonly string[]> = {
  geral: [
    "O método das partidas dobradas apareceu pela primeira vez num livro impresso em 1494: a “Summa de arithmetica”, de Luca Pacioli, publicada em Veneza.",
    "Luca Pacioli era frade franciscano e amigo de Leonardo da Vinci, que desenhou as ilustrações de outro livro dele, o “De divina proportione”.",
    "Nas partidas dobradas, todo débito tem um crédito de mesmo valor. É por isso que o balanço sempre fecha: ativo = passivo + patrimônio líquido.",
    "A palavra “cálculo” vem do latim calculus, pedrinha: as pedras que se usavam para contar.",
    "A palavra “salário” vem do latim salarium, da mesma raiz de sal.",
    "O Banco do Brasil foi fundado em 1808, pouco depois da chegada da família real portuguesa ao Rio de Janeiro.",
    "O real entrou em circulação em 1º de julho de 1994, com o Plano Real.",
    "A Constituição Federal em vigor foi promulgada em 5 de outubro de 1988.",
    "O Código Tributário Nacional é a Lei 5.172, de 1966.",
    "O Código Comercial de 1850 já obrigava o comerciante a manter os livros da sua escrituração.",
    "A segunda parte do Código Comercial de 1850, a do comércio marítimo, continua em vigor até hoje.",
    "O SPED, o sistema público de escrituração digital, foi instituído pelo Decreto 6.022, de 2007.",
    "O Pix foi lançado pelo Banco Central em novembro de 2020.",
    "A Lei Geral de Proteção de Dados é a Lei 13.709, de 2018.",
    "A VisiCalc, de 1979, é considerada a primeira planilha eletrônica para computador pessoal.",
    "O Excel foi lançado em 1985, primeiro para o Macintosh.",
    "A norma ISO 8601 escreve as datas como ano-mês-dia. É assim que o Connect guarda as datas por dentro.",
    "O Brasil tem quatro fusos horários: o de Fernando de Noronha, o de Brasília, o do Amazonas e o do Acre.",
    "Brasília foi inaugurada em 21 de abril de 1960.",
    "A reforma tributária do consumo veio com a Emenda Constitucional 132, de dezembro de 2023.",
  ],
  fiscal: [
    "O ICMS nasceu com a Constituição de 1988, no lugar do antigo ICM.",
    "A lei geral do ICMS é a Lei Complementar 87, de 1996, conhecida como Lei Kandir.",
    "As regras gerais do ISS estão na Lei Complementar 116, de 2003.",
    "A nota fiscal eletrônica de mercadorias, a NF-e, faz parte do SPED.",
    "O SPED reúne, entre outras, a ECD, a ECF, a EFD ICMS/IPI e a EFD-Contribuições.",
    "Com a reforma tributária, a CBS (federal) e o IBS (estados e municípios) substituem PIS, Cofins, ICMS e ISS, numa transição que termina em 2033.",
    "Em 2026, primeiro ano da transição, a CBS e o IBS aparecem na nota com alíquotas de teste: 0,9% e 0,1%.",
    "O Simples Nacional foi criado pela Lei Complementar 123, de 2006.",
    "O MEI, o microempreendedor individual, foi criado pela Lei Complementar 128, de 2008.",
  ],
  contabil: [
    "Pacioli descrevia três livros para o comerciante: o memorial, o diário e o razão.",
    "A Lei 6.404, de 1976, a Lei das S.A., é a base das demonstrações contábeis no Brasil.",
    "A Lei 11.638, de 2007, aproximou a contabilidade brasileira das normas internacionais (IFRS).",
    "Desde a Lei 11.638, de 2007, a demonstração dos fluxos de caixa (DFC) substitui a antiga DOAR.",
    "O Conselho Federal de Contabilidade foi criado pelo Decreto-Lei 9.295, de 1946.",
    "O Comitê de Pronunciamentos Contábeis, o CPC, foi criado em 2005.",
    "As normas IFRS são emitidas pelo IASB, criado em 2001, em Londres.",
    "A ECD, a escrituração contábil digital, leva o livro Diário para o SPED.",
    "No regime de competência, a receita e a despesa entram no mês em que acontecem, não no mês em que o dinheiro passa.",
  ],
  dp: [
    "A CLT foi assinada em 1º de maio de 1943 (Decreto-Lei 5.452).",
    "O primeiro salário mínimo do Brasil passou a valer em 1940.",
    "A carteira profissional, antecessora da carteira de trabalho, foi criada em 1932.",
    "O 13º salário foi instituído pela Lei 4.090, de 1962.",
    "O FGTS foi criado pela Lei 5.107, de 1966.",
    "O descanso semanal remunerado é regido pela Lei 605, de 1949.",
    "A jornada máxima de 44 horas semanais e o terço a mais nas férias vieram com a Constituição de 1988.",
    "O aviso prévio proporcional ao tempo de serviço, de até 90 dias, veio com a Lei 12.506, de 2011.",
    "A reforma trabalhista é a Lei 13.467, de 2017.",
    "O eSocial foi instituído pelo Decreto 8.373, de 2014.",
    "O vale-transporte foi criado pela Lei 7.418, de 1985.",
  ],
  bpo: [
    "A conciliação bancária confere o extrato do banco com os lançamentos: a diferença mostra o que falta lançar ou o que entrou errado.",
    "O fluxo de caixa olha o dinheiro que entra e sai; a DRE olha receitas e despesas por competência. Por isso os dois números podem ser diferentes no mesmo mês.",
    "O Pix funciona 24 horas por dia, todos os dias, inclusive nos fins de semana e feriados.",
    "O DDA, o débito direto autorizado, mostra ao pagador os boletos emitidos contra o CPF ou o CNPJ dele.",
    "O Open Finance começou no Brasil em 2021, em fases, regulado pelo Banco Central.",
  ],
  societario: [
    "O registro de empresas nas juntas comerciais segue a Lei 8.934, de 1994.",
    "A Redesim, que integra o registro e o licenciamento de empresas, foi criada pela Lei 11.598, de 2007.",
    "O Código Civil de 2002 trouxe para dentro dele o direito de empresa, no lugar da primeira parte do Código Comercial de 1850.",
    "Desde a Lei da Liberdade Econômica (Lei 13.874, de 2019), a sociedade limitada pode ter um sócio só.",
    "Com a Lei 14.195, de 2021, as EIRELIs passaram a ser sociedades limitadas unipessoais.",
    "Desde a Lei 14.195, de 2021, a empresa pode usar o número do CNPJ como nome empresarial.",
    "A sociedade anônima precisa de pelo menos dois acionistas, salvo a subsidiária integral (Lei 6.404, de 1976).",
  ],
  recrutamento: [
    "“Currículo” vem do latim curriculum, percurso. Curriculum vitae é o percurso da vida.",
    "O contrato de experiência dura no máximo 90 dias (CLT, artigo 445).",
    "A Lei 9.029, de 1995, proíbe exigir atestado de gravidez ou de esterilização para contratar.",
    "A empresa com 100 empregados ou mais reserva de 2% a 5% das vagas para pessoas com deficiência (Lei 8.213, de 1991, artigo 93).",
    "O contrato de aprendizagem foi reformulado pela Lei 10.097, de 2000, a Lei do Aprendiz.",
    "O estágio é regido pela Lei 11.788, de 2008.",
  ],
};

/** O setor do Connect → a lista dele. Setor sem lista fica só com a geral. */
const LISTA_DO_SETOR: Record<string, ListaDeCuriosidades> = {
  fiscal: "fiscal",
  contabil: "contabil",
  dp: "dp",
  dprh: "dp",
  bpo: "bpo",
  financeiro: "bpo",
  societario: "societario",
  recrutamento: "recrutamento",
};

/** As listas que valem para estes setores: as dos setores, na ordem do catálogo, e a geral. */
export function listasDosSetores(setores: readonly string[]): ListaDeCuriosidades[] {
  const doSetor = new Set(setores.map((s) => LISTA_DO_SETOR[s]).filter((l): l is ListaDeCuriosidades => !!l));
  const ordem = (Object.keys(CURIOSIDADES) as ListaDeCuriosidades[]).filter((l) => l !== "geral" && doSetor.has(l));
  return [...ordem, "geral"];
}

/** Dias desde 01/01/1970 de uma data "AAAA-MM-DD" (lida em UTC, sem fuso). */
export function numeroDoDia(iso: string): number {
  const [a, m, d] = iso.split("-").map(Number);
  return Math.floor(Date.UTC(a, m - 1, d) / 86_400_000);
}

/**
 * O passo entre um dia e o seguinte na lista: primo, para dias vizinhos não
 * caírem em frases vizinhas (que costumam ser do mesmo assunto) e a volta
 * inteira passar por todas antes de repetir.
 */
const PASSO = 37;

/**
 * A curiosidade de `hoje` ("AAAA-MM-DD", o dia de Brasília) para quem tem
 * estes setores. A mesma para todos com as mesmas listas; muda quando o dia
 * muda.
 */
export function curiosidadeDoDia(hoje: string, setores: readonly string[]): string {
  const frases = listasDosSetores(setores).flatMap((l) => CURIOSIDADES[l]);
  const n = frases.length;
  const passo = n % PASSO === 0 ? 1 : PASSO;
  const i = (((numeroDoDia(hoje) * passo) % n) + n) % n;
  return frases[i]!;
}
