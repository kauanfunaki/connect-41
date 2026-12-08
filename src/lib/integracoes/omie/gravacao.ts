// A base para gravar no Omie — as regras puras (08/12/2026, MEL-1150 fase 1,
// módulo 1). A gravação em si é de `gravacaoServidor.ts`.
//
// Decisão do Kauan (08/12/2026, amplia a C1 da FUN-1019): o Connect pode gravar
// no Omie em todos os módulos do plano do BPO. O Omie continua a fonte: o
// Connect grava pela API e relê o registro logo depois. Todo módulo que grava
// passa pelo mesmo caminho, para gravar no Omie de um cliente ser sempre do
// mesmo jeito:
//
//   1. **prévia** — o que vai mudar no Omie, campo a campo, antes de confirmar
//      (`montarPrevia`);
//   2. **código de integração** do Connect em cada gravação: repetir a mesma
//      gravação (clique duplo, tentar de novo depois de um erro de rede)
//      manda o mesmo código, e o Omie responde "já cadastrado para o código de
//      integração" em vez de criar outro registro;
//   3. a resposta ou o erro do Omie **traduzidos** para a tela
//      (`traduzirFalhaDoOmie`, `resumoDaResposta`);
//   4. **releitura** do registro (o Consultar… dele) logo depois, atualizando o
//      espelho sem esperar a leitura de 6 em 6 horas;
//   5. **auditoria** de cada gravação: quem, quando, o quê, o que o Omie
//      respondeu (`integration.omie.gravacao`).
//
// Puro e sem `node:` — a tela importa os tipos e a prévia.

import { ErroDoOmie } from "./cliente";

// ─── A prévia ───────────────────────────────────────────────────────────────

/** `faturar` (08/12/2026, FUN-1262): o Omie cria o que não existia (a nota, a conta), sem "antes". */
export type TipoDaGravacao = "incluir" | "alterar" | "baixar" | "desfazer" | "faturar";

/** Um campo que muda no Omie, já em texto para a tela ("10/12/2026", "R$ 1.234,56"). */
export type MudancaNoOmie = { campo: string; rotulo: string; antes: string | null; depois: string | null };

export type PreviaDaGravacao = {
  /** A ação, como o módulo a chama ("conta_pagar.incluir"). Vai para a auditoria. */
  acao: string;
  tipo: TipoDaGravacao;
  /** "Incluir a conta a pagar no Omie". */
  titulo: string;
  /** O registro em uma linha: "Fornecedor X · vence 10/12/2026 · R$ 100,00". */
  registro: string;
  /** Só os campos que mudam; na inclusão, todos os preenchidos. */
  mudancas: MudancaNoOmie[];
  /** O código que vai junto na gravação — a tela o devolve ao confirmar. */
  codigoDeIntegracao: string;
  /** O que a pessoa precisa saber antes de confirmar ("a empresa usa a mesma conta do Omie que outra"). */
  avisos: string[];
  /** Nada muda: a tela não oferece "Confirmar". */
  vazia: boolean;
};

export type ValoresDoRegistro = Readonly<Record<string, string | null>>;

const vazio = (v: string | null | undefined) => v === null || v === undefined || v.trim() === "";

/**
 * Os campos que mudam, na ordem dos rótulos. `antes` nulo é inclusão: entram
 * os campos preenchidos. Campo sem rótulo não aparece na prévia (é técnico).
 */
export function mudancasEntre(antes: ValoresDoRegistro | null, depois: ValoresDoRegistro, rotulos: Readonly<Record<string, string>>): MudancaNoOmie[] {
  const saida: MudancaNoOmie[] = [];
  for (const [campo, rotulo] of Object.entries(rotulos)) {
    const de = antes ? (antes[campo] ?? null) : null;
    const para = depois[campo] ?? null;
    if (vazio(de) && vazio(para)) continue;
    if ((de ?? "").trim() === (para ?? "").trim()) continue;
    saida.push({ campo, rotulo, antes: vazio(de) ? null : de, depois: vazio(para) ? null : para });
  }
  return saida;
}

