import { extensaoDe } from "@/lib/fileSize";
import { formatarNumero } from "@/lib/format";
import { saoPauloParts } from "@/lib/agenda";
import type { ColunaDaPasta, Ordem } from "./ordem";
import type { ExibicaoNaTela } from "./exibicao";
// Arquivos (Drive) — o formato que as telas recebem do servidor. Só tipos e
// funções puras: os componentes de cliente importam daqui, nunca de
// `servidor.ts`, que fala com o banco.

/** Uma pasta na listagem. */
export type PastaNaTela = {
  id: string;
  nome: string;
  /** Os setores que veem a pasta (11/12/2026, MIG-1120). Vazia = aberta a quem vê a empresa. */
  setores: SetorNaTela[];
  /** Do modelo ou "Enviados pelo cliente": não renomeia, não move, não exclui. */
  daCasa: boolean;
  enviados: boolean;
  /** A própria pasta está compartilhada com o cliente (não conta herança). */
  compartilhada: boolean;
  /** Os arquivos da pasta e das de dentro dela, fora da lixeira, e quantas pastas há dentro. */
  conteudo: ConteudoDaPasta;
  /** A data do arquivo mais novo de dentro dela; `null` sem arquivos. */
  modificadoEm: string | null;
  /** A pasta tem regra automática ligada (15/12/2026, FUN-1335). Só vem para quem vê as regras. */
  comRegra?: boolean;
};

/** Um arquivo na listagem. */
export type ArquivoNaTela = {
  id: string;
  nome: string;
  tamanho: number;
  mime: string;
  /** PDF ou imagem: abre no navegador em vez de baixar. */
  previa: boolean;
  /** A "Data de modificação": a do arquivo no computador ou na rede de quem mandou. */
  modificadoEm: string;
  enviadoEm: string;
  enviadoPor: string | null;
  /** Mandado pelo cliente pelo portal. */
  peloCliente: boolean;
  /** Quantas vezes alguém do cliente abriu ou baixou, e quando foi a última. */
  acessosDoCliente: number;
  ultimoAcessoDoCliente: string | null;
  /** Vencimento do documento, "AAAA-MM-DD", quando tem. */
  venceEm: string | null;
  /**
   * O arquivo tem nota sigilosa (MIG-1120, passo C). Só vem `true` para quem é
   * da Controladoria; para os outros nem o indicador chega à tela.
   */
  temNotaSigilosa?: boolean;
  /**
   * O que a regra da pasta fez com o arquivo (15/12/2026, FUN-1335), quando
   * pede atenção: "Precisa de revisão" ou "Duplicado", com o motivo. Só vem para
   * quem vê as regras.
   */
  regra?: { situacao: string; motivo: string | null; execucaoId: string } | null;
  /**
   * Já tem miniatura guardada (18/12/2026, MEL-1478, I3): a grade mostra a
   * primeira página do PDF ou a foto reduzida. Sem ela, o ícone grande do tipo.
   */
  miniatura?: boolean;
};

/** As regras da pasta aberta, para quem vê as regras (15/12/2026, FUN-1335). */
export type RegrasNaTela = {
  /** Pode criar e editar a regra desta pasta. */
  podeConfigurar: boolean;
  /** A regra da própria pasta, ligada ou não. */
  daPasta: { id: string; ativa: boolean } | null;
  /** A regra de uma pasta de cima que também vale aqui. */
  herdada: { pastaId: string; pastaNome: string } | null;
};

/** Uma pasta para onde dá para mover algo, com o caminho para a pessoa reconhecer. */
export type DestinoNaTela = { id: string; rotulo: string; caminhoIds: string[] };

export type SetorNaTela = { code: string; label: string };

/** "Fiscal", "Fiscal e Societário", "Controladoria, Fiscal e Societário". */
export function juntarRotulos(rotulos: readonly string[]): string {
  if (rotulos.length <= 1) return rotulos[0] ?? "";
  return `${rotulos.slice(0, -1).join(", ")} e ${rotulos.at(-1)}`;
}

/** Uma pasta do caminho que só alguns setores veem. */
export type ListaDeCima = { id: string; nome: string; setores: SetorNaTela[] };

/**
 * O aviso de que um setor escolhido não veria a pasta (16/12/2026, MEL-1394):
 * cada pasta do caminho com lista exige a sua, e quem não passa por uma de
 * cima não chega na de baixo. `null` quando todos passam.
 */
