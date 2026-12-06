export const CATALOGO_DE_CHAMADOS = {
  Desenvolvimento: ["Ajuste | Criação de Relatório", "Banco de Dados", "Bug | Correção", "Deploy | Publicação", "Integrações de Sistemas", "Manutenção", "Nova Automação", "Nova Funcionalidade", "Nova Plataforma | Sistema Interno", "Novo Dashboard | BI"],
  Infraestrutura: ["Acesso | Senhas", "Backup | Armazenamento", "Certificado Digital | Assinadores", "E-mail | Comunicação", "Hardware | Periféricos", "Instalação de Software", "Problema de Rede | Internet", "VPN | Conectividade"],
  Suporte: ["Acessórias | E-mails e Tarefas", "Dúvida | Orientação", "Estações de Trabalho", "Integração de Colaboradores", "Relatórios", "Sistema Domínio", "Sistemas Externos", "Sistema Travando | Erro", "Treinamento"],
} as const;
export const A_CLASSIFICAR = "A classificar";

/**
 * O que a IA precisa saber das categorias que nasceram do histórico do Hub
 * (17/11/2026, melhoria-766): os três assuntos que se espalhavam por várias.
 * Vai no texto da triagem, da revisão e da leitura do histórico.
 *
 * A dica do que é novo em Desenvolvimento (03/12/2026, BUG-1013): função nova
 * no Connect chegava como Nova Automação ou Nova Plataforma. Reescrita em
 * 04/12/2026 (bateria da Ceci): "o que decide é onde" e as palavras que puxavam
 * para Automação (automatizar, automático, sozinho, robô); "mandar e-mail" saiu
 * dos exemplos de Automação, porque e-mail que o Connect manda é função dele.
 */
export const DICA_DO_QUE_E_NOVO = "Pedido de algo novo em Desenvolvimento: o que decide é ONDE a coisa acontece, e não a palavra do pedido. Tela, botão, campo, filtro, cadastro, aviso, lembrete, e-mail ou cálculo dentro de um sistema que já existe (o Connect, o portal do cliente ou outro sistema em uso) vai em \"Nova Funcionalidade\", mesmo quando o pedido diz \"automatizar\", \"automático\", \"sozinho\" ou \"robô\" e a função trabalha sozinha; robô, RPA ou script novo, que faz um trabalho fora dos nossos sistemas (entrar em site de órgão ou banco, baixar ou ler arquivo na pasta da rede, lançar no Domínio), vai em \"Nova Automação\"; \"Nova Plataforma | Sistema Interno\" é só um sistema novo, feito do zero e separado dos que existem. Pedido de tela ou cadastro sem dizer o sistema também é \"Nova Funcionalidade\".";
export const DICAS_DAS_CATEGORIAS = [
  DICA_DO_QUE_E_NOVO,
  "Domínio, no chamado, quase sempre é o sistema contábil Domínio, e não nome de domínio de internet: atualizar, travar, lentidão, acesso, cadastro ou exclusão de empresa e base nova no Domínio vão em \"Sistema Domínio\".",
  "Certificado digital (A1, A3, e-CPF, e-CNPJ), assinadores (Serpro, Junta Comercial) e site que pede certificado vão em \"Certificado Digital | Assinadores\".",
  "Acessórias é o sistema de tarefas e envio a clientes: incluir, trocar ou tirar e-mail de empresa e criar tarefas nele vão em \"Acessórias | E-mails e Tarefas\"; problema na caixa de e-mail de alguém continua em \"E-mail | Comunicação\".",
].join("\n");
/**
 * Onde o pedido acontece, dito pela IA ANTES da categoria (05/12/2026, bateria
 * da Ceci). Com o "quando usar" e a dica, a IA ainda punha em Nova Automação
 * o pedido de aviso ou e-mail automático dentro do Connect: ela escolhia a
 * categoria primeiro e a palavra "automatizar" pesava. Com o campo antes, ela
 * diz onde; e, se disser "dentro" e mesmo assim escolher Nova Automação, a
 * categoria vira Nova Funcionalidade (categoriaPeloOnde).
 */
