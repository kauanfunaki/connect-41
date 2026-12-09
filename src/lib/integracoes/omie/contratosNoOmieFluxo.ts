// Contratos de Serviço gravando no Omie — o fluxo de cada ação (08/12/2026,
// FUN-1262, módulo 8 do plano do BPO, MEL-1150). As regras puras estão em
// ./contratos.ts; a gravação, na base (./gravacaoServidor.ts); o banco do
// Connect entra por `DadosDosContratos` (a de verdade em ./contratosServidor.ts;
// nos testes, uma de memória).
//
// Como as contas (./contasNoOmieFluxo.ts), cada ação tem a **prévia** (o que
// muda no Omie, campo a campo) e a **gravação**, que refaz tudo com o que está
// no banco agora, confere a versão da prévia e passa pela base: porta,
// conferência, gravação, releitura (o ConsultarContrato) e auditoria.
//
// - **Incluir** leva o código de integração do Connect (`cCodIntCtr`, 20
//   caracteres, o tamanho do campo): confirmar duas vezes a mesma prévia não
//   cria dois contratos — o Omie responde "já cadastrado" e a base relê pelo
//   código. O cliente é achado no Omie pelo CNPJ/CPF, na hora de gravar.
// - **Alterar**, **ativar**, **suspender** e **reativar** vão pelo `nCodCtr`;
//   a versão da prévia é a do espelho, e a segunda aba é recusada.
// - **Faturar agora** e o **lote do mês** emitem a NFS-e: ficam atrás de
//   `FATURAR_CONTRATOS_NO_OMIE` (decisão C5). O faturar confere antes, no
//   ObterContratos (etapa 20, "a faturar até hoje"), que o contrato está lá —
//   o FaturarContrato não tem código de integração, e é a conferência que
//   impede faturar duas vezes no mês.

import { createHash } from "node:crypto";
import type { AuthContext } from "@/lib/auth/context";
import { recusaDoFoco } from "@/lib/empresas/focoServidor";
import { chamarOmieNaFila } from "./fila";
import {
  ACOES_DE_SITUACAO,
  chaveDoContrato,
  contratoDaConsulta,
  contratosDaEtapa,
  linhaDoContrato,
  MODULO_CONTRATOS_OMIE,
  PAUSA_DO_FATURAMENTO,
  paramDoContrato,
  previaDaAlteracaoDoContrato,
  previaDaInclusaoDoContrato,
  previaDaSituacao,
  previaDoFaturamento,
  previaDoLote,
  ROTULO_DA_SITUACAO,
  situacaoDoContrato,
  validadoDoLido,
  validarContrato,
  valoresDoContrato,
  FREQUENCIAS_PADRAO,
  proximoFaturamento,
  type AcaoDeSituacao,
  type ContratoDoOmie,
  type FormularioDoContrato,
  type NomesDoContrato,
} from "./contratos";
import { codigoDaContraparteNoOmie, semComoAcharNoOmie } from "./contasNoOmieFluxo";
import type { CadastroComOmie, ContraparteParaOOmie, GravacaoParaATela, PreviaParaATela } from "./contasNoOmieFluxo";
import { codigoValido, ehRedundanteNoOmie, PREFIXO_DO_CODIGO, traduzirFalhaDoOmie } from "./gravacao";
import { acessoDoModulo, gravarNoOmie, novoCodigoDeIntegracao, type ChamadaAoOmie } from "./gravacaoServidor";
import { recusaDaGravacao } from "./permissaoDeGravacao";
import { contaDaEmpresa } from "./emissaoServidor";
import { ehPaginaVazia } from "./emissao";
import type { CredencialOmie } from "./cliente";

export type { GravacaoParaATela, PreviaParaATela };

// ─── O banco do Connect, por interface ──────────────────────────────────────

/** O contrato no espelho, com o que a tela e a prévia precisam. */
export type ContratoNoConnect = {
  companyId: string;
  empresaNome: string;
  contrato: ContratoDoOmie;
  cliente: string;
  clienteDocumento: string | null;
  frequenciaRotulo: string;
  faturadoNoMes: string | null;
};

/** Os cadastros do Connect pelo código do Omie, para a prévia mostrar nomes. */
export type NomesPorCodigo = {
  categorias: Map<string, string>;
  projetos: Map<string, string>;
  centros: Map<string, string>;
  contas: Map<string, string>;
};

