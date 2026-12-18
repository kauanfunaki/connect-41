// Uma empresa por vez no BPO (15/10/2026) — a regra, sem banco nem cookie.
//
// Pedido do dono (estudo de 13/10, confirmado em 15/10): o BPO tinha medo de
// lançar na empresa errada. Como na "base" do Omie, a pessoa escolhe uma
// empresa ("Trabalhar nesta empresa", na ficha) e as telas do BPO mostram e
// gravam só dela, até trocar ou sair.
//
// - O foco cobre a **matriz e as filiais juntas** (decisão do dono: a BLD é
//   uma base só no Omie, com 21 filiais). O grupo é a matriz da empresa
//   escolhida e todas as filiais dessa matriz.
// - A escolha mora num cookie do navegador (decisão do dono: ninguém no BPO
//   precisa de duas empresas abertas ao mesmo tempo) — sem tabela. O cookie
//   leva o escritório e a pessoa, e só vale para os dois; a empresa é
//   conferida no banco a cada leitura (`focoServidor.ts`).
// - Foco só tira, nunca dá: ele filtra as telas e recusa gravação fora dele,
//   mas não abre empresa nem tela que a pessoa já não pudesse abrir.

import { getModuleDef } from "@/lib/module-catalog";

export const COOKIE_DO_FOCO = "c41_foco";

/** Um mês, como a memória do escritório e do setor (`components/shell/contexto.ts`). */
export const VALIDADE_DO_FOCO_EM_SEGUNDOS = 60 * 60 * 24 * 30;

/**
 * As telas que seguem o foco: as que lançam dinheiro e as de leitura da
 * família da DRE e do Fluxo de caixa. A faixa do topo só aparece nelas — numa
 * tela que não segue o foco ela diria uma coisa que a tela não faz.
 */
export const TELAS_DO_FOCO = [
  "/lancamentos",
  "/pagar",
  "/receber",
  "/conciliacao",
  "/pro-frotas",
  "/fornecedores-e-sacados",
  "/cobranca",
  "/emitir-nfse",
  "/fluxo-de-caixa",
  "/tabela-dinamica",
  "/dre",
  "/dre/economica",
  "/dre/analises",
  "/dre/orcamento",
  // A faixa é o único lugar de escolher a empresa (05/11/2026, pedido do
  // Victor): as outras telas que mostram uma empresa por vez entram também.
  "/sped-fiscal/classificacao",
  "/sped-fiscal/apuracao",
  "/sped-fiscal/fechamento",
  "/sped-fiscal/gerar",
  // O Fiscal inteiro segue a faixa (06/12/2026, MEL-1132, "O Fiscal mais
  // Connect", seção 6, alternativa A): as telas do motor deixam de pedir a
  // raiz do CNPJ e o estabelecimento, que saem da empresa em foco. Cada tela
  // do motor entra pelo endereço dela — com só `/sped-fiscal/motor`, trocar de
  // empresa na Apuração levaria ao Progresso. As Configurações do motor ficam
  // fora (`TELAS_FORA_DA_FAIXA`).
  "/sped-fiscal/motor",
  "/sped-fiscal/motor/classificacao",
  "/sped-fiscal/motor/icms-ipi",
  "/sped-fiscal/motor/contribuicoes",
  "/sped-fiscal/motor/documentos",
  "/sped-fiscal/motor/entregas",
  "/sped-fiscal/motor/operacao",
  "/sped-fiscal/enviar",
  "/sped-fiscal/executar",
  "/sped-fiscal/nfse",
  "/sped-fiscal/cobertura",
  "/sped-fiscal/regras",
  "/sped-fiscal/dcip-dime",
  "/sped-fiscal/questoes",
  "/sped-contabil",
  // 18/12/2026: o razão próprio do Contábil (MEL-894, FUN-893).
  "/contabil/lancamentos",
  "/contabil/razao",
  "/documentos-fiscais",
  "/aprovacoes",
  "/comunicacao",
  // 07/12/2026 (Notion 07/12, ponto 11): as telas do BPO que liam a empresa em
  // foco sem estar aqui abriam sem a faixa, e o vazio delas mandava escolher
  // "na faixa acima", que não existia. Desde então a regra é a do guarda
  // `telasDoFoco.test.ts`: página que escolhe a empresa com `comFoco` ou passa
  // o foco à `FiltroDaEmpresa` está nesta lista, senão o teste cai.
  "/estoque-do-omie",
  // A Produção do cliente (08/12/2026, FUN-1227): uma empresa por vez, como o Estoque.
  "/producao",
  "/notas-emitidas",
  "/pedidos-de-venda",
  // Os Contratos de serviço do cliente (08/12/2026, FUN-1262): uma empresa por vez.
  "/contratos-de-servico",
  "/pedidos-de-compra",
  // As Notas a receber (08/12/2026, módulo 5 do plano do BPO): uma empresa por vez.
  "/notas-a-receber",
  "/previa-de-fechamento",
  // DP 2 (11/11/2026): as telas de uma empresa, uma a uma. `/dp` inteiro não
  // pode entrar — a regra casa pelo começo do endereço, e o painel e os
  // cadastros do escritório (tabelas, rubricas, convenções) passariam a seguir
  // a faixa.
  "/dp/competencia",
  "/dp/colaboradores",
  "/dp/ferias",
  "/dp/decimo-terceiro",
  "/dp/rescisoes",
  "/dp/configuracao",
  "/dp/esocial",
  "/dp/indicadores",
  // Jornada e Desenvolvimento do DP (15/12/2026, pedido do Victor): as listas
  // já começavam pela empresa em foco (X13), mas a faixa não aparecia e não
  // dava para trocar a empresa ali. As páginas de dentro (o ciclo, o
  // treinamento, a turma) seguem a mesma faixa; trocar volta para a lista.
  "/horas-extras",
  "/escalas",
  "/treinamentos",
  "/avaliacoes",
  // Contábil Core (01/12/2026): uma empresa por vez, escolhida na faixa, como o SPED do Contábil.
  // Balancete e razão da Domínio (18/12/2026, FUN-1463): uma empresa por vez.
  "/balancete-razao",
  "/contabil-core",
  // O Imobilizado do Contábil (18/12/2026, FUN-1469): uma empresa por vez.
  "/imobilizado",
  // A Distribuição de lucros do Contábil (18/12/2026, FUN-1470): uma empresa por vez.
  "/distribuicao-de-lucros",
  // A Conciliação de contas do Contábil (18/12/2026, FUN-1471): uma empresa por vez.
  "/conciliacao-de-contas",
] as const;

