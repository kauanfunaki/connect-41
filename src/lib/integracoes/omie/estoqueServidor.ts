// A posição de estoque do Omie de uma empresa, lida na hora (03/12/2026,
// FUN-1001). Só leitura: nada é gravado no banco nem no Omie. A tradução da
// resposta está em ./estoque.ts.
//
// O `ListarPosEstoque` não busca por código nem por descrição, e a mesma
// consulta repetida em 60 s não traz dado no Omie (./fila.ts). Por isso a
// posição inteira é lida de uma vez, pela fila, e guardada em memória por 10
// minutos por conta e empresa: a tela pagina e busca sobre a cópia, e "Ler de
// novo" só chama o Omie outra vez depois de um minuto. Em memória, como as
// listas da emissão: o Connect roda num contêiner só.
//
// Uma leitura por vez (06/12/2026, BUG-1146): duas aberturas da mesma empresa
// — ou "Ler de novo" no meio da leitura — pediam a mesma página ao Omie em
// menos de 60 s; o Omie respondia "consumo redundante", a fila pausava o
// método por um minuto e as duas telas davam erro. Agora a leitura em
// andamento fica guardada por conta e empresa, e quem chega no meio espera a
// mesma. E a leitura inteira tem prazo: passou dele, a tela diz, em vez de
// ficar carregando por até 20 páginas × 30 s.

import { saoPauloParts } from "@/lib/agenda";
import { ErroDoOmie } from "./cliente";
import { ehPaginaVazia } from "./emissao";
import { contaDaEmpresa } from "./emissaoServidor";
import { dataParaOOmie, lerPaginaDoEstoque, type ItemDoEstoque } from "./estoque";
import { chamarOmieNaFila, idDaConta } from "./fila";

/**
 * Registros por página do `ListarPosEstoque`. Suposto: a documentação do
 * método não diz o máximo, e 500 é o teto das listagens de cadastro do Omie —
 * não foi conferido numa resposta real (06/12/2026, BUG-1146).
 */
const REGISTROS_POR_PAGINA = 500;
/** Até 10.000 produtos: passar disso a tela avisa que a lista foi cortada. */
const MAXIMO_DE_PAGINAS = 20;
const VALIDADE_MS = 10 * 60_000;
/** A mesma consulta em menos de 60 s não traz dado (ajuda do Omie). */
const INTERVALO_MINIMO_MS = 60_000;
/** O prazo da leitura inteira, com todas as páginas e a espera na fila. */
export const PRAZO_DA_LEITURA_MS = 90_000;
/** O prazo de cada chamada, o mesmo padrão do `chamarOmie`. */
const PRAZO_DA_CHAMADA_MS = 30_000;

export type PosicaoDoEstoque = {
  itens: ItemDoEstoque[];
  /** A data da posição, "AAAA-MM-DD". */
  dataDaPosicao: string;
  lidaEm: Date;
  /** O Omie tinha mais produtos do que o teto de leitura. */
  cortada: boolean;
  /** O Omie respondeu "Não existem registros": a empresa não tem produto com estoque. */
  semRegistros: boolean;
};

/**
 * `semConta`: a empresa não tem conta do Omie utilizável (sem cadastro, desligada ou sem chave).
 * `lidaAgora`: a posição veio do Omie nesta chamada — ou da leitura em andamento que ela esperou —, e não da guardada.
 */
export type LeituraDoEstoque = { ok: true; posicao: PosicaoDoEstoque; lidaAgora: boolean } | { ok: false; erro: string; semConta?: boolean };

const guardadas = new Map<string, PosicaoDoEstoque>();

type LeituraEmAndamento = { promessa: Promise<PosicaoDoEstoque>; limite: number };
const emAndamento = new Map<string, LeituraEmAndamento>();

/** Só para teste. */
export function esquecerEstoquesGuardados(): void {
  guardadas.clear();
  emAndamento.clear();
}

class PrazoDaLeitura extends Error {
  constructor() {
    super(
      `O Omie não terminou de mandar a posição de estoque em ${PRAZO_DA_LEITURA_MS / 1000} segundos. Tente de novo em alguns minutos; se continuar, a empresa pode ter produtos demais para uma consulta só.`
    );
  }
}

async function lerDoOmie(cred: Parameters<typeof chamarOmieNaFila>[0], agora: Date, limite: number): Promise<PosicaoDoEstoque> {
  const hoje = saoPauloParts(agora).dateKey;
  const itens: ItemDoEstoque[] = [];
  let dataDaPosicao = hoje;
  let cortada = false;
  for (let pagina = 1; pagina <= MAXIMO_DE_PAGINAS; pagina++) {
    // Passou do prazo, não pede a próxima página: quem esperava já recebeu o aviso.
    const restante = limite - Date.now();
    if (restante <= 0) throw new PrazoDaLeitura();
    let corpo: unknown;
    try {
      corpo = await chamarOmieNaFila(
        cred,
        "estoque/consulta",
        "ListarPosEstoque",
        {
          nPagina: pagina,
          nRegPorPagina: REGISTROS_POR_PAGINA,
          dDataPosicao: dataParaOOmie(hoje),
          cExibeTodos: "N",
        },
        { timeoutMs: Math.min(PRAZO_DA_CHAMADA_MS, restante) }
      );
    } catch (err) {
      // "Não existem registros para a página [1]!": lista vazia, não erro.
      if (ehPaginaVazia(err)) {
        return { itens, dataDaPosicao, lidaEm: agora, cortada: false, semRegistros: itens.length === 0 };
      }
      if (Date.now() >= limite) throw new PrazoDaLeitura();
      throw err;
    }
    const lida = lerPaginaDoEstoque(corpo);
    itens.push(...lida.itens);
    if (lida.dataDaPosicao) dataDaPosicao = lida.dataDaPosicao;
    if (pagina >= lida.totalDePaginas) break;
    if (pagina === MAXIMO_DE_PAGINAS) cortada = true;
  }
  itens.sort((a, b) => a.descricao.localeCompare(b.descricao, "pt-BR") || a.codigo.localeCompare(b.codigo, "pt-BR"));
  return { itens, dataDaPosicao, lidaEm: agora, cortada, semRegistros: itens.length === 0 };
}