export function avisoDosDeCima(escolhidos: readonly SetorNaTela[], deCima: readonly Omit<ListaDeCima, "id">[]): string | null {
  for (const lista of deCima) {
    const fora = escolhidos.filter((s) => !lista.setores.some((l) => l.code === s.code));
    if (fora.length === 0) continue;
    const quem = juntarRotulos(fora.map((s) => s.label));
    const umSo = fora.length === 1;
    return `${quem} não ${umSo ? "vê" : "veem"} “${lista.nome}”, acima desta, e por isso não ${umSo ? "chega" : "chegam"} aqui. Compartilhe “${lista.nome}” também.`;
  }
  return null;
}

/** O selo da pasta de setor: "Só Fiscal", "Só Controladoria e Societário". */
export function seloDosSetores(setores: readonly SetorNaTela[]): string {
  return `Só ${juntarRotulos(setores.map((s) => s.label))}`;
}

/** Os setores de uma pasta com o rótulo de cada um, na ordem do rótulo. Código sem setor cadastrado aparece como veio. */
export function setoresNaTela(codigos: readonly string[], rotulos: ReadonlyMap<string, string>): SetorNaTela[] {
  return codigos
    .map((code) => ({ code, label: rotulos.get(code) ?? code }))
    .sort((a, b) => a.label.localeCompare(b.label, "pt-BR", { sensitivity: "base" }));
}

/**
 * A página de arquivos aberta numa pasta (10/11/2026): o servidor traz só
 * `porPagina` arquivos; `total` é o da pasta inteira. As pastas vêm inteiras,
 * no topo de toda página.
 */
export type Paginacao = { pagina: number; total: number; porPagina: number };

/** Arquivos por página na tela da equipe e no portal do cliente. */
export const ARQUIVOS_POR_PAGINA_DA_EQUIPE = 100;
export const ARQUIVOS_POR_PAGINA_DO_PORTAL = 50;

/** O `?pagina=` da URL como número inteiro de 1 em diante: lixo, zero ou negativo é a primeira. */
export function paginaPedida(pagina: number | string | null | undefined): number {
  const n = Math.floor(Number(pagina));
  return Number.isFinite(n) && n >= 1 ? n : 1;
}

/**
 * A página que dá para mostrar: a pedida, sem passar da última. Página além do
 * fim — o último arquivo da última página foi para a lixeira, ou o link é
 * antigo — cai na última que tem arquivos; pasta sem arquivos é a página 1.
 */
export function paginaValida(pagina: number, total: number, porPagina: number): number {
  const ultima = Math.max(1, Math.ceil(total / porPagina));
  return Math.min(paginaPedida(pagina), ultima);
}

/** Quantas páginas a pasta tem (pelo menos uma). */
export function totalDePaginas(p: Paginacao): number {
  return Math.max(1, Math.ceil(p.total / p.porPagina));
}

