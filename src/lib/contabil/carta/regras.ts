// A carta de responsabilidade da administração (18/12/2026, FUN-1468): o
// modelo do escritório, os campos e o papel. Puro (sem banco).
//
// Premissas (o Contábil não respondeu; escolhido o padrão mais seguro):
// - O texto padrão é genérico, escrito para o Connect com base no que a NBC TG
//   e a ITG 1000 pedem da administração (responsabilidade pelas informações,
//   pelos controles e pela entrega dos documentos); o escritório edita o modelo.
// - Quem assina é o sócio administrador de hoje no quadro societário; sem ele,
//   o primeiro sócio; sem sócio, "Responsável legal" (a empresa completa no aceite).
// - A carteira do Contábil é a das empresas ativas com o serviço "contabil" ativo.
// - O aceite é o aceite eletrônico do portal (nome, data e IP), não assinatura
//   ICP-Brasil: é o que o Connect tem.

import type { BlocoDoPapel } from "@/lib/contabil/pdfSimples";

export const MODULO_CARTA = "contabil_carta";

export const CAMPOS_DA_CARTA = ["empresa", "cnpj", "exercicio", "data", "responsavel"] as const;
export type CampoDaCarta = (typeof CAMPOS_DA_CARTA)[number];

export const TITULO_PADRAO = "Carta de responsabilidade da administração — exercício {exercicio}";

export const TEXTO_PADRAO = `Ao escritório de contabilidade responsável pela escrituração de {empresa}, inscrita no CNPJ sob o nº {cnpj}.

Esta carta trata das demonstrações contábeis e da escrituração do exercício encerrado em 31 de dezembro de {exercicio}, elaboradas pelo escritório a partir das informações e dos documentos que a administração da empresa entregou.

Na qualidade de administrador(a) da empresa, declaro que:

1. A administração é responsável pelas informações e pelos documentos entregues ao escritório, que retratam todas as operações do exercício, e pela guarda deles pelo prazo que a lei exige.

2. Todas as receitas, despesas, compras, vendas, contratos, empréstimos, financiamentos, bens, direitos e obrigações da empresa foram informados ao escritório, e não há operação relevante fora da documentação entregue.

3. Os saldos de caixa, bancos, estoques, contas a receber e contas a pagar informados ao escritório conferem com a realidade da empresa no encerramento do exercício.

4. Não há fato conhecido depois do encerramento, processo judicial ou administrativo, garantia prestada ou contingência que deva ser registrada ou divulgada nas demonstrações contábeis e que não tenha sido comunicada ao escritório.

5. A administração é responsável pelos controles internos da empresa e por prevenir e detectar erros e fraudes, e não tem conhecimento de fraude ou de descumprimento de lei que afete as demonstrações contábeis.

6. A administração aprova as demonstrações contábeis do exercício de {exercicio} elaboradas pelo escritório com base no que foi informado, conforme as normas brasileiras de contabilidade aplicáveis (NBC TG e, quando for o caso, ITG 1000).

{data}.`;

export type DadosDaCarta = Record<CampoDaCarta, string>;

/** Troca os campos {campo} pelos dados; campo desconhecido fica como está. */
export function preencherModelo(texto: string, dados: DadosDaCarta): string {
  return texto.replace(/\{(\w+)\}/g, (inteiro, campo: string) => ((CAMPOS_DA_CARTA as readonly string[]).includes(campo) ? dados[campo as CampoDaCarta] : inteiro));
}

/** Os campos entre chaves que o modelo usa e que não existem. */
export function camposDesconhecidos(texto: string): string[] {
  return [...new Set([...texto.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).filter((c) => !(CAMPOS_DA_CARTA as readonly string[]).includes(c)))];
}

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

/** "AAAA-MM-DD" → "18 de dezembro de 2026". */
export function dataPorExtenso(dia: string): string {
  const [a, m, d] = dia.split("-").map(Number);
  return `${d} de ${MESES[m - 1]} de ${a}`;
}

type Socio = { name: string; administrator: boolean };

/** Quem assina: o administrador; sem ele, o primeiro sócio; sem sócio, "Responsável legal". */
export function responsavelDaEmpresa(socios: readonly Socio[]): string {
  return socios.find((s) => s.administrator)?.name ?? socios[0]?.name ?? "Responsável legal";
}

export type SituacaoDaCarta = "sem_carta" | "aguardando" | "aceita" | "guardada";

export function situacaoDaCarta(c: { clientDocumentId: string | null; aceitaEm: Date | null; arquivoAssinadoId: string | null } | null): SituacaoDaCarta {
  if (!c || !c.clientDocumentId) return "sem_carta";
  if (!c.aceitaEm) return "aguardando";
  return c.arquivoAssinadoId ? "guardada" : "aceita";
}

/** Quantas cartas um clique gera (premissa: o lote é por partes, para a ação não passar do tempo). */
export const CARTAS_POR_LOTE = 40;

export function nomeDoArquivoDaCarta(exercicio: number, empresa: string, aceita = false): string {
  const limpo = empresa.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9 ]/g, "").trim().replace(/\s+/g, "-").slice(0, 80);
  return `carta-responsabilidade-${exercicio}-${limpo || "empresa"}${aceita ? "-aceita" : ""}.pdf`;
}

export type AceiteDaCarta = { nome: string | null; em: string; ip: string | null; envioId: string };

/** O papel da carta: título, parágrafos, linha de assinatura e, depois do aceite, o registro dele. */
export function blocosDaCarta(c: { titulo: string; texto: string; responsavel: string; empresa: string; cnpj: string; aceite?: AceiteDaCarta }): BlocoDoPapel[] {
  const blocos: BlocoDoPapel[] = [
    { tipo: "titulo", texto: c.titulo },
    ...c.texto
      .split(/\r?\n\s*\r?\n/)
      .map((p) => p.trim())
      .filter(Boolean)
      .map((p): BlocoDoPapel => ({ tipo: "paragrafo", texto: p })),
    { tipo: "assinatura", linhas: [c.responsavel, c.empresa, `CNPJ ${c.cnpj}`] },
  ];
  if (c.aceite) {
    blocos.push(
      { tipo: "espaco", altura: 12 },
      { tipo: "subtitulo", texto: "Registro do aceite eletrônico" },
      {
        tipo: "pares",
        pares: [
          { rotulo: "Aceito por", valor: c.aceite.nome ?? "—" },
          { rotulo: "Em", valor: c.aceite.em },
          { rotulo: "IP", valor: c.aceite.ip ?? "—" },
          { rotulo: "Envio", valor: c.aceite.envioId },
        ],
      },
      { tipo: "paragrafo", texto: "Aceite eletrônico registrado no portal do cliente, com o nome informado, a data, a hora e o endereço IP de quem aceitou." },
    );
  }
  return blocos;
}