export type DadosDosContratos = {
  empresa(tenantId: string, companyId: string): Promise<{ nome: string } | null>;
  contrato(tenantId: string, companyId: string, contratoId: string): Promise<ContratoNoConnect | null>;
  cadastros(
    tenantId: string,
    companyId: string,
    q: { categoriaId?: string | null; projetoId?: string | null; centroIds?: string[] }
  ): Promise<{ categoria: CadastroComOmie | null; projeto: CadastroComOmie | null; centros: Map<string, CadastroComOmie> }>;
  contaCorrente(tenantId: string, companyId: string, bankAccountId: string): Promise<{ nome: string; omieAccountId: string | null } | null>;
  contraparte(tenantId: string, companyId: string, id: string): Promise<ContraparteParaOOmie | null>;
  nomesPorCodigo(tenantId: string, companyId: string): Promise<NomesPorCodigo>;
  /** O contrato relido no espelho. `cliente` na inclusão (o nome do Connect); na alteração, fica o que estava. */
  espelharContrato(p: { tenantId: string; companyId: string; contrato: ContratoDoOmie; cliente?: { nome: string; documento: string | null } | null }): Promise<void>;
  /** Os contratos que o Omie disse faturados no mês. */
  marcarFaturados(p: { tenantId: string; companyId: string; ids: string[]; mes: string }): Promise<void>;
};

export type DependenciasDosContratos = {
  dados: DadosDosContratos;
  /** Hoje em São Paulo ("AAAA-MM-DD"). */
  hojeKey: string;
  /** "Faturar agora" e o lote abertos: `FATURAR_CONTRATOS_NO_OMIE`, ou o Omie simulado no localhost. */
  faturarLigado: boolean;
  /** Só para teste: o Omie de mentira. */
  fetch?: typeof fetch;
};

// ─── Peças comuns ───────────────────────────────────────────────────────────

const filas = new Map<string, Promise<unknown>>();

/** Uma gravação por contrato de cada vez, neste servidor (como `umaPorTitulo` das contas). */
function umaPorContrato<T>(chave: string, tarefa: () => Promise<T>): Promise<T> {
  const anterior = filas.get(chave) ?? Promise.resolve();
  const atual = anterior.catch(() => undefined).then(tarefa);
  const cauda = atual.catch(() => undefined);
  filas.set(chave, cauda);
  void cauda.then(() => {
    if (filas.get(chave) === cauda) filas.delete(chave);
  });
  return atual;
}

/** A versão do contrato no espelho: muda quando a leitura ou outra gravação o muda. */
export function versaoDoContrato(c: ContratoNoConnect): string {
  return createHash("sha256").update(JSON.stringify({ c: c.contrato, f: c.faturadoNoMes })).digest("hex").slice(0, 24);
}

const ALFABETO = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** Um código de integração que sai de um texto: o mesmo texto, o mesmo código. */
export function codigoDoTexto(t: string): string {
  const h = createHash("sha256").update(t).digest();
  let s = PREFIXO_DO_CODIGO;
  for (let i = 0; i < 17; i++) s += ALFABETO[h[i]! % 32];
  return s;
}

async function porta(ctx: AuthContext, companyId: string): Promise<string | null> {
  if (!ctx.tenantId || !ctx.userId) return "Não autenticado.";
  const p = await acessoDoModulo(ctx, MODULO_CONTRATOS_OMIE);
  if (!p.acesso.gravar) return recusaDaGravacao("gravar", p.ligado, p.nome);
  return recusaDoFoco(ctx, [companyId]);
}

const consultar = (chave: { id?: string | null; codigoDeIntegracao?: string | null }): ChamadaAoOmie => ({
  modulo: "servicos/contrato",
  metodo: "ConsultarContrato",
  param: chaveDoContrato(chave),
});

const RELEITURA_ILEGIVEL = "O Omie respondeu a releitura do contrato num formato que o Connect não reconhece.";
const MUDOU = "Este contrato mudou desde a prévia (outra aba, outra pessoa ou a leitura do Omie). Nada foi gravado: abra a prévia de novo.";

function resultado(r: Awaited<ReturnType<typeof gravarNoOmie>>): GravacaoParaATela {
  return r.ok ? { ok: true, mensagem: r.mensagem, aviso: r.aviso } : { ok: false, erro: r.erro };
}

const semCodigo = (o: string, nome: string) =>
  `${o} ${nome} não tem o código do Omie: ela existe só no Connect. Escolha uma que veio do Omie, ou use "Ler agora" depois de cadastrá-la lá.`;

const dataBr = (key: string) => key.split("-").reverse().join("/");