export type NavegadorNaTela = {
  /** Empresa dona, ou `null` nas pastas internas do escritório. */
  empresa: { id: string; nome: string } | null;
  /** A pasta aberta, ou `null` no primeiro nível. */
  pasta: {
    id: string;
    nome: string;
    setores: SetorNaTela[];
    daCasa: boolean;
    enviados: boolean;
    compartilhada: boolean;
    /** Nome da pasta acima que já compartilha esta com o cliente, quando houver. */
    compartilhadaPor: string | null;
    /** O id dessa pasta de cima, para o "Quem vê" levar até ela (04/12/2026, MEL-1065). */
    compartilhadaPorId: string | null;
    /**
     * Quantos arquivos desta pasta (fora a lixeira) alguém do cliente já abriu
     * ou baixou pelo portal — pelo registro de acessos (`DriveFileAccess`).
     * `null` quando o cliente não vê a pasta: aí a conta não se faz.
     */
    abertosPeloCliente: number | null;
  } | null;
  /** Da raiz até a pasta aberta, inclusive. */
  caminho: { id: string; nome: string }[];
  /**
   * As pastas do primeiro nível, na ordem do modelo, para os atalhos da barra
   * (18/12/2026, MEL-1476, D3). Vazia no primeiro nível, onde a lista já é isso.
   */
  atalhos?: AtalhoDaPasta[];
  subpastas: PastaNaTela[];
  /** A coluna clicada; `null` é a ordem de sempre (as pastas do modelo primeiro, e o nome). */
  ordem: Ordem<ColunaDaPasta> | null;
  /** Só os da página aberta; o total da pasta está em `paginacao`. */
  arquivos: ArquivoNaTela[];
  paginacao: Paginacao;
  /** Pode enviar, criar pasta, renomear, mover e excluir aqui. */
  podeMexer: boolean;
  /** Os setores ativos, com que dá para compartilhar uma pasta; vazia para quem não mexe. */
  setores: SetorNaTela[];
  /** Os códigos dos setores que quem vê pode tirar da lista de uma pasta. */
  setoresQuePodeTirar: string[];
  /** Muda os setores das pastas do modelo, empresa por empresa: só o administrador. */
  podeSetorDaCasa: boolean;
  /** As pastas do caminho que têm lista de setores, de cima para baixo, com a aberta. */
  listasDoCaminho: ListaDeCima[];
  destinos: DestinoNaTela[];
  uso: { arquivos: number; bytes: number };
  /**
   * A nota sigilosa dos arquivos (MIG-1120, passo C): `null` (ou ausente) para
   * quem não é da Controladoria — aí nada da nota aparece.
   */
  notaSigilosa?: { podeEditar: boolean } | null;
  /** Hoje em Brasília, "AAAA-MM-DD" — para o selo do vencimento sair igual no servidor e no navegador. */
  hoje: string;
  /** O limite por arquivo do envio, em bytes: 100 MB com os Arquivos no bucket, 10 MB no disco. */
  tamanhoMaximo: number;
  /** As regras automáticas (15/12/2026, FUN-1335): `null` (ou ausente) para quem ainda não as vê. */
  regras?: RegrasNaTela | null;
  /**
   * As pastas que a pessoa fixou no início dos Arquivos (18/12/2026, MEL-1477,
   * H1), para o "Fixar" e o "Desafixar" do "⋯". Ausente onde não se fixa.
   */
  fixadas?: string[];
  /**
   * Detalhes ou Grade (18/12/2026, MEL-1478, I3), lembrado pela pessoa nesta
   * pasta. Ausente onde não se escolhe (a ficha da empresa): fica em Detalhes.
   */
  exibicao?: ExibicaoNaTela;
};

/** Quantos arquivos a setinha ▸ traz de cada vez (18/12/2026, MEL-1477, E1); o resto vem no "Mostrar mais". */
export const ARQUIVOS_AO_EXPANDIR = 50;

/**
 * O que a setinha ▸ abre embaixo de uma pasta, na própria lista (18/12/2026,
 * MEL-1477, E1): as subpastas, todas, e os arquivos de `desde` em diante (até
 * `ARQUIVOS_AO_EXPANDIR`), na ordem da lista. `total` é o de arquivos da pasta.
 */
export type FilhosNaTela = {
  pastaId: string;
  subpastas: PastaNaTela[];
  arquivos: ArquivoNaTela[];
  desde: number;
  total: number;
  /** Pode enviar, mover e excluir nesta pasta (as regras de `podeMexerNoCaminho`). */
  podeMexer: boolean;
  /** O cliente vê esta pasta pelo portal (ela ou uma de cima está compartilhada). */
  clienteVe: boolean;
};

/** Uma pasta do primeiro nível nos atalhos da barra (D3). `novos`: só "Enviados pelo cliente". */
export type AtalhoDaPasta = { id: string; nome: string; daCasa: boolean; enviados: boolean; novos: number };

/** Quantos atalhos ficam à vista; o resto vai para o "Mais" (a 41 tem empresas com muitas pastas). */
export const ATALHOS_A_VISTA = 6;

/**
 * Os atalhos à vista e os do "Mais" (D3, com a observação do Kauan: sem poluir a
 * barra). À vista, as pastas do modelo, na ordem dele, e "Enviados pelo
 * cliente" sempre; as que a equipe criou no primeiro nível vão para o "Mais",
 * como as do modelo que passarem do limite.
 */
export function separarAtalhos(atalhos: readonly AtalhoDaPasta[], limite = ATALHOS_A_VISTA): { aVista: AtalhoDaPasta[]; mais: AtalhoDaPasta[] } {
  const enviados = atalhos.filter((a) => a.enviados);
  const doModelo = atalhos.filter((a) => a.daCasa && !a.enviados).slice(0, Math.max(0, limite - enviados.length));
  const aVista = atalhos.filter((a) => a.enviados || doModelo.includes(a));
  return { aVista, mais: atalhos.filter((a) => !aVista.includes(a)) };
}

/** Resultado de uma busca por nome dentro de uma empresa (ou das pastas internas). */
export type ResultadoDaBusca = ArquivoNaTela & { pastaId: string; pastaRotulo: string };

