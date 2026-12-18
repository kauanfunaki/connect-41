// A cor por grupo de telas também no Connect da equipe (21/10/2026, pedido
// do Kauan): antes, a cor do setor ativo pintava todas as telas dele — no BPO,
// tudo laranja. Agora cada tela leva a cor do grupo dela, como no portal e no
// Omie: contas a pagar e a receber em azul, as notas em laranja. A cor do setor
// fica só para dizer qual é o setor (a bolinha no menu e a troca de setor).
//
// Os grupos são os do portal (`lib/aparencia/cores.ts`); as cores, as que o
// escritório escolheu em Aparência. Tela fora destes grupos fica na cor
// principal.
//
// 28/10/2026: os grupos viraram as sete **áreas de uso** (opção 1 da página
// "Cores do Connect da equipe", como no Omie). O menu continua por setor; a
// cor de cada item e da tela aberta é a da área. Entraram Pessoas (DP e os
// indicadores de RH), Recrutamento e Escritório (Tech, Gestão, Chamados).

import { MODULE_ROUTES } from "@/lib/module-catalog";
import { ehGrupoDeCor, type GrupoDeCor } from "./cores";

/** O grupo de cada módulo da equipe. O que não está aqui fica na cor principal. */
export const GRUPO_DO_MODULO: Readonly<Record<string, GrupoDeCor>> = {
  // Financeiro: o dinheiro do cliente e o que se lê dele.
  bpo_contas_pagar: "financeiro",
  bpo_contas_receber: "financeiro",
  bpo_lancamentos: "financeiro",
  bpo_fluxo_caixa: "financeiro",
  bpo_tabela_dinamica: "financeiro",
  bpo_conciliacao: "financeiro",
  bpo_pro_frotas: "financeiro",
  bpo_cadastros: "financeiro",
  bpo_cobranca: "financeiro",
  bpo_painel_carteira: "financeiro",
  bpo_dre: "financeiro",
  // A Prévia de fechamento (05/12/2026, MIG-1084): o fechamento do mês do BPO.
  // Na cor do financeiro, ela abre o menu do BPO sem puxar a Emitir NFS-e para o alto.
  bpo_previa_fechamento: "financeiro",
  dre_economica: "financeiro",
  dre_analises: "financeiro",
  dre_orcamento: "financeiro",
  // Compras e estoque (06/12/2026, MEL-1150): o módulo "Compras, Estoque e
  // Produção" do Omie, numa cor que não é a de Finanças.
  bpo_estoque_omie: "compras",
  bpo_pedidos_compra: "compras",
  // As Notas a receber (08/12/2026, módulo 5 do plano do BPO): o recebimento de NF-e do mesmo módulo do Omie.
  bpo_notas_a_receber: "compras",
  // A Produção (08/12/2026, FUN-1227): o lado da produção do mesmo módulo do Omie.
  bpo_producao: "compras",
  // Fiscal e notas: a emissão do BPO e as telas do Fiscal.
  bpo_emitir_nfse: "fiscal",
  // Vendas e notas do BPO (06/12/2026, MEL-1150).
  bpo_notas_emitidas: "fiscal",
  bpo_pedidos_venda: "fiscal",
  // Os Contratos de serviço (08/12/2026, FUN-1262): também de Vendas e notas.
  bpo_contratos: "fiscal",
  fiscal_documentos: "fiscal",
  fiscal_autorizacoes: "fiscal",
  fiscal_calculadora: "fiscal",
  fiscal_painel: "fiscal",
  fiscal_classificacao: "fiscal",
  fiscal_operacao: "fiscal",
  fiscal_acervo: "fiscal",
  fiscal_icms_ipi: "fiscal",
  fiscal_contribuicoes: "fiscal",
  fiscal_entregas: "fiscal",
  fiscal_conferencia: "fiscal",
  fiscal_configuracoes: "fiscal",
  fiscal_fechamento: "fiscal",
  // Processos: o Societário.
  societario_processos: "processos",
  societario_licencas: "processos",
  societario_minha_area: "processos",
  societario_prazos: "processos",
  societario_relatorios: "processos",
  societario_certidoes: "processos",
  societario_robo: "processos",
  societario_painel: "processos",
  societario_avisos: "processos",
  societario_orgaos: "processos",
  societario_acompanhamento: "processos",
  // Solicitações: a conversa com o cliente, de qualquer setor.
  bpo_pendencias: "atendimento",
  bpo_comunicacao: "atendimento",
  // Aprovações é aba de Solicitações (06/11/2026): mesma cor das outras.
  bpo_aprovacoes: "atendimento",
  portal_solicitacoes: "atendimento",
  arquivos: "atendimento",
  controladoria_conversas: "atendimento",
  atendimento: "atendimento",
  comercial_leads: "atendimento",
  // Pessoas: o ciclo do colaborador e o que se lê dele.
  dp_horas_extras: "pessoas",
  dp_escalas: "pessoas",
  dp_treinamentos: "pessoas",
  dp_avaliacoes: "pessoas",
  // DP 2 (11/11/2026): o DP que calcula a folha.
  dp2_painel: "pessoas",
  dp2_competencia: "pessoas",
  dp2_colaboradores: "pessoas",
  dp2_ferias: "pessoas",
  dp2_decimo: "pessoas",
  dp2_rescisoes: "pessoas",
  dp2_configuracao: "pessoas",
  dp2_esocial: "pessoas",
  dp2_tabelas: "pessoas",
  dp2_rubricas: "pessoas",
  dp2_convencoes: "pessoas",
  dp2_calculos: "pessoas",
  dp2_indicadores: "pessoas",
  gestao_cargos_salarios: "pessoas",
  gestao_indicadores_rh: "pessoas",
  // Recrutamento.
  recrutamento_vagas: "recrutamento",
  recrutamento_candidatos: "recrutamento",
  recrutamento_testes: "recrutamento",
  recrutamento_whatsapp: "recrutamento",
  // Escritório: o que é da casa, e não de um cliente.
  helpdesk: "escritorio",
  tech_controle_interno: "escritorio",
  tech_ceci: "escritorio",
  tech_github_contributions: "escritorio",
  tech_ops_center: "escritorio",
  tech_certificados: "escritorio",
  // A Academia (10/11/2026): da equipe, e não de um cliente.
  academia: "escritorio",
  // A API do Connect (07/12/2026, FUN-1161): a chave é do escritório.
  api_leitura: "escritorio",
  api_escrita: "escritorio",
  gestao_painel: "escritorio",
  // O Financeiro da 41 (05/11/2026): é da casa, e não o dinheiro do cliente.
  financeiro_estoque: "escritorio",
  financeiro_contratos: "escritorio",
  gestao_valora: "escritorio",
  contabil_sped: "escritorio",
  contabil_planejamento: "escritorio",
  contabil_apuracao_irpj_csll: "escritorio",
  contabil_revisao: "escritorio",
  contabil_balancete: "escritorio",
  controladoria_honorarios: "escritorio",
  controladoria_painel: "escritorio",
  contabil_core: "escritorio",
  contabil_lancamentos: "escritorio",
  contabil_razao: "escritorio",
  contabil_imobilizado: "escritorio",
  contabil_lucros: "escritorio",
  contabil_carta: "escritorio",
  contabil_conciliacao_contas: "escritorio",
  // Apoio do BPO (senhas e manual): ferramenta da equipe, não do cliente.
  bpo_senhas: "escritorio",
  bpo_manual: "escritorio",
  // O Repositório de fluxos (10/11/2026), do mesmo grupo Apoio.
  bpo_fluxos: "escritorio",
};