/** Os cadastros do formulário, conferidos: cada um precisa do código do Omie. */
async function cadastrosDoFormulario(deps: DependenciasDosContratos, ctx: AuthContext, f: FormularioDoContrato) {
  const cad = await deps.dados.cadastros(ctx.tenantId, f.companyId, { categoriaId: f.categoriaId, projetoId: f.projetoId, centroIds: f.centroId ? [f.centroId] : [] });
  if (!cad.categoria) return { ok: false as const, erro: "Escolha a categoria: o Omie fatura o contrato numa categoria de receita." };
  if (!cad.categoria.omieCode) return { ok: false as const, erro: semCodigo("A categoria", cad.categoria.nome) };
  if (f.projetoId && !cad.projeto) return { ok: false as const, erro: "Projeto não encontrado nesta empresa." };
  if (cad.projeto && !cad.projeto.omieCode) return { ok: false as const, erro: semCodigo("O projeto", cad.projeto.nome) };
  const centro = f.centroId ? (cad.centros.get(f.centroId) ?? null) : null;
  if (f.centroId && !centro) return { ok: false as const, erro: "Departamento não encontrado nesta empresa." };
  if (centro && !centro.omieCode) return { ok: false as const, erro: semCodigo("O departamento", centro.nome) };
  let conta: { nome: string; omieAccountId: string } | null = null;
  if (f.contaBancariaId) {
    const c = await deps.dados.contaCorrente(ctx.tenantId, f.companyId, f.contaBancariaId);
    if (!c) return { ok: false as const, erro: "Conta bancária não encontrada nesta empresa." };
    if (!c.omieAccountId) return { ok: false as const, erro: `A conta ${c.nome} não está ligada a uma conta corrente do Omie. Use "Ler agora" para ligar as contas, ou deixe sem.` };
    conta = { nome: c.nome, omieAccountId: c.omieAccountId };
  }
  return { ok: true as const, categoria: cad.categoria as CadastroComOmie & { omieCode: string }, projeto: cad.projeto, centro, conta };
}

// ─── Incluir ────────────────────────────────────────────────────────────────

async function montarInclusao(deps: DependenciasDosContratos, ctx: AuthContext, f: FormularioDoContrato, codigoDaPrevia: string | null) {
  const empresa = await deps.dados.empresa(ctx.tenantId, f.companyId);
  if (!empresa) return { ok: false as const, erro: "Empresa não encontrada." };
  const contraparte = f.contraparteId ? await deps.dados.contraparte(ctx.tenantId, f.companyId, f.contraparteId) : null;
  if (!contraparte) return { ok: false as const, erro: "Escolha o cliente do contrato." };
  if (semComoAcharNoOmie(contraparte)) return { ok: false as const, erro: `${contraparte.nome} está sem CNPJ ou CPF: é por ele que o Connect acha o cliente no Omie.` };
  const v = validarContrato(f);
  if (!v.ok) return v;
  const cad = await cadastrosDoFormulario(deps, ctx, f);
  if (!cad.ok) return cad;
  if (codigoDaPrevia !== null && !codigoValido(codigoDaPrevia)) return { ok: false as const, erro: "O pedido veio sem o código da prévia. Abra a prévia de novo antes de confirmar." };
  const codigo = codigoDaPrevia ?? novoCodigoDeIntegracao();
  const nomes: NomesDoContrato = {
    cliente: contraparte.nome,
    categoria: cad.categoria.nome,
    projeto: cad.projeto?.nome ?? null,
    departamento: cad.centro?.nome ?? null,
    contaCorrente: cad.conta?.nome ?? null,
    frequencia: FREQUENCIAS_PADRAO[v.dados.frequencia] ?? `Tipo ${v.dados.frequencia}`,
  };
  const param = paramDoContrato({ tipo: "incluir", codigoDeIntegracao: codigo }, v.dados, {
    // Achado no Omie na hora de gravar, depois da porta (`conferirAntes`).
    clienteCodigo: null,
    categoria: cad.categoria.omieCode,
    projeto: cad.projeto?.omieCode ?? null,
    departamento: cad.centro?.omieCode ?? null,
    contaCorrente: cad.conta?.omieAccountId ?? null,
  });
  const previa = previaDaInclusaoDoContrato({ codigoDeIntegracao: codigo, dados: v.dados, nomes });
  return { ok: true as const, empresa, contraparte, codigo, param, previa };
}