export function montarPrevia(p: {
  acao: string;
  tipo: TipoDaGravacao;
  titulo: string;
  registro: string;
  antes: ValoresDoRegistro | null;
  depois: ValoresDoRegistro;
  rotulos: Readonly<Record<string, string>>;
  codigoDeIntegracao: string;
  avisos?: string[];
}): PreviaDaGravacao {
  const mudancas = mudancasEntre(p.antes, p.depois, p.rotulos);
  // Baixar e desfazer mudam a situação do título, mesmo sem campo da lista.
  const vazia = mudancas.length === 0 && (p.tipo === "incluir" || p.tipo === "alterar");
  return {
    acao: p.acao,
    tipo: p.tipo,
    titulo: p.titulo,
    registro: p.registro,
    mudancas,
    codigoDeIntegracao: p.codigoDeIntegracao,
    avisos: p.avisos ?? [],
    vazia,
  };
}

// ─── O código de integração ─────────────────────────────────────────────────

/**
 * "C41" e 17 letras ou algarismos: 20 caracteres, que cabem no menor dos campos
 * de código de integração do Omie (`codigo_lancamento_integracao` das contas;
 * o `cCodIntOS` da NFS-e leva o id da emissão, que é maior). Sem hífen nem
 * minúscula: o Omie compara o texto como veio.
 */
export const PREFIXO_DO_CODIGO = "C41";
export const TAMANHO_DO_CODIGO = 20;
const CODIGO = /^C41[0-9A-Z]{17}$/;

export function codigoValido(codigo: unknown): codigo is string {
  return typeof codigo === "string" && CODIGO.test(codigo);
}

/**
 * O código de um registro que já existe no Connect (a conta incluída aqui e
 * mandada ao Omie): o mesmo registro dá sempre o mesmo código, e mandar de
 * novo não cria outro no Omie. Do id (uuid ou cuid) ficam as letras e os
 * algarismos, em maiúscula; id curto demais é recusado.
 */
export function codigoDoRegistro(id: string): string {
  const limpo = id.replace(/[^0-9a-zA-Z]/g, "").toUpperCase();
  if (limpo.length < 17) throw new Error("Id curto demais para virar código de integração.");
  return `${PREFIXO_DO_CODIGO}${limpo.slice(0, 17)}`;
}

// ─── A resposta e o erro do Omie, para a tela ───────────────────────────────

/** `IncluirOS`, `IncluirContaPagar`… repetido com o mesmo código: o registro já está lá. */
export function ehJaCadastradoNoOmie(err: unknown): boolean {
  return err instanceof ErroDoOmie && /j[aá] (est[aá] )?cadastrad[oa].{0,40}c[oó]digo de integra/i.test(err.message);
}

/** O pedido igual de há pouco ainda está no Omie ("já foi processada ou está sendo processada"). */
export function ehRedundanteNoOmie(err: unknown): boolean {
  return err instanceof ErroDoOmie && /redundan|j[aá] foi (realizad|processad|solicitad)|est[aá] sendo processad/i.test(err.message);
}

/**
 * Sem resposta conclusiva: rede, tempo esgotado, HTTP de erro sem a mensagem
 * do Omie. A gravação pode ter chegado — a base relê pelo código antes de
 * dizer que não.
 */
export function ehSemRespostaDoOmie(err: unknown): boolean {
  if (!(err instanceof ErroDoOmie)) return true;
  if (err.codigo === "PAUSA") return false;
  return /PROTO_BYEBYE/i.test(err.message) || err.message.startsWith("O Omie respondeu HTTP");
}

export type FalhaTraduzida = {
  tipo: "recusa" | "pausa" | "sem_resposta" | "nao_encontrado";
  /** A frase para a tela, com a mensagem do Omie quando há. */
  mensagem: string;
  /** A mensagem do Omie como veio (sem o "ERROR:"), para a auditoria. */
  doOmie: string | null;
};

/** A mensagem do Omie sem o prefixo técnico ("ERROR: ", "SOAP-ERROR: "). */
export function mensagemLimpa(m: string): string {
  return m.replace(/^\s*(soap-)?error\s*:\s*/i, "").trim();
}

/**
 * O erro de uma gravação, em frase de gente. A mensagem do Omie vai junto,
 * como veio — é ela que diz o campo que falta —, depois do que aconteceu.
 */
