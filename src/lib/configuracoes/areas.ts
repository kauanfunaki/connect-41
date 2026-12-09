// As telas de configuração do Connect, agrupadas em áreas — o menu lateral das
// configurações, a página inicial (/admin) e a trilha "Configurações › área"
// leem daqui.
//
// Escolha do Kauan em 14/10/2026 (página de alternativas, "Organização · A"):
// a engrenagem abre "Configurações", com seis áreas por assunto e um menu à
// esquerda em todas as telas de configuração — antes eram até 22 cartões do
// mesmo tamanho e nenhuma tela tinha caminho para a próxima. Nenhuma tela mudou
// de endereço: a área é só o agrupamento.
//
// Quem abre cada tela é a mesma regra que a própria tela confere no servidor
// (`notFound()` no topo de cada page.tsx). O menu não pode oferecer o que não
// abre — o gestor de setor via o cartão "Plano de contas" e dava 404 (achado do
// levantamento de 14/10).
//
// Puro, sem banco: roda no layout (servidor) e no menu (navegador).

import type { UserRole } from "@/generated/prisma/enums";

/**
 * Quem abre a tela, pela regra da própria página:
 * - `admin`: Administrador e Super Admin (`isFullWrite`);
 * - `gestorDeCampos`: os dois, mais o gestor de setor que tem setor (campos e tags);
 * - `gestorDeReunioes`: os dois, mais todo gestor de setor (`canManageMeetings`);
 * - `autoatendimento`: o Administrador de escritório em autoatendimento (não o Super Admin);
 * - `superAdmin`: só a 41 Tech.
 */
export type AcessoDaTela = "admin" | "gestorDeCampos" | "gestorDeReunioes" | "autoatendimento" | "superAdmin";

export type TelaDeConfiguracao = {
  chave: string;
  rotulo: string;
  /** Uma frase do que a tela faz — vai no cartão da página inicial. */
  descricao: string;
  /** A frase para o gestor de setor, quando ele vê só parte da tela. */
  descricaoDoGestor?: string;
  /** Para onde o item leva. */
  href: string;
  /**
   * O endereço que acende o item no menu e dá a área da trilha — vale também
   * para as telas de dentro (`/admin/usuarios/novo`). Sem `rota`, o item é um
   * atalho para um trecho de outra tela (o "Horário da Agenda" mora em Setores
   * e módulos) e não acende sozinho.
   */
  rota?: string;
  /** A aba (`?aba=`) que distingue duas telas na mesma rota — o Portal tem Acessos e Telas liberadas. */
  aba?: string;
  acesso: AcessoDaTela;
};

export type ChaveDaArea = "escritorio" | "pessoas" | "setores" | "portal" | "rotinas" | "integracoes" | "plataforma";

export type AreaDeConfiguracao = {
  chave: ChaveDaArea;
  rotulo: string;
  resumo: string;
  /** Nome do ícone (o menu, de navegador, troca pelo desenho — ver `IconeDaArea`). */
  icone: "predio" | "pessoas" | "camadas" | "globo" | "repetir" | "brilho" | "cartao";
  /** Só a 41 Tech vê — fica separada no menu e na página inicial. */
  soDaPlataforma?: boolean;
  telas: TelaDeConfiguracao[];
};