export async function prepararInclusaoDoContrato(deps: DependenciasDosContratos, ctx: AuthContext, f: FormularioDoContrato): Promise<PreviaParaATela> {
  const recusa = await porta(ctx, f.companyId);
  if (recusa) return { ok: false, erro: recusa };
  const m = await montarInclusao(deps, ctx, f, null);
  if (!m.ok) return m;
  return { ok: true, empresa: m.empresa.nome, previas: [m.previa], versao: "", codigos: [m.codigo] };
}

export async function incluirContratoNoOmie(deps: DependenciasDosContratos, ctx: AuthContext, f: FormularioDoContrato, codigo: string): Promise<GravacaoParaATela> {
  return umaPorContrato(`incluir:${codigo}`, async () => {
    const m = await montarInclusao(deps, ctx, f, codigo);
    if (!m.ok) return m;
    const cab = m.param.cabecalho as Record<string, unknown>;
    const r = await gravarNoOmie({
      ctx,
      companyId: f.companyId,
      moduloDoConnect: MODULO_CONTRATOS_OMIE,
      nivel: "gravar",
      acao: m.previa.acao,
      mudancas: m.previa.mudancas,
      codigoDeIntegracao: m.codigo,
      entidade: { tipo: "OmieServiceContract", id: m.codigo },
      gravacao: { modulo: "servicos/contrato", metodo: "IncluirContrato", param: m.param },
      // O código do cliente no Omie, depois da porta e antes de gravar.
      conferirAntes: async (cred) => {
        const achado = await codigoDaContraparteNoOmie(cred, m.contraparte, deps.fetch);
        if (!achado) return `${m.contraparte.nome} não está cadastrado no Omie desta empresa (procurado pelo CNPJ/CPF). Cadastre lá e tente de novo; nada foi gravado.`;
        cab.nCodCli = /^\d+$/.test(achado) ? Number(achado) : achado;
        return null;
      },
      releitura: (r) => consultar(r?.codigos.nCodCtr ? { id: r.codigos.nCodCtr } : { codigoDeIntegracao: m.codigo }),
      aoReler: async (corpo) => {
        const contrato = contratoDaConsulta(corpo);
        if (!contrato) throw new Error(RELEITURA_ILEGIVEL);
        await deps.dados.espelharContrato({ tenantId: ctx.tenantId, companyId: f.companyId, contrato, cliente: { nome: m.contraparte.nome, documento: m.contraparte.documento } });
        return contrato.id;
      },
      opcoes: { fetch: deps.fetch },
    });
    return resultado(r);
  });
}

// ─── Alterar ────────────────────────────────────────────────────────────────

async function contratoQueGrava(deps: DependenciasDosContratos, ctx: AuthContext, companyId: string, contratoId: string | null | undefined) {
  if (!contratoId || !/^\d{1,20}$/.test(contratoId)) return { ok: false as const, erro: "Contrato não encontrado." };
  const c = await deps.dados.contrato(ctx.tenantId, companyId, contratoId);
  if (!c) return { ok: false as const, erro: "Contrato não encontrado nesta empresa. Atualize do Omie e tente de novo." };
  return { ok: true as const, c };
}