/**
 * Começa a leitura e a deixa à vista de quem chegar depois. A entrada sai do
 * mapa só quando a leitura termina de verdade — mesmo depois do prazo —, para
 * uma leitura nova não pedir ao Omie a página que a anterior ainda está
 * pedindo. A posição que chegar depois do prazo fica guardada assim mesmo.
 */
function comecarLeitura(chave: string, cred: Parameters<typeof chamarOmieNaFila>[0], agora: Date): LeituraEmAndamento {
  const limite = Date.now() + PRAZO_DA_LEITURA_MS;
  const promessa = lerDoOmie(cred, agora, limite).then((posicao) => {
    guardadas.set(chave, posicao);
    return posicao;
  });
  const entrada = { promessa, limite };
  emAndamento.set(chave, entrada);
  void promessa
    .catch(() => undefined)
    .finally(() => {
      if (emAndamento.get(chave) === entrada) emAndamento.delete(chave);
    });
  return entrada;
}

/** A leitura, até o prazo dela — contado do começo da leitura, não de quem chegou no meio. */
function esperarNoPrazo(entrada: LeituraEmAndamento): Promise<PosicaoDoEstoque> {
  const restante = entrada.limite - Date.now();
  // Chegou depois do prazo, com a leitura ainda presa no Omie: o aviso na hora.
  if (restante <= 0) return Promise.reject(new PrazoDaLeitura());
  return new Promise((resolve, reject) => {
    const relogio = setTimeout(() => reject(new PrazoDaLeitura()), restante);
    entrada.promessa.then(resolve, reject).finally(() => clearTimeout(relogio));
  });
}

/**
 * A última posição guardada da empresa, mesmo vencida, sem ir ao banco nem ao
 * Omie — para a tela mostrar enquanto lê (BUG-1146). `vencida`: passou dos 10
 * minutos, e a tela avisa que é de antes. A chave é por conta e empresa; aqui
 * vale a mais recente da empresa.
 */
export function posicaoGuardadaDaEmpresa(companyId: string, agora = new Date()): { posicao: PosicaoDoEstoque; vencida: boolean } | null {
  let achada: PosicaoDoEstoque | null = null;
  for (const [chave, posicao] of guardadas) {
    if (!chave.endsWith(`:${companyId}`)) continue;
    if (!achada || posicao.lidaEm.getTime() > achada.lidaEm.getTime()) achada = posicao;
  }
  if (!achada) return null;
  return { posicao: achada, vencida: agora.getTime() - achada.lidaEm.getTime() >= VALIDADE_MS };
}

/**
 * A posição de estoque da empresa: a guardada, se ainda vale; senão lida do
 * Omie. `ler de novo` passa por cima da guardada depois de um minuto. Com uma
 * leitura da mesma conta e empresa em andamento, espera a mesma — inclusive
 * o "Ler de novo".
 */
export async function posicaoDoEstoque(
  tenantId: string,
  companyId: string,
  opcoes: { deNovo?: boolean; agora?: Date } = {}
): Promise<LeituraDoEstoque> {
  const c = await contaDaEmpresa(tenantId, companyId);
  if (!c.ok) return { ok: false, erro: c.erro, semConta: true };
  const agora = opcoes.agora ?? new Date();
  const chave = `${idDaConta(c.conta.cred)}:${companyId}`;
  const guardada = guardadas.get(chave);
  const idade = guardada ? agora.getTime() - guardada.lidaEm.getTime() : Number.POSITIVE_INFINITY;
  if (guardada && idade < VALIDADE_MS && !(opcoes.deNovo && idade >= INTERVALO_MINIMO_MS)) {
    return { ok: true, posicao: guardada, lidaAgora: false };
  }
  const entrada = emAndamento.get(chave) ?? comecarLeitura(chave, c.conta.cred, agora);
  try {
    return { ok: true, posicao: await esperarNoPrazo(entrada), lidaAgora: true };
  } catch (err) {
    if (err instanceof PrazoDaLeitura) return { ok: false, erro: err.message };
    const mensagem = err instanceof ErroDoOmie || err instanceof Error ? err.message : "erro desconhecido";
    return { ok: false, erro: `Não deu para ler o estoque no Omie: ${mensagem}` };
  }
}
