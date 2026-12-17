// As ferramentas que um agente pode chamar.
//
// ─── A decisão que este arquivo carrega ─────────────────────────────────────
//
// **O agente nunca escreve.** Nem quando a ferramenta é de escrita, nem quando
// o catálogo marca o agente como `escreve: true`.
//
// A saída não é "o agente grava e a gente confia": é que uma ferramenta de
// escrita **não executa** — ela vira uma proposta, que sai no resultado do
// laço, e uma pessoa confirma na tela. A confirmação dispara a mesma server
// action que já existia para aquela operação, com a mesma checagem de papel, o
// mesmo `logAudit`, o mesmo tudo.
//
// Isso é mais forte que pedir confirmação dentro do laço, por dois motivos:
//
// 1. O agente **nunca ganha credencial de escrita**. Não há caminho, nem por
//    engano, nem por prompt injection vindo do texto que ele leu.
// 2. O que a pessoa confirma é a operação do app, não a intenção do modelo. Se
//    a proposta estiver errada, ela falha nas mesmas validações que falhariam
//    se alguém tivesse digitado errado.
//
// ─── A exceção, e por que ela é estreita ────────────────────────────────────
//
// Uma ferramenta de natureza `registro` executa sozinha e grava — **só se o
// nome estiver em `REGISTROS_AUTOMATICOS`**. Fora da lista, ela vira proposta
// como qualquer escrita. A lista é o lugar da decisão: entrar nela é código
// revisado, e não uma flag no catálogo que alguém liga sem ler.
//
// Existe por causa do WhatsApp do Recrutamento (decisão do Kauan em 23/09):
// ali não há pessoa para confirmar proposta — proposta significa passar a
// conversa para um humano —, e as respostas do candidato (pretensão,
// disponibilidade, deslocamento) com 200 conversas por dia voltariam a ser
// trabalho manual. Por isso o registro é o mínimo: campos do próprio
// candidato, na candidatura ligada à conversa, sem tocar etapa, status ou nota.

// ─── Por que o registro está vazio ──────────────────────────────────────────
//
// Mesma regra de `OBSERVADORES` e `EXECUTORES`: declarar aqui é prometer que a
// ferramenta existe e foi revisada. Os quatro agentes de hoje são de uma
// chamada só e não usam ferramenta nenhuma — o primeiro consumidor real é o
// piloto do Recrutamento, que é a Onda 3.
//
// O que a Onda 2 entrega é a máquina: allowlist checada na hora da chamada,
// teto de rodadas, e o resultado de ferramenta tratado como texto de terceiro.

import type { AuthContext } from "@/lib/auth/context";
import type { AgenteDef } from "@/lib/ia/catalogo";
import type { SessaoDoPedido } from "@/lib/ia/lerTela";

/**
 * Uma ferramenta que o modelo pode pedir para chamar.
 *
 * `parametros` é JSON Schema, do mesmo jeito que os schemas de saída em
 * `src/lib/ai.ts` — é o que os dois provedores entendem.
 */
export type FerramentaDef = {
  nome: string;
  descricao: string;
  parametros: Record<string, unknown>;
  /**
   * `leitura` executa e devolve o resultado ao modelo.
   * `escrita` **nunca executa**: vira proposta para uma pessoa confirmar.
   * `registro` grava sozinha **só** se estiver em `REGISTROS_AUTOMATICOS`;
   * fora dela, vira proposta — ver o cabeçalho.
   */
  natureza: "leitura" | "escrita" | "registro";
};

/**
 * O que uma ferramenta de leitura recebe para rodar.
 *
 * `tenantId` não vem do modelo, e isso é deliberado: se o tenant fosse
 * parâmetro, bastaria o modelo inventar outro — ou ser convencido a inventar
 * por um texto que ele leu — para vazar dado entre clientes. Ele vem do
 * contexto da execução, e a ferramenta não tem como sobrescrevê-lo.
 */
export type ContextoDaFerramenta = {
  tenantId: string;
  userId: string | null;
  /**
   * O recorte em que o agente foi aberto — a vaga, a empresa, o processo.
   *
   * Mesma razão do `tenantId`: se o recorte viesse do modelo, um agente aberto
   * numa vaga poderia ler outra só pedindo. Quem abre a conversa decide o
   * recorte, já tendo checado permissão; o modelo trabalha dentro dele e não
   * tem como sair.
   */
  escopo: Record<string, string>;
  /**
   * Quem está perguntando, na conversa do chat da equipe (17/12/2026,
   * FUN-1441): a identidade do pedido, posta pelo servidor. As ferramentas do
   * Connect inteiro (`ferramentas-connect.ts`) usam a régua da própria tela com
   * ela, em vez de um recorte por ferramenta.
   */
  pessoa?: AuthContext;
  /** A sessão do pedido, só para abrir uma tela como a pessoa (`ler_tela`). Nunca vai ao modelo nem ao banco. */
  sessao?: SessaoDoPedido | null;
};

export type ExecutorDeFerramenta = (
  argumentos: Record<string, unknown>,
  ctx: ContextoDaFerramenta
) => Promise<unknown>;

/**
 * Confere uma escrita **antes** de ela virar proposta, e devolve os argumentos
 * que a proposta guarda. Erro volta ao modelo como erro de ferramenta.
 */
export type PreparadorDeProposta = (
  argumentos: Record<string, unknown>,
  ctx: ContextoDaFerramenta
) => Promise<{ erro: string } | { argumentos: Record<string, unknown> }>;