/**
 * Os setores donos das telas do foco (29/10/2026): só neles a chave
 * "Trabalhar numa empresa por vez" de Configurações › Setores faz efeito —
 * ligar num setor cujas telas não filtram pela empresa só mostraria a faixa.
 */
export function setoresDoFoco(): Set<string> {
  const setores = new Set<string>();
  for (const code of MODULOS_DO_FOCO) {
    const setor = getModuleDef(code)?.sectorCode;
    if (setor) setores.add(setor);
  }
  return setores;
}

/** A chave do setor: nulo (nunca mexida) é ligado, o de antes da chave. */
export function focoLigadoNoSetor(companyFocus: boolean | null | undefined): boolean {
  return companyFocus !== false;
}

/** Os módulos dessas telas: quem vê o setor de um deles pode trabalhar numa empresa por vez. */
export const MODULOS_DO_FOCO: ReadonlySet<string> = new Set([
  "bpo_lancamentos",
  "bpo_contas_pagar",
  "bpo_contas_receber",
  "bpo_conciliacao",
  "bpo_pro_frotas",
  "bpo_cadastros",
  "bpo_cobranca",
  "bpo_emitir_nfse",
  // 03/12/2026 (FUN-1001): o Estoque do Omie também é uma empresa por vez.
  "bpo_estoque_omie",
  "bpo_producao",
  // 07/12/2026 (Notion 07/12, ponto 11): as consultas do Omie e a Prévia de
  // fechamento, que já escolhiam a empresa pela faixa.
  "bpo_notas_emitidas",
  "bpo_pedidos_venda",
  "bpo_contratos",
  "bpo_pedidos_compra",
  "bpo_notas_a_receber",
  "bpo_previa_fechamento",
  "bpo_fluxo_caixa",
  "bpo_tabela_dinamica",
  "bpo_dre",
  "dre_economica",
  "dre_analises",
  "dre_orcamento",
  "bpo_aprovacoes",
  "bpo_comunicacao",
  // 05/11/2026: o SPED Fiscal, o do Contábil, os Documentos fiscais e os
  // Colaboradores de clientes também seguem a faixa.
  "fiscal_classificacao",
  "fiscal_icms_ipi",
  "fiscal_contribuicoes",
  "fiscal_fechamento",
  "fiscal_operacao",
  "contabil_sped",
  // 18/12/2026: o razão próprio (lançamentos e razão) é por empresa.
  "contabil_lancamentos",
  "contabil_razao",
  "fiscal_documentos",
  // 11/11/2026: as telas de empresa do DP 2.
  "dp2_competencia",
  "dp2_colaboradores",
  "dp2_ferias",
  "dp2_decimo",
  "dp2_rescisoes",
  "dp2_configuracao",
  "dp2_esocial",
  // 15/12/2026: Jornada (horas extras, escalas) e Desenvolvimento (treinamentos, avaliações).
  "dp_horas_extras",
  "dp_escalas",
  "dp_treinamentos",
  "dp_avaliacoes",
  // 01/12/2026: o Contábil Core também segue a faixa.
  // 18/12/2026 (FUN-1463): o Balancete e razão também.
  "contabil_balancete",
  "contabil_core",
  "contabil_imobilizado",
  "contabil_lucros",
  "contabil_conciliacao_contas",
]);