/** O arquivo é o PDF de uma guia ou o comprovante de uma certidão emitida pelo Connect. */
export type VinculoDoArquivo = "guia" | "certidao";

/** Um arquivo achado na busca em todas as empresas (09/11/2026, src/lib/drive/busca.ts). */
export type ArquivoAchado = {
  id: string;
  nome: string;
  tamanho: number;
  /** PDF ou imagem: abre no navegador em vez de baixar. */
  previa: boolean;
  modificadoEm: string;
  /** A dona da pasta; `null` nas pastas internas do escritório. */
  empresa: { id: string; nome: string; cnpj: string | null } | null;
  pastaId: string;
  /** "Fiscal › 2026": o caminho da pasta, da raiz da empresa até ela. */
  pastaRotulo: string;
  vinculo: VinculoDoArquivo | null;
};

/**
 * Uma empresa na lista do início dos Arquivos e no grupo "Empresas" da busca
 * (16/11/2026, melhoria-716): o que a linha mostra.
 */
export type EmpresaNaTela = {
  id: string;
  nome: string;
  cnpj: string | null;
  /** Arquivos + "Do Connect": o número da etiqueta. */
  documentos: number;
  /** Envios do cliente que ninguém da equipe abriu ainda. */
  novos: number;
  /** Quando chegou o último arquivo; `null` sem nenhum. */
  ultimoEm: string | null;
};

/** O nome da raiz das pastas que não são de nenhuma empresa. */
export const ROTULO_DAS_INTERNAS = "Pastas do escritório";

/** Onde abre a pasta do arquivo achado: nos Arquivos da empresa, ou nas pastas do escritório. */
export function enderecoDoAchado(a: Pick<ArquivoAchado, "empresa" | "pastaId">): string {
  return enderecoDaPasta(a.empresa ? `/arquivos/empresa/${a.empresa.id}` : "/arquivos/internas", a.pastaId);
}

/** O nome do campo "Guardar também em Arquivos" nos formulários dos módulos (lido por src/lib/drive/guardarTambem.ts). */
export const CAMPO_DA_PASTA = "guardarEmPasta";

/** O endereço de uma pasta, na tela da equipe. `base` é a tela onde o navegador está montado. */
export function enderecoDaPasta(base: string, pastaId: string | null, extra?: Record<string, string>): string {
  const params = new URLSearchParams(extra);
  if (pastaId) params.set("pasta", pastaId);
  const q = params.toString();
  return q ? `${base}${base.includes("?") ? "&" : "?"}${q}` : base;
}

/** Para onde leva o "Voltar" de uma pasta: a de cima, ou a raiz da empresa. */
export function pastaDeCima(dados: Pick<NavegadorNaTela, "caminho">, rotuloDaRaiz: string): { id: string | null; nome: string } {
  const cima = dados.caminho.at(-2);
  return cima ? { id: cima.id, nome: cima.nome } : { id: null, nome: rotuloDaRaiz };
}

/**
 * A trilha das pastas: a raiz ("Pastas do escritório", o nome da empresa) e o
 * caminho até a pasta aberta, que é o item sem link.
 */
export function trilhaDaPasta(
  dados: Pick<NavegadorNaTela, "pasta" | "caminho">,
  base: string,
  rotuloDaRaiz: string,
  extra?: Record<string, string>
): { label: string; href?: string; truncate?: boolean }[] {
  return [
    { label: rotuloDaRaiz, href: dados.pasta ? enderecoDaPasta(base, null, extra) : undefined, truncate: true },
    ...dados.caminho.map((p, i) => ({
      label: p.nome,
      href: i < dados.caminho.length - 1 ? enderecoDaPasta(base, p.id, extra) : undefined,
      truncate: true,
    })),
  ];
}

/**
 * Quem vê a pasta, como o botão da barra diz (04/12/2026, MEL-1065,
 * alternativa A — "o botão diz o estado"): só a equipe, no portal do cliente
 * (a própria pasta, ou "Enviados pelo cliente", que fica sempre lá) ou no
 * portal por uma pasta de cima.
 */
export type EstadoDeQuemVe = "equipe" | "portal" | "herdada";

export function estadoDeQuemVe(p: { compartilhada: boolean; compartilhadaPor: string | null; enviados: boolean }): EstadoDeQuemVe {
  if (p.compartilhada || p.enviados) return "portal";
  return p.compartilhadaPor ? "herdada" : "equipe";
}