/**
 * Endereços que não são o de um módulo no catálogo, mas são telas dele: o
 * endereço novo de Fornecedores e sacados e a emissão de nota pelo acervo.
 */
const ENDERECOS_EXTRAS: readonly [string, GrupoDeCor][] = [
  ["/fornecedores-e-sacados", "financeiro"],
  ["/documentos-fiscais", "fiscal"],
  // As etapas do SPED do Fiscal (MIG-1056): Classificação, Apuração, Gerar,
  // Executar e Enviar não são endereço de módulo no catálogo (só o motor e o
  // Fechamento são), e saíam na cor principal — título em preto, traço azul e
  // sem a linha da área no topo (BUG-1079, 05/12/2026).
  ["/sped-fiscal", "fiscal"],
  // As telas do DP que saem de Colaboradores.
];

const ROTAS: readonly [string, GrupoDeCor][] = [
  ...Object.entries(GRUPO_DO_MODULO).flatMap(([modulo, grupo]): [string, GrupoDeCor][] => {
    const rota = MODULE_ROUTES[modulo];
    return rota ? [[rota, grupo]] : [];
  }),
  ...ENDERECOS_EXTRAS,
]
  // O endereço mais comprido primeiro: `/dre/orcamento` antes de `/dre`.
  .sort((a, b) => b[0].length - a[0].length);