/**
 * Endereços dentro de uma tela do foco que não seguem a faixa (06/12/2026):
 * as Configurações do motor mostram a raiz do CNPJ inteira, com as empresas
 * que o motor tem e as que faltam. É lá que se resolve a empresa que não está
 * no motor, então ela continua escolhendo a raiz, sem a faixa.
 */
export const TELAS_FORA_DA_FAIXA = ["/sped-fiscal/motor/configuracoes"] as const;

/**
 * A tela do foco em que o endereço está — a raiz dela, sem o resto do
 * caminho (`/cobranca/abc` → `/cobranca`) —, ou `null` fora delas.
 */
export function telaDoFoco(caminho: string): string | null {
  if (TELAS_FORA_DA_FAIXA.some((fora) => caminho === fora || caminho.startsWith(`${fora}/`))) return null;
  let achada: string | null = null;
  for (const tela of TELAS_DO_FOCO) {
    const dentro = caminho === tela || caminho.startsWith(`${tela}/`);
    if (dentro && (achada === null || tela.length > achada.length)) achada = tela;
  }
  return achada;
}

// ─── O cookie ───────────────────────────────────────────────────────────────

export type CookieDoFoco = { tenantId: string; userId: string; companyId: string };

// Os ids do Connect são UUID; o ponto separa as três partes e não aparece neles.
const PARTE = /^[A-Za-z0-9_-]{1,191}$/;

export function valorDoCookieDoFoco(c: CookieDoFoco): string {
  return `${c.tenantId}.${c.userId}.${c.companyId}`;
}

/** O cookie lido, ou `null` quando falta ou veio mexido. */
export function lerCookieDoFoco(bruto: string | null | undefined): CookieDoFoco | null {
  if (!bruto) return null;
  const partes = bruto.split(".");
  if (partes.length !== 3 || !partes.every((p) => PARTE.test(p))) return null;
  const [tenantId, userId, companyId] = partes as [string, string, string];
  return { tenantId, userId, companyId };
}

/**
 * A empresa do cookie, se ele for deste escritório e desta pessoa. O de outro
 * escritório (quem troca de escritório) e o de outra pessoa (computador
 * dividido) não valem — e não são apagados: só deixam de mandar.
 */
export function empresaDoCookie(c: CookieDoFoco | null, sessao: { tenantId: string; userId: string }): string | null {
  if (!c || !sessao.tenantId || !sessao.userId) return null;
  return c.tenantId === sessao.tenantId && c.userId === sessao.userId ? c.companyId : null;
}

// ─── A empresa em foco ──────────────────────────────────────────────────────

/** Só empresa em atividade entra em foco: ativa ou prospecto, a régua de Contas a pagar. */
export const SITUACOES_DO_FOCO = ["ACTIVE", "PROSPECT"] as const;

export function situacaoAceitaNoFoco(status: string): boolean {
  return (SITUACOES_DO_FOCO as readonly string[]).includes(status);
}

/** A matriz da base: a matriz da filial, ou a própria empresa. */
export function matrizDoFoco(empresa: { id: string; parentCompanyId: string | null }): string {
  return empresa.parentCompanyId ?? empresa.id;
}