async function montarAlteracao(deps: DependenciasDosContratos, ctx: AuthContext, f: FormularioDoContrato) {
  const achado = await contratoQueGrava(deps, ctx, f.companyId, f.contratoId);
  if (!achado.ok) return achado;
  const c = achado.c;
  if (situacaoDoContrato(c.contrato.situacaoCodigo) === "cancelado") return { ok: false as const, erro: "Contrato cancelado não se altera: inclua um novo." };
  const v = validarContrato(f);
  if (!v.ok) return v;
  // Item que existe no Omie e sumiu do formulário: o Omie não o tira pela alteração.
  const mandados = new Set(v.dados.itens.map((i) => i.codigo).filter(Boolean));
  if (c.contrato.itens.some((i) => i.codigo && !mandados.has(i.codigo))) {
    return { ok: false as const, erro: "Para tirar um serviço do contrato, use o Omie (o Connect só altera e acrescenta serviços)." };
  }
  const desconhecido = v.dados.itens.find((i) => i.codigo && !c.contrato.itens.some((x) => x.codigo === i.codigo));
  if (desconhecido) return { ok: false as const, erro: "Um dos serviços não é deste contrato. Abra o contrato de novo." };
  const cad = await cadastrosDoFormulario(deps, ctx, f);
  if (!cad.ok) return cad;
  const porCodigo = await deps.dados.nomesPorCodigo(ctx.tenantId, f.companyId);
  const lido = c.contrato;
  const nomeDe = (mapa: Map<string, string>, codigo: string | null) => (codigo ? (mapa.get(codigo) ?? `código ${codigo} do Omie`) : null);
  const antes = valoresDoContrato(validadoDoLido(lido), {
    cliente: c.cliente,
    categoria: nomeDe(porCodigo.categorias, lido.categoria),
    projeto: nomeDe(porCodigo.projetos, lido.projetoCodigo),
    departamento: lido.departamentos.length > 1 ? lido.departamentos.map((d) => nomeDe(porCodigo.centros, d.codigo)).join(", ") : nomeDe(porCodigo.centros, lido.departamentos[0]?.codigo ?? null),
    contaCorrente: nomeDe(porCodigo.contas, lido.contaCorrente),
    frequencia: c.frequenciaRotulo,
  });
  const nomes: NomesDoContrato = {
    cliente: c.cliente,
    categoria: cad.categoria.nome,
    projeto: cad.projeto?.nome ?? null,
    departamento: cad.centro?.nome ?? null,
    contaCorrente: cad.conta?.nome ?? null,
    frequencia: FREQUENCIAS_PADRAO[v.dados.frequencia] ?? (v.dados.frequencia === lido.frequencia ? c.frequenciaRotulo : `Tipo ${v.dados.frequencia}`),
  };
  const avisos: string[] = [];
  if (lido.departamentos.length > 1) avisos.push("O contrato rateia entre departamentos no Omie; o departamento escolhido passa a valer para o contrato inteiro.");
  if (situacaoDoContrato(lido.situacaoCodigo) === "ativo") avisos.push("O contrato está ativo: o próximo faturamento já sai com o que mudar aqui.");
  const previa = previaDaAlteracaoDoContrato({ codigoDeIntegracao: lido.codigoDeIntegracao ?? "", antes, dados: v.dados, nomes, avisos });
  if (previa.vazia) return { ok: false as const, erro: "Nada muda no Omie: os campos estão como lá." };
  const param = paramDoContrato({ tipo: "alterar", id: lido.id }, v.dados, {
    clienteCodigo: lido.clienteCodigo,
    categoria: cad.categoria.omieCode,
    projeto: cad.projeto?.omieCode ?? null,
    departamento: cad.centro?.omieCode ?? null,
    contaCorrente: cad.conta?.omieAccountId ?? null,
  });
  return { ok: true as const, c, previa, param, versao: versaoDoContrato(c) };
}

export async function prepararAlteracaoDoContrato(deps: DependenciasDosContratos, ctx: AuthContext, f: FormularioDoContrato): Promise<PreviaParaATela> {
  const recusa = await porta(ctx, f.companyId);
  if (recusa) return { ok: false, erro: recusa };
  const m = await montarAlteracao(deps, ctx, f);
  if (!m.ok) return m;
  return { ok: true, empresa: m.c.empresaNome, previas: [m.previa], versao: m.versao, codigos: [] };
}

export async function alterarContratoNoOmie(deps: DependenciasDosContratos, ctx: AuthContext, f: FormularioDoContrato, versao: string): Promise<GravacaoParaATela> {
  return umaPorContrato(`contrato:${f.companyId}:${f.contratoId}`, async () => {
    const m = await montarAlteracao(deps, ctx, f);
    if (!m.ok) return m;
    if (m.versao !== versao) return { ok: false, erro: MUDOU };
    const r = await gravarNoOmie({
      ctx,
      companyId: f.companyId,
      moduloDoConnect: MODULO_CONTRATOS_OMIE,
      nivel: "gravar",
      acao: m.previa.acao,
      mudancas: m.previa.mudancas,
      codigoDeIntegracao: null,
      entidade: { tipo: "OmieServiceContract", id: m.c.contrato.id },
      gravacao: { modulo: "servicos/contrato", metodo: "AlterarContrato", param: m.param },
      releitura: () => consultar({ id: m.c.contrato.id }),
      aoReler: async (corpo) => {
        const contrato = contratoDaConsulta(corpo);
        if (!contrato) throw new Error(RELEITURA_ILEGIVEL);
        await deps.dados.espelharContrato({ tenantId: ctx.tenantId, companyId: f.companyId, contrato });
        return contrato.id;
      },
      opcoes: { fetch: deps.fetch },
    });
    return resultado(r);
  });
}

// ─── Ativar, suspender, reativar ────────────────────────────────────────────

export type PedidoDeSituacao = { companyId: string; contratoId: string; acao: AcaoDeSituacao };

