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

import { saoPauloParts } from "@/lib/agenda";
import { ErroDoOmie } from "./cliente";
import { ehPaginaVazia } from "./emissao";
import { contaDaEmpresa } from "./emissaoServidor";
import { dataParaOOmie, lerPaginaDoEstoque, type ItemDoEstoque } from "./estoque";
import { chamarOmieNaFila, idDaConta } from "./fila";

/** O teto da página do Omie nas listagens de cadastro. */
const REGISTROS_POR_PAGINA = 500;
/** Até 10.000 produtos: passar disso a tela avisa que a lista foi cortada. */
const MAXIMO_DE_PAGINAS = 20;
const VALIDADE_MS = 10 * 60_000;
/** A mesma consulta em menos de 60 s não traz dado (ajuda do Omie). */
const INTERVALO_MINIMO_MS = 60_000;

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

/** `semConta`: a empresa não tem conta do Omie utilizável (sem cadastro, desligada ou sem chave). */
export type LeituraDoEstoque = { ok: true; posicao: PosicaoDoEstoque } | { ok: false; erro: string; semConta?: boolean };

const guardadas = new Map<string, PosicaoDoEstoque>();

/** Só para teste. */
export function esquecerEstoquesGuardados(): void {
  guardadas.clear();
}

async function lerDoOmie(cred: Parameters<typeof chamarOmieNaFila>[0], agora: Date): Promise<PosicaoDoEstoque> {
  const hoje = saoPauloParts(agora).dateKey;
  const itens: ItemDoEstoque[] = [];
  let dataDaPosicao = hoje;
  let cortada = false;
  for (let pagina = 1; pagina <= MAXIMO_DE_PAGINAS; pagina++) {
    let corpo: unknown;
    try {
      corpo = await chamarOmieNaFila(cred, "estoque/consulta", "ListarPosEstoque", {
        nPagina: pagina,
        nRegPorPagina: REGISTROS_POR_PAGINA,
        dDataPosicao: dataParaOOmie(hoje),
        cExibeTodos: "N",
      });
    } catch (err) {
      // "Não existem registros para a página [1]!": lista vazia, não erro.
      if (ehPaginaVazia(err)) {
        return { itens, dataDaPosicao, lidaEm: agora, cortada: false, semRegistros: itens.length === 0 };
      }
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
 * A posição de estoque da empresa: a guardada, se ainda vale; senão lida do
 * Omie. `ler de novo` passa por cima da guardada depois de um minuto.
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
    return { ok: true, posicao: guardada };
  }
  try {
    const posicao = await lerDoOmie(c.conta.cred, agora);
    guardadas.set(chave, posicao);
    return { ok: true, posicao };
  } catch (err) {
    const mensagem = err instanceof ErroDoOmie || err instanceof Error ? err.message : "erro desconhecido";
    return { ok: false, erro: `Não deu para ler o estoque no Omie: ${mensagem}` };
  }
}