export type EmpresaEmFoco = {
  /** A empresa escolhida — a que a faixa mostra e em que as telas abrem. */
  companyId: string;
  nome: string;
  logoUrl: string | null;
  /** A matriz da base (a própria empresa, quando não é filial). */
  matrizId: string;
  /** A matriz e todas as filiais dela, com a escolhida. */
  grupo: string[];
  /**
   * O CNPJ, o código da Domínio e a UF da escolhida (06/12/2026): as telas do
   * motor tiram a raiz do CNPJ, e a faixa mostra o código e a UF no rótulo.
   * Opcionais: só a leitura do servidor (`focoServidor.ts`) os preenche.
   */
  cnpj?: string | null;
  codigo?: string | null;
  uf?: string | null;
};

/**
 * O nome da empresa na faixa "Trabalhando em" e na lista dela (06/12/2026,
 * MEL-1132): "14 · Transportes Horizonte · SP · Matriz", como o SPED
 * Generator chamava as empresas. O código é o da Domínio, da ficha; sem
 * código, sai o número; sem UF, sai a UF. Matriz é a empresa sem matriz acima
 * dela. `comTipo: false` deixa o "Matriz/Filial" de fora, onde a tela já o
 * mostra num selo.
 */
export function rotuloDaEmpresaNaFaixa(
  empresa: { nome: string; codigo?: string | null; uf?: string | null; matriz: boolean },
  { comTipo = true }: { comTipo?: boolean } = {}
): string {
  const codigo = empresa.codigo?.trim();
  const uf = empresa.uf?.trim().toUpperCase();
  return [codigo, empresa.nome.trim(), uf, comTipo ? (empresa.matriz ? "Matriz" : "Filial") : null].filter(Boolean).join(" · ");
}

/** A empresa está no foco. Sem foco, tudo está. */
export function dentroDoFoco(foco: Pick<EmpresaEmFoco, "grupo"> | null, companyId: string): boolean {
  return foco === null || foco.grupo.includes(companyId);
}

function filiais(n: number): string {
  return n === 1 ? "1 filial" : `${n} filiais`;
}

/**
 * O resto da base, em frase: "com 21 filiais" (a escolhida é a matriz), "com
 * a matriz e 20 filiais" (é uma filial), ou `null` para empresa sozinha.
 */
export function alcanceDoFoco(foco: Pick<EmpresaEmFoco, "companyId" | "matrizId" | "grupo">): string | null {
  const outras = foco.grupo.filter((id) => id !== foco.companyId).length;
  if (outras === 0) return null;
  if (foco.companyId === foco.matrizId) return `com ${filiais(outras)}`;
  return outras === 1 ? "com a matriz" : `com a matriz e ${filiais(outras - 1)}`;
}

/** "BLD MOGI (com a matriz e 20 filiais)", ou só o nome. */
export function descricaoDoFoco(foco: EmpresaEmFoco): string {
  const alcance = alcanceDoFoco(foco);
  return alcance ? `${foco.nome} (${alcance})` : foco.nome;
}

/**
 * O que fazer para trabalhar em outra empresa, com os nomes da faixa de hoje
 * (`FaixaDoFoco`): o “+” e “Todas as empresas”. “Trocar empresa” e “Sair” eram
 * os botões até as abas da faixa (BUG-1401).
 */
export const COMO_TROCAR_DE_EMPRESA = "abra a empresa na faixa do topo, pelo “+”, ou clique em “Todas as empresas”.";

/**
 * Por que a gravação é recusada, ou `null` quando pode gravar: sem foco, ou
 * com todas as empresas da gravação dentro dele. É a regra que toda action
 * de dinheiro das telas do foco aplica, por `recusaDoFoco`.
 */
export function motivoForaDoFoco(
  foco: EmpresaEmFoco | null,
  companyIds: readonly string[],
  /** `exportar` (21/10/2026): a mesma trava, na exportação — nada é gravado, nada sai. */
  oQue: "gravar" | "exportar" = "gravar"
): string | null {
  if (companyIds.every((id) => dentroDoFoco(foco, id))) return null;
  const onde = descricaoDoFoco(foco!);
  if (oQue === "exportar") {
    return `Nada foi exportado: você está trabalhando só em ${onde}, e isto é de outra empresa. Para exportar dela, ${COMO_TROCAR_DE_EMPRESA}`;
  }
  return `Nada foi gravado: você está trabalhando só em ${onde}, e isto é de outra empresa. Para gravar nela, ${COMO_TROCAR_DE_EMPRESA}`;
}