/**
 * A linha "O cliente abriu N dos M arquivos." do "Quem vê". `null` quando não
 * há o que dizer: o cliente não vê a pasta (`abertos` nulo) ou ela não tem arquivo.
 */
export function fraseDosAbertos(abertos: number | null, total: number): string | null {
  if (abertos === null || total <= 0) return null;
  if (total === 1) return abertos > 0 ? "O cliente abriu o arquivo desta pasta." : "O cliente ainda não abriu o arquivo desta pasta.";
  if (abertos === 0) return `O cliente ainda não abriu nenhum dos ${total} arquivos.`;
  return `O cliente abriu ${Math.min(abertos, total)} dos ${total} arquivos.`;
}

const contar = (n: number, um: string, varios: string) => `${formatarNumero(n, 0)} ${n === 1 ? um : varios}`;

/** "1.234 arquivos": a contagem sempre diz do quê (17/12/2026). */
export const rotuloDeArquivos = (n: number) => contar(n, "arquivo", "arquivos");

/** O que há numa pasta: os arquivos dela e das de dentro, e quantas pastas há dentro. */
export type ConteudoDaPasta = { arquivos: number; pastas: number };

const TIPOS: [RegExp, string][] = [
  [/^pdf$/, "Documento PDF"],
  [/^(xls|xlsx|xlsm|ods)$/, "Planilha"],
  [/^csv$/, "Planilha CSV"],
  [/^(doc|docx|odt|rtf)$/, "Documento de texto"],
  [/^(ppt|pptx)$/, "Apresentação"],
  [/^(png|jpe?g|gif|webp|bmp|tiff?|heic)$/, "Imagem"],
  [/^xml$/, "Arquivo XML"],
  [/^txt$/, "Arquivo de texto"],
  [/^(zip|rar|7z)$/, "Pasta compactada"],
  [/^(eml|msg)$/, "E-mail"],
];

/** A coluna "Tipo", como o Explorador escreve: "Documento PDF", "Planilha", "Arquivo REC". */
export function tipoDoArquivo(nome: string): string {
  const ext = extensaoDe(nome);
  return TIPOS.find(([r]) => r.test(ext.toLowerCase()))?.[1] ?? (ext ? `Arquivo ${ext}` : "Arquivo");
}

/**
 * As pastas pela coluna clicada; elas ficam sempre antes dos arquivos, como no
 * Explorador. Sem coluna (ou por tipo e por quem enviou, que pasta não tem),
 * ficam como vieram.
 */
export function ordenarSubpastas(pastas: readonly PastaNaTela[], ordem: Ordem<ColunaDaPasta> | null): PastaNaTela[] {
  if (!ordem || ordem.por === "tipo" || ordem.por === "enviadoPor") return [...pastas];
  const sinal = ordem.sentido === "asc" ? 1 : -1;
  const porNome = (a: PastaNaTela, b: PastaNaTela) => a.nome.localeCompare(b.nome, "pt-BR", { sensitivity: "base", numeric: true });
  return [...pastas].sort((a, b) => {
    if (ordem.por === "nome") return sinal * porNome(a, b);
    const dif = ordem.por === "tamanho" ? a.conteudo.arquivos - b.conteudo.arquivos : (a.modificadoEm ?? "").localeCompare(b.modificadoEm ?? "");
    return sinal * dif || porNome(a, b);
  });
}

/**
 * "128 arquivos em 4 pastas", "12 arquivos", "4 pastas, sem arquivos", "Vazia".
 * Era um número só, que somava pastas e arquivos do primeiro nível, e não dava
 * para saber o que contava (17/12/2026, MEL-1403).
 */
export function rotuloDoConteudo({ arquivos, pastas }: ConteudoDaPasta): string {
  if (arquivos === 0 && pastas === 0) return "Vazia";
  if (pastas === 0) return rotuloDeArquivos(arquivos);
  const dePastas = contar(pastas, "pasta", "pastas");
  return arquivos === 0 ? `${dePastas}, sem arquivos` : `${rotuloDeArquivos(arquivos)} em ${dePastas}`;
}

/** "4 pastas e 12 arquivos": o que a lista aberta mostra, só deste nível. */
export function rotuloDaLista(pastas: number, arquivos: number): string {
  return [...(pastas > 0 ? [contar(pastas, "pasta", "pastas")] : []), ...(arquivos > 0 ? [rotuloDeArquivos(arquivos)] : [])].join(" e ") || "Vazia";
}