export const AREAS: readonly AreaDeConfiguracao[] = [
  {
    // "Escritório e assinatura" até 04/12/2026 (MEL-1058, escolha B do ponto 18):
    // ganhou os Feriados, que vieram de "Rotinas e cálculos". As chaves das
    // áreas não mudaram, para os links /admin#area-… continuarem valendo.
    chave: "escritorio",
    rotulo: "Escritório",
    resumo: "Os dados, o plano e os feriados do escritório.",
    icone: "predio",
    telas: [
      {
        chave: "tenant",
        // 02/12/2026 (MEL-944): o e-mail de envio foi para Integrações e o
        // Horário da Agenda para Setores e módulos.
        rotulo: "Dados do escritório",
        descricao: "Nome e CNPJ do escritório, a aparência do portal e o contabilista responsável.",
        href: "/admin/tenant",
        rota: "/admin/tenant",
        acesso: "admin",
      },
      {
        chave: "assinatura",
        rotulo: "Minha assinatura",
        descricao: "Plano contratado, usuários em uso e o limite do plano.",
        href: "/assinatura",
        rota: "/assinatura",
        acesso: "autoatendimento",
      },
      {
        // Veio de "Rotinas e cálculos" em 04/12/2026 (MEL-1058): os feriados são
        // do escritório e valem para a Agenda e os prazos, não só para as obrigações.
        chave: "feriados",
        rotulo: "Feriados",
        descricao: "Os nacionais entram sozinhos; aqui, os estaduais, municipais, pontes e recessos.",
        href: "/admin/feriados",
        rota: "/admin/feriados",
        acesso: "admin",
      },
    ],
  },
  {
    chave: "pessoas",
    rotulo: "Pessoas e acessos",
    resumo: "Quem entra e o que cada um vê.",
    icone: "pessoas",
    telas: [
      {
        chave: "usuarios",
        rotulo: "Usuários",
        // Sem o "quem ela é no Chatwoot" desde 02/12/2026 (MIG-967).
        descricao: "Contas, papéis e setores de cada pessoa da equipe.",
        href: "/admin/usuarios",
        rota: "/admin/usuarios",
        acesso: "admin",
      },
      {
        // "Campos sensíveis" até 02/12/2026 (6C-2, FUN-962): virou a aba Dados
        // sensíveis de Permissões; /admin/permissoes-sensiveis só redireciona.
        chave: "sensiveis",
        rotulo: "Permissões",
        descricao: "Papéis, pessoas, telas por setor, dados sensíveis, módulos e portal.",
        href: "/admin/permissoes",
        rota: "/admin/permissoes",
        acesso: "admin",
      },
    ],
  },
  {
    chave: "setores",
    rotulo: "Setores e módulos",
    resumo: "Como o trabalho é dividido e pedido entre os setores.",
    icone: "camadas",
    telas: [
      {
        chave: "setores",
        rotulo: "Setores e módulos",
        descricao: "Cada setor com os módulos que opera, as telas do menu Geral e as pessoas.",
        href: "/admin/setores",
        rota: "/admin/setores",
        acesso: "admin",
      },
      {
        // Atalho para o trecho da Agenda em Setores e módulos (02/12/2026,
        // MEL-944): saiu da tela Empresa, a configuração da Agenda fica junta.
        // Desde 07/12/2026 (tema 12A, MEL-1210) na aba "Agenda e Meu dia".
        chave: "agenda",
        rotulo: "Horário da Agenda",
        descricao: "As horas que a Agenda mostra para todo o escritório.",
        href: "/admin/setores?aba=agenda#horario-da-agenda",
        acesso: "admin",
      },
      {
        // Veio de "Rotinas e cálculos" em 04/12/2026 (MEL-1058): os chamados são
        // o que um setor pede a outro, e os setores que atendem se escolhem lá.
        chave: "helpdesk",
        rotulo: "Chamados internos",
        descricao: "Categorias com as perguntas da IA e a aprovação, prazos por prioridade e setores que atendem.",
        href: "/chamados/configuracoes",
        rota: "/admin/modulos/helpdesk",
        acesso: "admin",
      },
      // Campos customizados e Tags saíram daqui em 02/12/2026 (MEL-945): os
      // campos saíram das telas (os dados ficam no banco); as tags abrem pelo
      // botão "Tags" do Quadro de tarefas de cada setor (/setor/[code]/tags).
    ],
  },
  {
    // "Portal do cliente" até 04/12/2026 (MEL-1058): com o Atendimento (o
    // WhatsApp do escritório), o cliente fica num cartão só — o atendimento
    // próprio, portal + WhatsApp, decidido em 09/11.
    chave: "portal",
    rotulo: "Atendimento ao cliente",
    resumo: "O portal e o WhatsApp do escritório.",
    icone: "globo",
    telas: [
      {
        // Em /admin/atendimento desde 07/12/2026 (Notion 07/12, ponto 34,
        // MEL-1211, escolha 13 · A): era /atendimento/configuracoes, fora da
        // trilha das Configurações, e só do número do escritório. Os endereços
        // antigos redirecionam.
        chave: "atendimento",
        rotulo: "Atendimento",
        descricao: "Os números do escritório e do Recrutamento, horário, equipe, desfechos e mensagens prontas.",
        href: "/admin/atendimento",
        rota: "/admin/atendimento",
        acesso: "admin",
      },
      {
        chave: "portal-acessos",
        rotulo: "Acessos ao portal",
        // 02/12/2026 (MEL-945): o lembrete padrão dos envios virou campo desta
        // aba — o cartão "Envios ao cliente" saiu, e a descrição diz onde ele está.
        descricao: "Quem do cliente entra no portal, quais empresas cada acesso vê e o lembrete padrão dos envios.",
        href: "/admin/portal",
        rota: "/admin/portal",
        acesso: "admin",
      },
      {
        chave: "portal-telas",
        rotulo: "Telas liberadas",
        descricao: "As telas do portal que os clientes já podem abrir.",
        href: "/admin/portal?aba=telas",
        rota: "/admin/portal",
        aba: "telas",
        acesso: "admin",
      },
      {
        // Aba do Portal do cliente desde 07/12/2026 (Notion 07/12, ponto 35,
        // MEL-1212, escolha 14 · A); /admin/assuntos só redireciona.
        chave: "assuntos",
        rotulo: "Assuntos das solicitações",
        descricao: "O que o cliente escolhe ao pedir algo pelo portal, o setor que atende e o prazo.",
        href: "/admin/portal?aba=assuntos",
        rota: "/admin/portal",
        aba: "assuntos",
        acesso: "admin",
      },
      // O "Modelo de pastas" saiu daqui em 02/12/2026 (MEL-945): abre pelo
      // botão do cabeçalho dos Arquivos (/arquivos/modelo).
    ],
  },
  {
    // "Rotinas e cálculos" até 04/12/2026 (MEL-1058): Feriados foi para o
    // Escritório, Chamados internos para Setores e módulos e Atendimento para
    // Atendimento ao cliente. Ficaram as obrigações e as regras de cálculo.
    chave: "rotinas",
    rotulo: "Obrigações e cálculos",
    resumo: "O que se gera todo mês e as regras de cálculo.",
    icone: "repetir",
    telas: [
      {
        chave: "obrigacoes",
        rotulo: "Obrigações recorrentes",
        descricao: "DAS, DCTF, folha e afins: atividades criadas todo mês para cada empresa.",
        href: "/admin/obrigacoes",
        rota: "/admin/obrigacoes",
        acesso: "admin",
      },
      {
        // O modelo do setor aplicado à carteira pela regra (22/10/2026). Abre
        // também para o gestor de setor, nos modelos dos setores dele.
        chave: "obrigacoes-por-regime",
        rotulo: "Obrigações por regime",
        descricao: "O DAS, a DCTFWeb, a DEFIS… cadastrados uma vez e gerados para as empresas de cada regime.",
        href: "/admin/obrigacoes/regime",
        rota: "/admin/obrigacoes/regime",
        acesso: "gestorDeCampos",
      },
      {
        chave: "plano-de-contas",
        rotulo: "Plano de contas",
        descricao: "As categorias que classificam os lançamentos dos documentos fiscais.",
        href: "/admin/plano-de-contas",
        rota: "/admin/plano-de-contas",
        acesso: "admin",
      },
    ],
  },
  {
    chave: "integracoes",
    rotulo: "Integrações e IA",
    resumo: "Sistemas ligados ao Connect.",
    icone: "brilho",
    telas: [
      {
        chave: "integracoes",
        rotulo: "Integrações",
        // O cartão dizia só "Google Meet / Microsoft Teams" (achado de 14/10);
        // a tela tem Serpro, Omie, IA e a conta das reuniões. O Chatwoot saiu
        // da tela em 02/12/2026 (MEL-945); o WhatsApp do escritório entra, que
        // é o canal que ficou. O e-mail de envio (SMTP) entrou como bloco no
        // mesmo dia (MEL-944).
        descricao: "Serpro, Omie, WhatsApp do escritório, a chave da IA, o e-mail de envio e a conta Google ou Microsoft das reuniões.",
        descricaoDoGestor: "A conta Google ou Microsoft usada nas reuniões.",
        href: "/admin/integracoes",
        rota: "/admin/integracoes",
        acesso: "gestorDeReunioes",
      },
      {
        // Os números de WhatsApp por uso, com o custo por mensagem (02/12/2026,
        // FUN-966). Só administrador: em Integrações, as conexões de WhatsApp
        // também só aparecem para ele (o gestor vê só as reuniões).
        chave: "whatsapp",
        rotulo: "WhatsApp",
        descricao: "Os números do escritório e do Recrutamento: situação, mensagens do mês e custo por mensagem.",
        href: "/admin/whatsapp",
        rota: "/admin/whatsapp",
        acesso: "admin",
      },
      // A "Inteligência artificial" (/admin/ia) saiu em 08/12/2026 (Notion
      // 07/12, ponto 17, tema 18B, MEL-1194): os agentes, as respostas, as
      // chamadas e quem usa moram na tela Ceci da Tech. Aqui fica a chave, no
      // bloco dela em Integrações, com o atalho "Abrir a Ceci".
    ],
  },
  {
    // "Clientes e planos" até 09/12/2026 (FUN-1296, escolha 4 · A): com o
    // Backup, a área deixou de ser só de clientes e planos. A chave não mudou.
    chave: "plataforma",
    rotulo: "Plataforma",
    resumo: "Só a 41 Tech vê.",
    icone: "cartao",
    soDaPlataforma: true,
    telas: [
      {
        chave: "workspaces",
        // "Workspaces", como o título da tela: para o escritório, "clientes"
        // são as empresas que ele atende.
        rotulo: "Workspaces",
        descricao: "Os escritórios clientes do Connect, a foto de cada um e o acesso do suporte.",
        href: "/admin/workspaces",
        rota: "/admin/workspaces",
        acesso: "superAdmin",
      },
      {
        chave: "assinaturas",
        rotulo: "Assinaturas",
        descricao: "Plano, situação, limite de usuários e renovação de cada cliente.",
        href: "/admin/assinaturas",
        rota: "/admin/assinaturas",
        acesso: "superAdmin",
      },
      {
        chave: "planos",
        rotulo: "Planos",
        descricao: "O catálogo comercial: cobrança, valor, implantação e módulos.",
        href: "/admin/planos",
        rota: "/admin/planos",
        acesso: "superAdmin",
      },
      {
        chave: "auditoria",
        rotulo: "Auditoria",
        descricao: "Quem fez o quê no escritório aberto, dia a dia.",
        href: "/admin/auditoria",
        rota: "/admin/auditoria",
        acesso: "superAdmin",
      },
      {
        // O backup do Connect inteiro (09/12/2026, FUN-1296): de todos os
        // escritórios, por isso só aqui, só o Super Admin. Atalho no menu da Tech.
        chave: "backup",
        rotulo: "Backup",
        descricao: "As cópias do banco e dos arquivos, os testes de restauração, o backup manual e os passos à mão.",
        href: "/admin/backup",
        rota: "/admin/backup",
        acesso: "superAdmin",
      },
    ],
  },
];