export const ONDE_DO_PEDIDO = ["dentro", "fora", "nao_e_novo"] as const;
export const ONDE_NO_PROMPT = "Em onde, decida ANTES da categoria. Primeiro veja se é pedido de algo novo: pergunta sobre como, onde ou se algo já funciona (\"como eu…\", \"onde vejo…\", \"qual o caminho…\", \"como funciona…\") é \"nao_e_novo\", mesmo que cite o Connect ou o portal. Se for algo novo: \"dentro\" quando o pedido diz que é no Connect ou no portal do cliente, ou pede tela, botão, campo, filtro, aviso ou lembrete de um sistema nosso, mesmo que diga \"automatizar\", \"automático\" ou \"robô\"; \"fora\" quando é robô, RPA ou script que lê ou baixa arquivo (PDF, extrato, XML), confere documento, emite ou consulta em site de órgão ou banco, salva na pasta da rede ou lança no Domínio, mesmo sem dizer o sistema, e também um sistema novo; \"nao_e_novo\" quando não é pedido de algo novo (erro, dúvida, acesso, ajuste, infraestrutura).";
/** Pedido de algo novo dentro do Connect que a IA pôs em Nova Automação vai para Nova Funcionalidade, se ela existe. */
export function categoriaPeloOnde<T extends { name: string }>(onde: unknown, escolhida: T | undefined, opcoes: readonly T[]): T | undefined {
  if (onde !== "dentro" || escolhida?.name !== "Nova Automação") return escolhida;
  return opcoes.find(o => o.name === "Nova Funcionalidade") ?? escolhida;
}
/**
 * Quando usar cada categoria do catálogo padrão (04/12/2026, bateria da Ceci).
 * Até aqui a IA só via o nome ("Nova Automação", "Nova Funcionalidade") e
 * decidia pela palavra do pedido: "automático", "automatizar" e "robô" puxavam
 * para Nova Automação mesmo quando a função era dentro do Connect. Vai na
 * lista de categorias da classificação, da revisão e do chat
 * (categorias_de_chamado), ao lado do caminho. Categoria criada pelo escritório,
 * sem descrição aqui, segue só com o nome.
 */
export const QUANDO_USAR: Record<string, string> = {
  "Ajuste | Criação de Relatório": "criar um relatório novo ou mudar colunas, filtros ou totais de um relatório que um sistema nosso gera",
  "Banco de Dados": "corrigir, restaurar ou extrair dado direto no banco: cadastro duplicado, dado apagado, consulta lenta, extração para auditoria",
  "Bug | Correção": "algo do Connect, do portal ou de um sistema feito pelo Tech dá erro, calcula errado ou não faz o que fazia",
  "Deploy | Publicação": "publicar ou pôr no ar uma versão, correção, site ou robô que já está pronto",
  "Integrações de Sistemas": "ligar dois sistemas para trocarem dados (ERP, banco, Omie, Acessórias, ponto) ou consertar uma integração que parou",
  "Manutenção": "ajustar ou atualizar um robô ou automação que já existe porque o site, o layout ou o login mudou, ou porque falhou",
  "Nova Automação": "robô, RPA ou script NOVO que trabalha FORA dos nossos sistemas: entra em site de órgão ou banco, baixa ou lê arquivo na pasta, lança no Domínio",
  "Nova Funcionalidade": "algo NOVO DENTRO do Connect ou do portal do cliente — tela, botão, campo, filtro, cadastro, aviso, e-mail, lembrete ou cálculo automático —, mesmo que o pedido diga \"automatizar\", \"automático\", \"sozinho\" ou \"robô\"",
  "Nova Plataforma | Sistema Interno": "sistema ou aplicativo NOVO, feito do zero e separado do Connect",
  "Novo Dashboard | BI": "painel ou BI com indicadores e gráficos para acompanhar números",
  "Acesso | Senhas": "liberar, criar, bloquear ou tirar acesso e permissão de um usuário, ou trocar senha",
  "Backup | Armazenamento": "espaço em disco ou nuvem, backup e recuperar arquivo da rede",
  "Certificado Digital | Assinadores": "certificado A1/A3, e-CPF, e-CNPJ, token, assinador e site que pede certificado",
  "E-mail | Comunicação": "caixa de e-mail, Outlook, assinatura de e-mail e e-mail que não chega ou volta",
  "Hardware | Periféricos": "monitor, impressora, teclado, mouse, headset e outro equipamento",
  "Instalação de Software": "instalar ou atualizar um programa no computador",
  "Problema de Rede | Internet": "internet, Wi-Fi, cabo de rede e pasta da rede que não abre",
  "VPN | Conectividade": "VPN e acesso remoto ao escritório de casa",
  "Acessórias | E-mails e Tarefas": "incluir, trocar ou tirar e-mail de empresa e tarefas no sistema Acessórias",
  "Dúvida | Orientação": "como usar algo que já existe, onde fica uma tela, qual o caminho",
  "Estações de Trabalho": "montar, mudar ou preparar a mesa e o computador de alguém; computador lento ou reiniciando",
  "Integração de Colaboradores": "pessoa nova entrando: preparar computador, e-mail e todos os acessos",
  "Relatórios": "tirar, entender ou conferir um relatório que já existe (sai vazio, total diferente, não abre)",
  "Sistema Domínio": "o sistema contábil Domínio: travando, lento, atualização, acesso, empresa ou base nova nele",
  "Sistemas Externos": "site ou sistema de terceiros fora do ar ou com erro: prefeitura, Receita, eSocial, Junta, banco",
  "Sistema Travando | Erro": "programa do computador (Excel, navegador, sistema de ponto) que trava, fecha ou congela no uso",
  "Treinamento": "treinamento, capacitação ou apresentação de um sistema ou ferramenta",
};