export function traduzirFalhaDoOmie(err: unknown): FalhaTraduzida {
  if (err instanceof ErroDoOmie && err.codigo === "PAUSA") return { tipo: "pausa", mensagem: err.message, doOmie: null };
  if (ehSemRespostaDoOmie(err)) {
    const detalhe = err instanceof Error ? err.message : null;
    return {
      tipo: "sem_resposta",
      mensagem: "O Omie não respondeu a tempo, e o Connect não conseguiu confirmar se a gravação chegou. Confira no Omie antes de tentar de novo.",
      doOmie: detalhe,
    };
  }
  const doOmie = mensagemLimpa((err as ErroDoOmie).message);
  if (/n[aã]o (cadastrad|encontrad|localizad)|n[aã]o existe/i.test(doOmie)) {
    return { tipo: "nao_encontrado", mensagem: `O registro não foi encontrado no Omie — pode ter sido excluído lá. O Omie disse: ${doOmie}`, doOmie };
  }
  return { tipo: "recusa", mensagem: `O Omie recusou a gravação: ${doOmie}`, doOmie };
}

export type ResumoDaResposta = {
  /** O status da gravação, quando o Omie diz ("0" é sucesso). */
  codigoStatus: string | null;
  descricaoStatus: string | null;
  /** Os códigos que o Omie devolveu (do registro, de integração), para a auditoria e a releitura. */
  codigos: Record<string, string>;
};

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const texto = (v: unknown): string | null => (v === null || v === undefined || typeof v === "object" ? null : String(v).trim() || null);

/**
 * O que importa da resposta de uma gravação. Cada serviço do Omie escreve de um
 * jeito — `codigo_status`/`descricao_status` nas contas, `cCodStatus`/
 * `cDescStatus` na OS —, e os códigos vêm como `codigo_…`, `nCod…`, `cCodInt…`.
 * Só os valores simples, no máximo dez, cada um com até 60 caracteres: é o
 * que vai para a auditoria.
 */
export function resumoDaResposta(corpo: unknown): ResumoDaResposta {
  const o = obj(corpo);
  const codigos: Record<string, string> = {};
  for (const [k, v] of Object.entries(o)) {
    if (Object.keys(codigos).length >= 10) break;
    // `nId`/`nQtde`: o lote de faturamento dos contratos (`nIdLoteFat`, `nQtdeFat`, 08/12/2026).
    if (!/^(codigo_|nCod|cCodInt|cNum|nId|nQtde)/.test(k) || /status/i.test(k)) continue;
    const t = texto(v);
    if (t) codigos[k] = t.slice(0, 60);
  }
  return {
    codigoStatus: texto(o.codigo_status ?? o.cCodStatus),
    // `cDesStatus` (sem o "c" de "Desc"): é o do boleto (financas/contareceberboleto)
    // e o do lote dos contratos (documentação, 08/12/2026).
    descricaoStatus: texto(o.descricao_status ?? o.cDescStatus ?? o.cDesStatus)?.slice(0, 300) ?? null,
    codigos,
  };
}

/** A resposta veio sem erro, mas com um status de recusa (código diferente de "0"). */
export function respostaRecusada(r: ResumoDaResposta): boolean {
  return r.codigoStatus !== null && r.codigoStatus !== "0";
}

// ─── O resultado, para a tela e a auditoria ─────────────────────────────────

export type ResultadoDaGravacao<R> =
  | {
      ok: true;
      /** `gravado`: o Omie criou ou mudou agora; `ja_existia`: o mesmo código já estava lá (repetição). */
      resultado: "gravado" | "ja_existia";
      mensagem: string;
      codigoDeIntegracao: string | null;
      /** O registro relido no Omie e gravado no espelho; `null` se a releitura falhou. */
      registro: R | null;
      /** A releitura não deu: o espelho fica para a próxima leitura, e a tela avisa. */
      aviso: string | null;
    }
  | { ok: false; motivo: "permissao" | "foco" | "conta" | "codigo" | "conferencia" | FalhaTraduzida["tipo"]; erro: string };

/** A frase de sucesso: o que o Omie disse, ou a padrão. */
export function mensagemDeSucesso(resultado: "gravado" | "ja_existia", r: ResumoDaResposta | null): string {
  if (resultado === "ja_existia") return "Já estava gravado no Omie (o mesmo pedido chegou antes) — nada foi duplicado.";
  return r?.descricaoStatus ? `Gravado no Omie: ${r.descricaoStatus}` : "Gravado no Omie.";
}

export const AVISO_SEM_RELEITURA = "Gravado no Omie, mas a releitura não respondeu: a tela mostra o registro novo depois da próxima leitura.";