/** A conta da própria pessoa — fica fora das áreas, no pé do menu. */
export const SUA_CONTA = { rotulo: "Sua conta", href: "/configuracoes", rota: "/configuracoes" } as const;

/** O início das configurações — o painel com um cartão por área. */
export const INICIO_DAS_CONFIGURACOES = "/admin";

/** O que as regras de acesso leem de quem pede. */
export type QuemConfigura = {
  role: UserRole;
  /** Quantos setores a pessoa tem (o gestor sem setor não mexe em campos e tags). */
  setores: number;
  /** O escritório aberto é de autoatendimento (tem "Minha assinatura"). */
  autoatendimento: boolean;
};

function ehAdmin(role: UserRole): boolean {
  return role === "SUPER_ADMIN" || role === "ADMIN";
}

/** A mesma regra que a tela confere no servidor — ver `AcessoDaTela`. */
export function podeAbrirTela(tela: Pick<TelaDeConfiguracao, "acesso">, quem: QuemConfigura): boolean {
  switch (tela.acesso) {
    case "admin":
      return ehAdmin(quem.role);
    case "gestorDeCampos":
      return ehAdmin(quem.role) || (quem.role === "SECTOR_ADMIN" && quem.setores > 0);
    case "gestorDeReunioes":
      return ehAdmin(quem.role) || quem.role === "SECTOR_ADMIN";
    case "autoatendimento":
      return quem.role === "ADMIN" && quem.autoatendimento;
    case "superAdmin":
      return quem.role === "SUPER_ADMIN";
  }
}