/** O grupo de cor da tela aberta no Connect da equipe; `null` fica na cor principal. */
export function grupoDaTelaDaEquipe(pathname: string): GrupoDeCor | null {
  const caminho = pathname.replace(/\/+$/, "") || "/";
  // A página da própria área (28/10/2026): `/area/financeiro`.
  const daArea = /^\/area\/([^/]+)$/.exec(caminho)?.[1];
  if (daArea) return ehGrupoDeCor(daArea) ? daArea : null;
  // As telas do setor ficam na cor principal, na aba "Tudo" (`/setor/bpo/telas`)
  // e nas abas de grupo (`/setor/bpo/grupo/contas`): nenhuma das duas é
  // endereço de módulo, e por isso não casam com rota nenhuma abaixo. De
  // 29/10/2026 a 16/11/2026 a de grupo levava a área que mais telas dele têm;
  // ao trocar de aba o título mudava de cor e parecia outra tela
  // (melhoria-712). A cor da área segue em cada cartão e no item do grupo no
  // menu, que têm o `data-grupo` deles.
  const achada = ROTAS.find(([rota]) => caminho === rota || caminho.startsWith(`${rota}/`));
  return achada?.[1] ?? null;
}

/** A área de uso de um módulo; `null` fica na cor principal. */
export function areaDoModulo(code: string): GrupoDeCor | null {
  return GRUPO_DO_MODULO[code] ?? null;
}

/**
 * A área de um grupo de telas do menu (Contas, Cliente…): a que mais telas
 * dele têm; no empate, a da primeira. `null` quando nenhuma tem área.
 */
export function areaDoGrupoDeTelas(codigos: readonly string[]): GrupoDeCor | null {
  const contagem = new Map<GrupoDeCor, number>();
  for (const c of codigos) {
    const area = areaDoModulo(c);
    if (area) contagem.set(area, (contagem.get(area) ?? 0) + 1);
  }
  let melhor: GrupoDeCor | null = null;
  for (const [area, n] of contagem) if (!melhor || n > contagem.get(melhor)!) melhor = area;
  return melhor;
}

/**
 * A família de cor de uma área no menu: o item sem área ("marca") e o
 * Escritório são os dois azuis, e ficam juntos.
 */
function familiaDaCor(area: string | null): string {
  return area === null || area === "marca" || area === "escritorio" ? "azul" : area;
}

/**
 * Os itens do menu com as cores juntas (28/10/2026, pedido do Kauan: "azul,
 * azul, verde", e não "azul, verde, azul"). Estável: cada família entra na
 * posição do primeiro item dela, e dentro da família a ordem não muda — o
 * menu segue a ordem de sempre, só sem alternar cor.
 */
export function agruparPorCor<T>(itens: readonly T[], areaDe: (item: T) => string | null): T[] {
  const familias = new Map<string, T[]>();
  for (const item of itens) {
    const f = familiaDaCor(areaDe(item));
    const lista = familias.get(f) ?? [];
    lista.push(item);
    familias.set(f, lista);
  }
  return [...familias.values()].flat();
}