/** A data do arquivo mais novo de cada pasta de `raizes`, contando as de dentro. */
export function maisNovoDasPastas(raizes: readonly string[], pastas: readonly { id: string; parentId: string | null }[], datas: ReadonlyMap<string, Date | null>): Map<string, Date> {
  const pai = new Map(pastas.map((p) => [p.id, p.parentId]));
  const alvo = new Set(raizes);
  const saida = new Map<string, Date>();
  for (const [folderId, data] of datas) {
    if (!data || !pai.has(folderId)) continue;
    const vistas = new Set<string>();
    for (let id: string | null | undefined = folderId; id && !vistas.has(id); id = pai.get(id)) {
      vistas.add(id);
      if (!alvo.has(id)) continue;
      const atual = saida.get(id);
      if (!atual || data > atual) saida.set(id, data);
      break;
    }
  }
  return saida;
}

/**
 * O conteúdo de cada pasta de `raizes`, descendo até o fim. `pastas` são só as
 * que quem pede vê: a pasta de outro setor não entra na conta.
 */
export function conteudoDasPastas(raizes: readonly string[], pastas: readonly { id: string; parentId: string | null }[], arquivos: ReadonlyMap<string, number>): Map<string, ConteudoDaPasta> {
  const filhas = new Map<string, string[]>();
  for (const p of pastas) if (p.parentId) filhas.set(p.parentId, [...(filhas.get(p.parentId) ?? []), p.id]);
  return new Map(
    raizes.map((raiz) => {
      const c = { arquivos: arquivos.get(raiz) ?? 0, pastas: 0 };
      const vistas = new Set([raiz]);
      const pilha = [...(filhas.get(raiz) ?? [])];
      for (let id = pilha.pop(); id !== undefined; id = pilha.pop()) {
        if (vistas.has(id)) continue;
        vistas.add(id);
        c.pastas += 1;
        c.arquivos += arquivos.get(id) ?? 0;
        pilha.push(...(filhas.get(id) ?? []));
      }
      return [raiz, c];
    })
  );
}

const DOIS = (n: number) => String(n).padStart(2, "0");

/** O dia anterior a "AAAA-MM-DD", no mesmo formato. */
function vespera(dia: string): string {
  const d = new Date(`${dia}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/**
 * A data das listas dos Arquivos como o olho lê (18/12/2026, MEL-1476, A1):
 * "Hoje, 09:42", "Ontem, 16:02", "12/12, 11:30" no ano, "05/03/2025" antes.
 * `hoje` é o dia em Brasília ("AAAA-MM-DD"), que vem do servidor: assim o
 * texto sai igual no servidor e no navegador. `deHoje` acende a data na tela.
 */
export function dataRelativa(iso: string, hoje: string): { texto: string; deHoje: boolean } {
  const p = saoPauloParts(new Date(iso));
  const hora = `${DOIS(p.hour)}:${DOIS(p.minute)}`;
  if (p.dateKey === hoje) return { texto: `Hoje, ${hora}`, deHoje: true };
  if (p.dateKey === vespera(hoje)) return { texto: `Ontem, ${hora}`, deHoje: false };
  if (String(p.year) === hoje.slice(0, 4)) return { texto: `${DOIS(p.day)}/${DOIS(p.month)}, ${hora}`, deHoje: false };
  return { texto: `${DOIS(p.day)}/${DOIS(p.month)}/${p.year}`, deHoje: false };
}

const TIPOS_CURTOS: [RegExp, string][] = [
  [/^(xls|xlsx|xlsm|ods|csv)$/, "Planilha"],
  [/^(doc|docx|odt|rtf)$/, "Word"],
  [/^(ppt|pptx)$/, "Apresentação"],
  [/^(png|jpe?g|gif|webp|bmp|tiff?|heic)$/, "Imagem"],
  [/^(zip|rar|7z)$/, "Compactado"],
  [/^(eml|msg)$/, "E-mail"],
];

/**
 * O tipo curto da coluna "Tipo" (18/12/2026, MEL-1476, F1): "PDF", "XML",
 * "Planilha", "Imagem" — a extensão em maiúsculas quando não há nome melhor. O
 * longo ("Documento PDF") vai na dica.
 */
export function tipoCurto(nome: string): string {
  const ext = extensaoDe(nome).toLowerCase();
  return TIPOS_CURTOS.find(([r]) => r.test(ext))?.[1] ?? (ext ? ext.toUpperCase().slice(0, 8) : "Arquivo");
}