async function montarSituacao(deps: DependenciasDosContratos, ctx: AuthContext, p: PedidoDeSituacao) {
  const a = ACOES_DE_SITUACAO[p.acao];
  if (!a) return { ok: false as const, erro: "Ação desconhecida." };
  const achado = await contratoQueGrava(deps, ctx, p.companyId, p.contratoId);
  if (!achado.ok) return achado;
  const c = achado.c;
  const de = situacaoDoContrato(c.contrato.situacaoCodigo);
  if (!a.de.includes(de)) return { ok: false as const, erro: `O contrato está ${ROTULO_DA_SITUACAO[de].toLowerCase()}: "${a.rotulo}" não vale para ele.` };
  const comoAtivo = { ...c.contrato, situacaoCodigo: "10" };
  const proximo = a.para === "ativo" ? proximoFaturamento(comoAtivo, deps.hojeKey, c.faturadoNoMes) : null;
  const previa = previaDaSituacao({
    acao: p.acao,
    codigoDeIntegracao: c.contrato.codigoDeIntegracao ?? "",
    registro: linhaDoContrato({ cliente: c.cliente, numero: c.contrato.numero, valorCentavos: c.contrato.valorMensalCentavos, frequencia: c.frequenciaRotulo }),
    de,
    proximo: proximo ? dataBr(proximo.dataKey) : null,
  });
  return { ok: true as const, c, previa, metodo: a.metodo, versao: versaoDoContrato(c) };
}

export async function prepararSituacaoDoContrato(deps: DependenciasDosContratos, ctx: AuthContext, p: PedidoDeSituacao): Promise<PreviaParaATela> {
  const recusa = await porta(ctx, p.companyId);
  if (recusa) return { ok: false, erro: recusa };
  const m = await montarSituacao(deps, ctx, p);
  if (!m.ok) return m;
  return { ok: true, empresa: m.c.empresaNome, previas: [m.previa], versao: m.versao, codigos: [] };
}

export async function mudarSituacaoNoOmie(deps: DependenciasDosContratos, ctx: AuthContext, p: PedidoDeSituacao, versao: string): Promise<GravacaoParaATela> {
  return umaPorContrato(`contrato:${p.companyId}:${p.contratoId}`, async () => {
    const m = await montarSituacao(deps, ctx, p);
    if (!m.ok) return m;
    if (m.versao !== versao) return { ok: false, erro: MUDOU };
    const r = await gravarNoOmie({
      ctx,
      companyId: p.companyId,
      moduloDoConnect: MODULO_CONTRATOS_OMIE,
      nivel: "gravar",
      acao: m.previa.acao,
      mudancas: m.previa.mudancas,
      codigoDeIntegracao: null,
      entidade: { tipo: "OmieServiceContract", id: m.c.contrato.id },
      gravacao: { modulo: "servicos/contratofat", metodo: m.metodo, param: { nCodCtr: Number(m.c.contrato.id) } },
      releitura: () => consultar({ id: m.c.contrato.id }),
      aoReler: async (corpo) => {
        const contrato = contratoDaConsulta(corpo);
        if (!contrato) throw new Error(RELEITURA_ILEGIVEL);
        await deps.dados.espelharContrato({ tenantId: ctx.tenantId, companyId: p.companyId, contrato });
        return contrato.id;
      },
      opcoes: { fetch: deps.fetch },
    });
    return resultado(r);
  });
}

// ─── Faturar agora ──────────────────────────────────────────────────────────

const mesDe = (key: string) => key.slice(0, 7);

/** Os contratos que o Omie diz "a faturar até hoje" (ObterContratos, etapa 20). */
async function aFaturarNoOmie(cred: CredencialOmie, f?: typeof fetch): Promise<{ ok: true; ids: string[] } | { ok: false; erro: string }> {
  try {
    return { ok: true, ids: contratosDaEtapa(await chamarOmieNaFila(cred, "servicos/contratofat", "ObterContratos", { cEtapa: "20" }, { fetch: f })) };
  } catch (err) {
    // "Não existem registros": nenhum a faturar (NÃO CONFERIDO se a etapa vazia responde assim).
    if (ehPaginaVazia(err)) return { ok: true, ids: [] };
    if (ehRedundanteNoOmie(err)) {
      return { ok: false, erro: "Os contratos a faturar acabaram de ser consultados no Omie (o Omie pede um minuto entre duas consultas iguais). Nada foi gravado: tente de novo em um minuto." };
    }
    return { ok: false, erro: `Não deu para conferir no Omie os contratos a faturar, e nada foi gravado. ${traduzirFalhaDoOmie(err).mensagem}` };
  }
}