/** Abre o início das configurações (/admin) — a regra da página e do layout do app. */
export function podeAbrirInicio(quem: QuemConfigura): boolean {
  return ehAdmin(quem.role) || (quem.role === "SECTOR_ADMIN" && quem.setores > 0);
}

/** As áreas como a pessoa as vê: só as telas que ela abre, e só as áreas com alguma tela. */
export function areasVisiveis(quem: QuemConfigura): AreaDeConfiguracao[] {
  return AREAS.map((a) => ({
    ...a,
    telas: a.telas
      .filter((t) => podeAbrirTela(t, quem))
      .map((t) => (t.descricaoDoGestor && !ehAdmin(quem.role) ? { ...t, descricao: t.descricaoDoGestor } : t)),
  })).filter((a) => a.telas.length > 0);
}

export type MenuDasConfiguracoes = {
  /** Mostra "Visão geral" (o início, /admin). */
  inicio: boolean;
  areas: AreaDeConfiguracao[];
};

/**
 * O menu lateral. `null` quando não há o que configurar além da própria conta
 * — o colaborador e o Somente leitura seguem só com "Configurações" (a conta),
 * sem menu.
 */
export function menuDasConfiguracoes(quem: QuemConfigura): MenuDasConfiguracoes | null {
  const areas = areasVisiveis(quem);
  if (areas.length === 0) return null;
  return { inicio: podeAbrirInicio(quem), areas };
}