export type FerramentaRegistrada = {
  def: FerramentaDef;
  /** Ausente nas de escrita: elas não executam, viram proposta. */
  executar?: ExecutorDeFerramenta;
  /**
   * Só nas de escrita, e opcional (09/11/2026, abrir processo pela Ceci): lê o
   * banco no tenant do contexto para conferir os argumentos e acrescentar o
   * que o cartão mostra — os nomes lidos do banco, não o texto do modelo.
   * **Não grava**: gravar continua sendo da action que a pessoa dispara.
   *
   * Existe porque proposta torta só se descobria no clique, quando a action
   * recusava — e refazer custava outra pergunta do limite do dia. Conferida
   * aqui, a recusa volta ao modelo na mesma resposta, e ele corrige ou
   * pergunta à pessoa.
   */
  preparar?: PreparadorDeProposta;
};

/**
 * As ferramentas que existem, por nome.
 *
 * Mutável porque os módulos de setor se registram aqui na carga — e porque o
 * teste precisa poder pôr uma ferramenta falsa e tirá-la depois.
 */
export const FERRAMENTAS: Record<string, FerramentaRegistrada> = {};

/** Registra um conjunto de ferramentas, recusando nome repetido. */
export function registrarFerramentas(conjunto: Record<string, FerramentaRegistrada>): void {
  for (const [nome, reg] of Object.entries(conjunto)) {
    // Nome repetido entre setores é como um agente chamaria a ferramenta de
    // outro sem passar pela allowlist: o nome é a chave, e a segunda
    // sobrescreveria a primeira em silêncio.
    if (FERRAMENTAS[nome]) throw new Error(`Ferramenta duplicada no registro: ${nome}`);
    FERRAMENTAS[nome] = reg;
  }
}

/**
 * As únicas ferramentas que gravam sem uma pessoa confirmar. Cada nome aqui é
 * uma exceção à regra do cabeçalho, com o motivo ao lado.
 */
export const REGISTROS_AUTOMATICOS: readonly string[] = [
  // Respostas do candidato no WhatsApp do Recrutamento (23/09): pretensão,
  // disponibilidade e deslocamento, na candidatura ligada à conversa.
  "registrar_respostas_do_candidato",
];

/** A chamada vira proposta em vez de executar? */
export function viraProposta(def: FerramentaDef, executar: ExecutorDeFerramenta | undefined): boolean {
  if (!executar || def.natureza === "escrita") return true;
  if (def.natureza === "registro") return !REGISTROS_AUTOMATICOS.includes(def.nome);
  return false;
}

export function ferramentaPara(nome: string): FerramentaRegistrada | null {
  return FERRAMENTAS[nome] ?? null;
}

export type VereditoDeFerramenta =
  | { pode: true; ferramenta: FerramentaRegistrada }
  | { pode: false; motivo: string };

/**
 * Este agente pode chamar esta ferramenta agora?
 *
 * **A allowlist é checada aqui, na hora da chamada — não só ao montar o
 * prompt.** Modelo inventa nome de ferramenta, e um texto que ele leu pode
 * pedir que invente. Se a checagem morasse só na montagem do prompt, bastaria
 * o modelo pedir uma ferramenta de outro agente para atravessar a fronteira:
 * ela existe no registro, e "existe" viraria "pode".
 */
export function podeUsarFerramenta(def: AgenteDef, nome: string): VereditoDeFerramenta {
  if (!def.ferramentas.includes(nome)) {
    return { pode: false, motivo: `A ferramenta "${nome}" não está liberada para este agente.` };
  }
  const ferramenta = ferramentaPara(nome);
  if (!ferramenta) {
    return { pode: false, motivo: `A ferramenta "${nome}" não existe.` };
  }
  return { pode: true, ferramenta };
}

/**
 * As ferramentas a declarar no prompt deste agente.
 *
 * Ignora em silêncio nome liberado que não existe no registro: é erro de
 * catálogo, e derrubar a chamada por causa dele tiraria do ar um agente por
 * causa de uma ferramenta que ele talvez nem usasse. O `podeUsarFerramenta`
 * recusa depois, se o modelo pedir.
 */
export function ferramentasDoAgente(def: AgenteDef): FerramentaDef[] {
  return def.ferramentas
    .map((nome) => ferramentaPara(nome)?.def)
    .filter((f): f is FerramentaDef => f !== undefined);
}

/**
 * Uma escrita que o agente propôs, e que ninguém executou.
 *
 * Sai no resultado do laço para a tela mostrar. Quem confirma dispara a server
 * action correspondente — nunca esta estrutura.
 */
export type PropostaDeEscrita = {
  ferramenta: string;
  descricao: string;
  argumentos: Record<string, unknown>;
};

/**
 * O texto que volta ao modelo quando ele pede uma escrita.
 *
 * Diz que foi **registrada**, e não que foi feita. A diferença importa: um
 * modelo que acredita ter gravado escreve o resumo final como se a coisa
 * estivesse resolvida, e a pessoa lê "pronto, atualizei o cadastro" na tela ao
 * lado de um botão de confirmar que ninguém apertou.
 */
export const AVISO_DE_PROPOSTA =
  "Registrado como proposta para uma pessoa revisar e confirmar. NADA foi gravado ainda — " +
  "não afirme que a alteração foi feita.";