export type PedidoDeFaturamento = { companyId: string; contratoId: string };

async function montarFaturamento(deps: DependenciasDosContratos, ctx: AuthContext, p: PedidoDeFaturamento) {
  if (!deps.faturarLigado) return { ok: false as const, erro: PAUSA_DO_FATURAMENTO };
  const achado = await contratoQueGrava(deps, ctx, p.companyId, p.contratoId);
  if (!achado.ok) return achado;
  const c = achado.c;
  if (situacaoDoContrato(c.contrato.situacaoCodigo) !== "ativo") return { ok: false as const, erro: "Só contrato ativo se fatura." };
  const mes = mesDe(deps.hojeKey);
  if (c.faturadoNoMes === mes) return { ok: false as const, erro: "O Omie já faturou este contrato neste mês." };
  const previa = previaDoFaturamento({
    codigoDeIntegracao: "",
    registro: linhaDoContrato({ cliente: c.cliente, numero: c.contrato.numero, valorCentavos: c.contrato.valorMensalCentavos, frequencia: c.frequenciaRotulo }),
    valorCentavos: c.contrato.valorMensalCentavos,
    mes,
  });
  return { ok: true as const, c, previa, mes, versao: versaoDoContrato(c) };
}

export async function prepararFaturamentoDoContrato(deps: DependenciasDosContratos, ctx: AuthContext, p: PedidoDeFaturamento): Promise<PreviaParaATela> {
  const recusa = await porta(ctx, p.companyId);
  if (recusa) return { ok: false, erro: recusa };
  const m = await montarFaturamento(deps, ctx, p);
  if (!m.ok) return m;
  return { ok: true, empresa: m.c.empresaNome, previas: [m.previa], versao: m.versao, codigos: [] };
}

export async function faturarContratoNoOmie(deps: DependenciasDosContratos, ctx: AuthContext, p: PedidoDeFaturamento, versao: string): Promise<GravacaoParaATela> {
  return umaPorContrato(`contrato:${p.companyId}:${p.contratoId}`, async () => {
    const m = await montarFaturamento(deps, ctx, p);
    if (!m.ok) return m;
    if (m.versao !== versao) return { ok: false, erro: MUDOU };
    const r = await gravarNoOmie({
      ctx,
      companyId: p.companyId,
      moduloDoConnect: MODULO_CONTRATOS_OMIE,
      nivel: "gravar",
      acao: m.previa.acao,
      mudancas: m.previa.mudancas,
      // O FaturarContrato não tem código de integração: o que impede faturar
      // duas vezes é a conferência (o contrato tem de estar "a faturar").
      codigoDeIntegracao: null,
      entidade: { tipo: "OmieServiceContract", id: m.c.contrato.id },
      gravacao: { modulo: "servicos/contratofat", metodo: "FaturarContrato", param: { nCodCtr: Number(m.c.contrato.id) } },
      conferirAntes: async (cred) => {
        const r = await aFaturarNoOmie(cred, deps.fetch);
        if (!r.ok) return r.erro;
        if (!r.ids.includes(m.c.contrato.id)) {
          return "O Omie não tem este contrato a faturar até hoje (já faturado no mês, antes do dia do faturamento ou fora da vigência). Nada foi gravado.";
        }
        return null;
      },
      releitura: () => consultar({ id: m.c.contrato.id }),
      aoReler: async (corpo) => {
        const contrato = contratoDaConsulta(corpo);
        if (!contrato) throw new Error(RELEITURA_ILEGIVEL);
        await deps.dados.espelharContrato({ tenantId: ctx.tenantId, companyId: p.companyId, contrato });
        return contrato.id;
      },
      opcoes: { fetch: deps.fetch },
    });
    // Faturou: o mês fica marcado, releitura ou não (a tela não oferece de novo).
    if (r.ok) await deps.dados.marcarFaturados({ tenantId: ctx.tenantId, companyId: p.companyId, ids: [m.c.contrato.id], mes: m.mes }).catch(() => undefined);
    return resultado(r);
  });
}

// ─── O faturamento do mês em lote ───────────────────────────────────────────

export type ResultadoDoLote = { ok: true; mensagem: string; aviso: string | null } | { ok: false; erro: string };