/** O "quando usar" da categoria pelo nome; vazio para a que o escritório criou. */
export const quandoUsar = (nome: string): string => QUANDO_USAR[nome] ?? "";

export type CategoriaNaArvore = { id: string; name: string; parentId: string | null; active?: boolean };

export function caminhoDaCategoria(categorias: CategoriaNaArvore[], id: string): string {
  const partes: string[] = [], vistos = new Set<string>();
  let atual = categorias.find(c => c.id === id);
  while (atual && !vistos.has(atual.id)) {
    vistos.add(atual.id); partes.unshift(atual.name);
    atual = categorias.find(c => c.id === atual!.parentId);
  }
  return partes.join(" › ");
}
/**
 * As categorias que o "Editar dados" e o "Trocar categoria" oferecem: as
 * ativas (e a atual do chamado, mesmo inativa) que não têm filha ativa. Uma
 * raiz sem filhas, como "A classificar", entra ela mesma. É a conta da grade
 * de botões que existia até 26/11/2026 (melhoria-809).
 */
export function categoriasDaEdicao<T extends CategoriaNaArvore>(categorias: T[], atual: string): T[] {
  const ativas = categorias.filter(c => c.active || c.id === atual);
  return ativas.filter(c => !ativas.some(f => f.parentId === c.id));
}

export type GrupoDeCategorias = { id: string; nome: string; opcoes: { id: string; nome: string }[] };

/**
 * As escolhíveis agrupadas pela raiz da árvore, para o campo de categoria
 * (26/11/2026, melhoria-809): os grupos na ordem das raízes e, dentro de cada
 * um, as opções na ordem em que vieram. O nome da opção é o caminho sem a raiz
 * ("Bug | Correção", ou "Sub › Folha" numa árvore mais funda); a raiz que é
 * ela mesma escolhível leva o próprio nome.
 */
export function gruposDeCategorias(categorias: CategoriaNaArvore[], escolhiveis: CategoriaNaArvore[]): GrupoDeCategorias[] {
  const porId = new Map(categorias.map(c => [c.id, c]));
  const raizDe = (c: CategoriaNaArvore) => {
    let raiz = c; const vistos = new Set([c.id]);
    while (raiz.parentId && !vistos.has(raiz.parentId)) {
      const pai = porId.get(raiz.parentId); if (!pai) break;
      vistos.add(pai.id); raiz = pai;
    }
    return raiz;
  };
  const grupos = new Map<string, GrupoDeCategorias>();
  for (const c of escolhiveis) {
    const raiz = raizDe(c), caminho = caminhoDaCategoria(categorias, c.id).split(" › ");
    const grupo = grupos.get(raiz.id) ?? { id: raiz.id, nome: raiz.name, opcoes: [] };
    grupo.opcoes.push({ id: c.id, nome: caminho.length > 1 ? caminho.slice(1).join(" › ") : c.name });
    grupos.set(raiz.id, grupo);
  }
  const ordem = new Map(categorias.map((c, i) => [c.id, i]));
  return [...grupos.values()].sort((a, b) => (ordem.get(a.id) ?? 0) - (ordem.get(b.id) ?? 0));
}

export function categoriasClassificaveis<T extends CategoriaNaArvore>(categorias: T[]): T[] {
  const porId = new Map(categorias.map(c => [c.id, c]));
  return categorias.filter(c => {
    if (!c.active || c.name === A_CLASSIFICAR || categorias.some(f => f.parentId === c.id)) return false;
    const vistos = new Set([c.id]); let pai = c.parentId;
    while (pai) {
      const p = porId.get(pai);
      if (!p?.active || vistos.has(pai)) return false;
      vistos.add(pai); pai = p.parentId;
    }
    return true;
  });
}