function bateNaRota(pathname: string, rota: string): boolean {
  return pathname === rota || pathname.startsWith(`${rota}/`);
}

export type LocalNasConfiguracoes = {
  area: AreaDeConfiguracao;
  tela: TelaDeConfiguracao;
  /** Uma tela de dentro (novo, editar, ficha) — a trilha ganha o nome da tela, com link. */
  dentro: boolean;
};

/**
 * Em que área e tela um endereço cai. A rota mais longa ganha; na mesma rota,
 * a aba decide (o Portal tem duas telas em /admin/portal). `null` para o
 * início (/admin), a conta e endereço fora das configurações.
 */
export function localDaRota(
  pathname: string,
  aba?: string | null,
  areas: readonly AreaDeConfiguracao[] = AREAS
): LocalNasConfiguracoes | null {
  const caminho = pathname.replace(/\/+$/, "") || "/";
  let achado: LocalNasConfiguracoes | null = null;
  let tamanho = -1;
  for (const area of areas) {
    for (const tela of area.telas) {
      if (!tela.rota || !bateNaRota(caminho, tela.rota)) continue;
      const abaBate = tela.aba ? tela.aba === aba : true;
      // A tela com aba só ganha quando a aba bate; a sem aba é a padrão da rota.
      const peso = tela.rota.length * 2 + (tela.aba && abaBate ? 1 : 0);
      if (!abaBate) continue;
      if (peso > tamanho) {
        tamanho = peso;
        achado = { area, tela, dentro: caminho !== tela.rota };
      }
    }
  }
  return achado;
}

export type ItemDaTrilha = { rotulo: string; href?: string };

/** O endereço do cartão da área na página inicial. */
export function hrefDaArea(chave: ChaveDaArea): string {
  return `${INICIO_DAS_CONFIGURACOES}#area-${chave}`;
}

/**
 * A trilha do topo das telas de configuração: "Configurações › área" e, numa
 * tela de dentro, "› tela". Vazia no início. O "Configurações" só é link para
 * quem abre o início; a área, idem (o link é o cartão dela no início).
 */
export function trilhaDasConfiguracoes(
  pathname: string,
  aba: string | null | undefined,
  quem: QuemConfigura
): ItemDaTrilha[] {
  const caminho = pathname.replace(/\/+$/, "") || "/";
  if (caminho === INICIO_DAS_CONFIGURACOES) return [];
  const inicio = podeAbrirInicio(quem);
  const raiz: ItemDaTrilha = { rotulo: "Configurações", href: inicio ? INICIO_DAS_CONFIGURACOES : undefined };
  if (bateNaRota(caminho, SUA_CONTA.rota)) return [raiz, { rotulo: SUA_CONTA.rotulo }];
  const local = localDaRota(caminho, aba);
  if (!local) return [];
  const itens: ItemDaTrilha[] = [raiz, { rotulo: local.area.rotulo, href: inicio ? hrefDaArea(local.area.chave) : undefined }];
  if (local.dentro) itens.push({ rotulo: local.tela.rotulo, href: local.tela.href });
  return itens;
}