async function montarLote(deps: DependenciasDosContratos, ctx: AuthContext, companyId: string, idsDaPrevia: string[] | null) {
  if (!deps.faturarLigado) return { ok: false as const, erro: PAUSA_DO_FATURAMENTO };
  const empresa = await deps.dados.empresa(ctx.tenantId, companyId);
  if (!empresa) return { ok: false as const, erro: "Empresa não encontrada." };
  let ids = idsDaPrevia;
  if (ids === null) {
    // A prévia pergunta ao Omie o que ele vai faturar (só leitura).
    const c = await contaDaEmpresa(ctx.tenantId, companyId);
    if (!c.ok) return { ok: false as const, erro: c.erro };
    const r = await aFaturarNoOmie(c.conta.cred, deps.fetch);
    if (!r.ok) return r;
    ids = r.ids;
  }
  ids = [...new Set(ids.filter((id) => /^\d{1,20}$/.test(id)))].sort();
  if (ids.length === 0) return { ok: false as const, erro: "O Omie não tem contrato a faturar até hoje nesta empresa." };
  const contratos: { registro: string; valorCentavos: number | null }[] = [];
  for (const id of ids) {
    const c = await deps.dados.contrato(ctx.tenantId, companyId, id);
    contratos.push(
      c
        ? { registro: linhaDoContrato({ cliente: c.cliente, numero: c.contrato.numero, valorCentavos: c.contrato.valorMensalCentavos, frequencia: c.frequenciaRotulo }), valorCentavos: c.contrato.valorMensalCentavos }
        : { registro: `Contrato ${id} do Omie (ainda não lido pelo Connect)`, valorCentavos: null }
    );
  }
  const mes = mesDe(deps.hojeKey);
  // O mesmo lote (empresa, mês e contratos) dá sempre o mesmo código: confirmar duas vezes não fatura duas.
  const codigo = codigoDoTexto(`${companyId}|lote|${mes}|${ids.join(",")}`);
  const previa = previaDoLote({ codigoDeIntegracao: codigo, contratos, mes });
  return { ok: true as const, empresa, ids, codigo, mes, previa };
}

export async function prepararLoteDosContratos(deps: DependenciasDosContratos, ctx: AuthContext, companyId: string): Promise<PreviaParaATela & { ids?: string[] }> {
  const recusa = await porta(ctx, companyId);
  if (recusa) return { ok: false, erro: recusa };
  const m = await montarLote(deps, ctx, companyId, null);
  if (!m.ok) return m;
  // A versão é a lista dos contratos: a confirmação fatura exatamente estes.
  return { ok: true, empresa: m.empresa.nome, previas: [m.previa], versao: m.ids.join(","), codigos: [m.codigo] };
}

export async function faturarLoteNoOmie(deps: DependenciasDosContratos, ctx: AuthContext, companyId: string, versao: string): Promise<ResultadoDoLote> {
  return umaPorContrato(`lote:${companyId}`, async () => {
    const m = await montarLote(deps, ctx, companyId, versao.split(",").filter(Boolean));
    if (!m.ok) return m;
    const r = await gravarNoOmie({
      ctx,
      companyId,
      moduloDoConnect: MODULO_CONTRATOS_OMIE,
      nivel: "gravar",
      acao: m.previa.acao,
      mudancas: m.previa.mudancas,
      codigoDeIntegracao: m.codigo,
      entidade: { tipo: "Company", id: companyId },
      gravacao: { modulo: "servicos/contratolote", metodo: "FaturarLoteContrato", param: { cCodIntLote: m.codigo } },
      // A releitura é a lista dos faturados no mês (etapa 30), outra consulta
      // que a da prévia (etapa 20): o Omie não a recusa como repetida.
      releitura: () => ({ modulo: "servicos/contratofat", metodo: "ObterContratos", param: { cEtapa: "30" } }),
      aoReler: async (corpo) => {
        const ids = contratosDaEtapa(corpo);
        await deps.dados.marcarFaturados({ tenantId: ctx.tenantId, companyId, ids, mes: m.mes });
        return ids.length;
      },
      opcoes: { fetch: deps.fetch },
    });
    if (!r.ok) return { ok: false, erro: r.erro };
    const n = m.ids.length;
    const mensagem =
      r.resultado === "ja_existia"
        ? "Este lote já tinha sido mandado ao Omie (o mesmo pedido chegou antes) — nada foi faturado de novo."
        : `O Omie recebeu o faturamento de ${n === 1 ? "1 contrato" : `${n} contratos`} da empresa ${m.empresa.nome}. As notas saem em segundo plano; a lista se atualiza na próxima leitura.`;
    return { ok: true, mensagem, aviso: r.aviso };
  });
}
