"use client";

import Link from "next/link";
import type { CSSProperties, HTMLAttributes, ReactNode } from "react";
import {
  Blocks,
  CalendarClock,
  ChevronDown,
  ChevronRight,
  Download,
  Eye,
  Folder,
  FolderInput,
  FolderLock,
  FolderOpen,
  KeyRound,
  Lock,
  MoveRight,
  Pencil,
  RotateCcw,
  Share2,
  Star,
  StarOff,
  Trash2,
  Wand2,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Carregando } from "@/components/ui/Carregando";
import { COLUNA_PELO_CONTEUDO } from "@/components/shared/ListaResponsiva";
import { Checkbox } from "@/components/ui/Checkbox";
import { IconButton } from "@/components/ui/IconButton";
import { MenuDeMaisAcoes } from "@/components/ui/MenuDeMaisAcoes";
import { ItemDoMenu } from "@/components/ui/Popover";
import { Selo } from "@/components/ui/Selo";
import { formatarBytes } from "@/lib/fileSize";
import { formatCalendarDate, formatInstantDateTime } from "@/lib/format";
import { situacaoDoVencimento } from "@/lib/drive/regras";
import { ARQUIVOS_AO_EXPANDIR, dataRelativa, rotuloDeArquivos, rotuloDoConteudo, seloDosSetores, tipoCurto, tipoDoArquivo, type ArquivoNaTela, type PastaNaTela } from "@/lib/drive/tela";
import { IconeDoArquivo } from "@/components/shared/IconeDoArquivo";
import { SeloDeQuemVe } from "./QuemVeAPasta";
import { SeloDaSituacao } from "./RegrasDaPasta";

const QUANDO: Intl.DateTimeFormatOptions = { dateStyle: "short", timeStyle: "short" };
const quando = (iso: string) => formatInstantDateTime(new Date(iso), QUANDO);

/** Tudo à esquerda, como no Explorador: o nome com o ícone e as colunas curtas ao lado. */
export const COLUNA_DO_NOME = "c41-a-esquerda";
export const COLUNA_CURTA = `${COLUNA_PELO_CONTEUDO} c41-a-esquerda`;
const VALOR = `${COLUNA_CURTA} text-fg-secondary`;
/** O nome abre pela linha inteira; a caixa, os selos com dica e o "⋯" ficam por cima. */
const LINHA_INTEIRA = "after:absolute after:inset-0 after:content-['']";
const POR_CIMA = "relative z-10";
/** A coluna Tamanho, alinhada pela direita como no Explorador (18/12/2026, MEL-1476, F1). */
export const COLUNA_DO_TAMANHO = `${COLUNA_PELO_CONTEUDO} c41-a-direita`;
/**
 * O "Baixar" e o "⋯" da linha aparecem ao passar o mouse ou com o foco dentro
 * (F1): a lista fica limpa, e o teclado continua chegando neles (o Tab passa
 * pelos botões, que acendem com o foco). Onde não há mouse (toque), ficam à vista.
 */
const ACOES_DA_LINHA = `${POR_CIMA} inline-flex items-center gap-0.5 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover/linha:opacity-100 [@media(hover:hover)]:focus-within:opacity-100 transition-opacity`;

/** A data da coluna "Data de modificação": "Hoje, 09:42", com a data inteira na dica (A1). */
function DataDaLinha({ iso, hoje }: { iso: string | null; hoje: string }) {
  if (!iso) return <>—</>;
  const { texto, deHoje } = dataRelativa(iso, hoje);
  return (
    <span className={`${POR_CIMA} ${deHoje ? "text-fg" : ""}`} data-dica={quando(iso)}>
      {texto}
    </span>
  );
}

/**
 * O que a linha leva da lista com a setinha ▸ (18/12/2026, MEL-1477, E1): o
 * nível (o recuo), a setinha ou o espaço dela, os atributos da linha (o nível e
 * o "aberta" do `treegrid`, e o arrastar e soltar do G1) e o destaque de
 * quando algo está sendo solto em cima dela.
 */
export type DaArvore = {
  /** 1 no nível de cima. */
  nivel?: number;
  /** A setinha (`SetaDaPasta`) ou o espaço dela, para os nomes alinharem. */
  seta?: ReactNode;
  linha?: HTMLAttributes<HTMLElement> & { [dado: `data-${string}`]: string | undefined };
  /** Algo está sendo arrastado por cima desta pasta (G1). */
  alvo?: boolean;
};

/** O recuo do nome pelo nível (`.c41-recuo` do globals.css): um passo por pasta de cima. */
function recuo(nivel = 1): { className: string; style: CSSProperties } {
  return { className: "c41-recuo", style: { "--nivel": Math.max(0, nivel - 1) } as CSSProperties };
}

/** A cor da linha: a marcada e o alvo de soltar (G1) acendem. */
const corDaLinha = (escolhido: boolean | null, alvo?: boolean) => (alvo ? "bg-brand/12 outline-2 -outline-offset-2 outline-brand" : escolhido ? "bg-brand/8" : "");

/**
 * A setinha ▸/▾ da pasta (E1): abre na própria lista o que está dentro. No
 * celular, o alvo de toque tem 44 px. O nome continua entrando na pasta.
 */
export function SetaDaPasta({ nome, aberta, onAlternar }: { nome: string; aberta: boolean; onAlternar: () => void }) {
  return (
    <span className={POR_CIMA}>
      <IconButton
        size="sm"
        variant="ghost"
        className="max-md:size-11"
        aria-expanded={aberta}
        aria-label={aberta ? `Fechar “${nome}” na lista` : `Abrir “${nome}” na lista`}
        tabIndex={-1}
        onClick={onAlternar}
      >
        {aberta ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
      </IconButton>
    </span>
  );
}

/** O lugar da setinha na linha sem ela (arquivo, pasta vazia): os nomes do mesmo nível ficam alinhados. */
export function SemSeta() {
  return <span className="w-7 shrink-0 max-md:hidden" aria-hidden />;
}

/** Abrir no navegador (PDF, imagem) ou baixar. */
export function enderecoDoArquivo(a: { id: string; previa: boolean }, baixar = false): string {
  return `/api/arquivos/${a.id}${a.previa && !baixar ? "?ver=1" : ""}`;
}

export type DaPasta = DaArvore & {
  pasta: PastaNaTela;
  /** Aberta pela setinha: o ícone vira a pasta aberta. */
  aberta?: boolean;
  /** Fixada no topo dos Arquivos (H1); `undefined` onde não se fixa. */
  fixada?: boolean;
  onFixar?: () => void;
  href: string;
  hoje: string;
  podeMexer: boolean;
  naEmpresa: boolean;
  /** Na seleção das ações em lote (desde 18/12/2026, MEL-1476, F1, a pasta também se marca); `null` sem seleção. */
  escolhido: boolean | null;
  onEscolher: () => void;
  /** A pasta de cima que já leva esta ao portal, quando há. */
  portalPor: string | null;
  onRenomear: () => void;
  onMover: () => void;
  onCompartilhar: () => void;
  onExcluir: () => void;
};

export function IconeDaPasta({ pasta, aberta, size = 18 }: { pasta: PastaNaTela; aberta?: boolean; size?: number }) {
  const Icone = pasta.enviados ? FolderInput : pasta.setores.length > 0 ? FolderLock : aberta ? FolderOpen : Folder;
  return <Icone size={size} className="shrink-0 text-brand" aria-hidden />;
}

export function SelosDaPasta({ pasta, naEmpresa, portalPor }: Pick<DaPasta, "pasta" | "naEmpresa" | "portalPor">) {
  const comSetores = pasta.setores.length > 0;
  const quemVe = { compartilhada: pasta.compartilhada, compartilhadaPor: pasta.compartilhada ? null : portalPor, enviados: pasta.enviados };
  // Na lista, só o que foge do comum: a pasta que o cliente vê. "Só a equipe" em
  // toda linha não dizia nada; fica na barra da pasta aberta.
  const mostrarQuemVe = naEmpresa && (quemVe.compartilhada || !!quemVe.compartilhadaPor || pasta.enviados);
  return (
    <>
      {mostrarQuemVe && <SeloDeQuemVe pasta={quemVe} />}
      {pasta.comRegra && (
        <Selo tom="marca" icone={<Wand2 />} dica="O que chegar nesta pasta passa pela regra automática dela.">
          Com regra
        </Selo>
      )}
      {comSetores && (
        <Selo tom="atencao" icone={<Lock />}>
          {seloDosSetores(pasta.setores)}
        </Selo>
      )}
    </>
  );
}

export function MenuDaPasta({ pasta, podeMexer, fixada, onFixar, onRenomear, onMover, onCompartilhar, onExcluir }: DaPasta) {
  return (
    <MenuDeMaisAcoes fechaAoEscolher rotulo={`Ações da pasta ${pasta.nome}`} sempreMenu>
      {onFixar && (
        <ItemDoMenu icone={fixada ? <StarOff size={14} /> : <Star size={14} />} onClick={onFixar}>
          {fixada ? "Desafixar do início" : "Fixar no início"}
        </ItemDoMenu>
      )}
      {podeMexer && (
        <ItemDoMenu icone={<Share2 size={14} />} onClick={onCompartilhar}>
          Compartilhar
        </ItemDoMenu>
      )}
      {podeMexer && !pasta.daCasa && (
        <>
          <ItemDoMenu icone={<Pencil size={14} />} onClick={onRenomear}>
            Renomear
          </ItemDoMenu>
          <ItemDoMenu icone={<MoveRight size={14} />} onClick={onMover}>
            Mover
          </ItemDoMenu>
          <ItemDoMenu icone={<Trash2 size={14} />} danger onClick={onExcluir}>
            Mandar para a lixeira
          </ItemDoMenu>
        </>
      )}
    </MenuDeMaisAcoes>
  );
}

/** A caixa de escolher da linha, por cima do link que abre. */
function CaixaDaLinha({ escolhido, onEscolher, nome }: { escolhido: boolean; onEscolher: () => void; nome: string }) {
  return (
    <td className={COLUNA_CURTA}>
      <div className={`${POR_CIMA} flex`}>
        <Checkbox checked={escolhido} onChange={onEscolher} aria-label={`Selecionar ${nome}`} />
      </div>
    </td>
  );
}

/**
 * A pasta na lista, no jeito "Detalhes" do Explorador (18/12/2026, MEL-1476,
 * F1): a quantidade vai miúda ao lado do nome ("238 arquivos"), a coluna
 * Tamanho é só de arquivo ("—"), e o tipo é curto ("Pasta").
 */
export function LinhaDaPasta(p: DaPasta) {
  const { pasta, escolhido } = p;
  const r = recuo(p.nivel);
  return (
    <tr {...p.linha} className={`group/linha relative ${corDaLinha(escolhido, p.alvo)}`}>
      {escolhido !== null && <CaixaDaLinha escolhido={escolhido} onEscolher={p.onEscolher} nome={pasta.nome} />}
      <td className={COLUNA_DO_NOME}>
        <div className={`flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 ${r.className}`} style={r.style}>
          {p.seta}
          <IconeDaPasta pasta={pasta} aberta={p.aberta} />
          <Link href={p.href} data-foco className={`min-w-0 font-medium text-fg hover:text-brand ${LINHA_INTEIRA}`}>
            {pasta.nome}
          </Link>
          <span className="text-helper text-fg-muted tabular-nums" data-dica={rotuloDoConteudo(pasta.conteudo)}>
            {pasta.conteudo.arquivos > 0 ? rotuloDeArquivos(pasta.conteudo.arquivos) : pasta.conteudo.pastas > 0 ? "sem arquivos" : "vazia"}
          </span>
          <span className={`${POR_CIMA} inline-flex flex-wrap items-center gap-1.5`}>
            <SelosDaPasta {...p} />
          </span>
        </div>
      </td>
      <td className={VALOR}>
        <DataDaLinha iso={pasta.modificadoEm} hoje={p.hoje} />
      </td>
      <td className={VALOR}>Pasta</td>
      <td className={`${COLUNA_DO_TAMANHO} text-fg-muted`}>—</td>
      <td className={`${VALOR} max-xl:hidden`}>—</td>
      <td className={COLUNA_PELO_CONTEUDO}>
        {(p.podeMexer || p.onFixar) && (
          <div className={ACOES_DA_LINHA}>
            <MenuDaPasta {...p} />
          </div>
        )}
      </td>
    </tr>
  );
}

/** A linha da pasta no celular. */
export function LinhaDaPastaNoCelular(p: DaPasta) {
  const { pasta, escolhido } = p;
  const r = recuo(p.nivel);
  return (
    <li {...p.linha} className={`relative flex items-center gap-3 px-3 py-2.5 ${r.className} ${corDaLinha(escolhido, p.alvo)}`} style={r.style}>
      {escolhido !== null && (
        <div className={POR_CIMA}>
          <Checkbox checked={escolhido} onChange={p.onEscolher} aria-label={`Selecionar ${pasta.nome}`} className="shrink-0" />
        </div>
      )}
      {p.seta}
      <IconeDaPasta pasta={pasta} aberta={p.aberta} />
      <div className="min-w-0 flex-1">
        <Link href={p.href} className={`block wrap-anywhere text-ui font-medium text-fg ${LINHA_INTEIRA}`}>
          {pasta.nome}
        </Link>
        <p className="text-helper text-fg-secondary tabular-nums">{rotuloDoConteudo(pasta.conteudo)}</p>
        <div className={`${POR_CIMA} flex flex-wrap items-center gap-1.5 empty:hidden`}>
          <SelosDaPasta {...p} />
        </div>
      </div>
      {(p.podeMexer || p.onFixar) && (
        <div className={POR_CIMA}>
          <MenuDaPasta {...p} />
        </div>
      )}
    </li>
  );
}

export type DoArquivo = DaArvore & {
  arquivo: ArquivoNaTela;
  hoje: string;
  podeMexer: boolean;
  /** Na seleção das ações em lote; `null` quando a lista não tem seleção. */
  escolhido: boolean | null;
  onEscolher: () => void;
  /** A pasta está no portal: vale mostrar se o cliente abriu. */
  mostrarCliente: boolean;
  /** Só para a Controladoria (MIG-1120, passo C); `null` para os outros setores, e nada da nota aparece. */
  notaSigilosa: { podeEditar: boolean } | null;
  onNotaSigilosa: (modo: "ver" | "editar") => void;
  onRenomear: () => void;
  onVencimento: () => void;
  onMover: () => void;
  onExcluir: () => void;
  /** A regra da pasta deixou o arquivo para revisão ou como duplicado: põe de novo na fila. */
  onTentarDeNovo?: () => void;
  /**
   * Abre a prévia ao lado da lista (18/12/2026, MEL-1478): o clique no nome
   * mostra o arquivo sem sair dos Arquivos. Ctrl/⌘ ou o botão do meio continuam
   * abrindo numa aba nova, pelo link.
   */
  onAbrir?: () => void;
};

export const quemMandou = (a: ArquivoNaTela) => (a.peloCliente ? "Cliente" : a.enviadoPor ?? "—");

/** O clique simples (sem Ctrl, ⌘, Shift nem o botão do meio) abre a prévia; o resto fica com o link. */
export function cliqueAbrePrevia(e: { button: number; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }): boolean {
  return e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey;
}

function NomeDoArquivo({ arquivo, className, onAbrir }: { arquivo: ArquivoNaTela; className: string; onAbrir?: () => void }) {
  return (
    <a
      data-foco
      href={enderecoDoArquivo(arquivo)}
      target={arquivo.previa ? "_blank" : undefined}
      rel="noreferrer"
      onClick={
        onAbrir
          ? (e) => {
              if (!cliqueAbrePrevia(e)) return;
              e.preventDefault();
              onAbrir();
            }
          : undefined
      }
      // O que o clique faz vai no nome acessível (auditoria de UX, 30/10/2026).
      aria-label={`${onAbrir ? "Ver a prévia de" : arquivo.previa ? "Abrir" : "Baixar"} ${arquivo.nome}`}
      className={`min-w-0 font-medium text-fg hover:text-brand ${LINHA_INTEIRA} ${className}`}
    >
      {arquivo.nome}
    </a>
  );
}

export function SelosDoArquivo({ arquivo, hoje, notaSigilosa, mostrarCliente }: Pick<DoArquivo, "arquivo" | "hoje" | "notaSigilosa" | "mostrarCliente">) {
  const vencimento = situacaoDoVencimento(arquivo.venceEm, hoje);
  const data = arquivo.venceEm ? formatCalendarDate(new Date(`${arquivo.venceEm}T00:00:00Z`)) : null;
  return (
    <>
      {vencimento && (
        <Selo tom={vencimento === "vencido" ? "perigo" : vencimento === "vence-logo" ? "atencao" : "neutro"} icone={<CalendarClock />}>
          {vencimento === "vencido" ? `Venceu ${data}` : `Vence ${data}`}
        </Selo>
      )}
      {/* A regra da pasta (FUN-1335): só o que pede atenção, com o motivo na dica. */}
      {arquivo.regra && <SeloDaSituacao situacao={arquivo.regra.situacao} motivo={arquivo.regra.motivo} />}
      {notaSigilosa && arquivo.temNotaSigilosa && (
        <Selo tom="neutro" icone={<KeyRound />} dica="O nome original deste arquivo está guardado como nota sigilosa. Só a Controladoria vê.">
          Tem nota sigilosa
        </Selo>
      )}
      {mostrarCliente &&
        (arquivo.acessosDoCliente === 0 ? (
          <Selo tom="atencao" dica="Ninguém do cliente abriu ou baixou este arquivo pelo portal ainda.">
            Cliente não abriu
          </Selo>
        ) : (
          <Selo tom="sucesso" className="tabular-nums" dica={arquivo.ultimoAcessoDoCliente ? `Última vez em ${quando(arquivo.ultimoAcessoDoCliente)}, pelo portal.` : undefined}>
            Cliente abriu {arquivo.acessosDoCliente}×
          </Selo>
        ))}
    </>
  );
}

export function MenuDoArquivo({ arquivo, podeMexer, notaSigilosa, onNotaSigilosa, onRenomear, onVencimento, onMover, onExcluir, onTentarDeNovo }: DoArquivo) {
  return (
    <MenuDeMaisAcoes fechaAoEscolher rotulo={`Ações do arquivo ${arquivo.nome}`}>
      {arquivo.previa && (
        <ItemDoMenu icone={<Eye size={14} />} href={enderecoDoArquivo(arquivo)}>
          Abrir
        </ItemDoMenu>
      )}
      <ItemDoMenu icone={<Download size={14} />} href={enderecoDoArquivo(arquivo, true)}>
        Baixar
      </ItemDoMenu>
      {notaSigilosa && arquivo.temNotaSigilosa && (
        <ItemDoMenu icone={<KeyRound size={14} />} onClick={() => onNotaSigilosa("ver")}>
          Ver nota sigilosa
        </ItemDoMenu>
      )}
      {notaSigilosa?.podeEditar && (
        <ItemDoMenu icone={<Pencil size={14} />} onClick={() => onNotaSigilosa("editar")}>
          {arquivo.temNotaSigilosa ? "Editar nota sigilosa" : "Adicionar nota sigilosa"}
        </ItemDoMenu>
      )}
      {podeMexer && (
        <>
          <ItemDoMenu icone={<Pencil size={14} />} onClick={onRenomear}>
            Renomear
          </ItemDoMenu>
          <ItemDoMenu icone={<CalendarClock size={14} />} onClick={onVencimento}>
            Vencimento
          </ItemDoMenu>
          <ItemDoMenu icone={<MoveRight size={14} />} onClick={onMover}>
            Mover
          </ItemDoMenu>
          {onTentarDeNovo && (
            <ItemDoMenu icone={<RotateCcw size={14} />} onClick={onTentarDeNovo}>
              Tentar de novo na regra
            </ItemDoMenu>
          )}
          <ItemDoMenu icone={<Trash2 size={14} />} danger onClick={onExcluir}>
            Mandar para a lixeira
          </ItemDoMenu>
        </>
      )}
    </MenuDeMaisAcoes>
  );
}

/**
 * O arquivo na lista (F1, 18/12/2026, MEL-1476): data relativa, tipo curto
 * ("PDF", "Planilha", com o longo na dica), tamanho à direita, e o "Baixar"
 * ao lado do "⋯", que aparecem ao passar o mouse.
 */
export function LinhaDoArquivo(p: DoArquivo) {
  const { arquivo, escolhido } = p;
  const r = recuo(p.nivel);
  return (
    <tr {...p.linha} className={`group/linha relative ${corDaLinha(escolhido)}`}>
      {escolhido !== null && <CaixaDaLinha escolhido={escolhido} onEscolher={p.onEscolher} nome={arquivo.nome} />}
      <td className={COLUNA_DO_NOME}>
        <div className={`flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 ${r.className}`} style={r.style}>
          {p.seta}
          <IconeDoArquivo nome={arquivo.nome} />
          <NomeDoArquivo arquivo={arquivo} className="flex-1 basis-40" onAbrir={p.onAbrir} />
          <span className={`${POR_CIMA} inline-flex flex-wrap items-center gap-1.5`}>
            <SelosDoArquivo {...p} />
          </span>
        </div>
      </td>
      <td className={VALOR}>
        <DataDaLinha iso={arquivo.modificadoEm} hoje={p.hoje} />
      </td>
      <td className={VALOR}>
        <span className={POR_CIMA} data-dica={tipoDoArquivo(arquivo.nome)}>
          {tipoCurto(arquivo.nome)}
        </span>
      </td>
      <td className={`${COLUNA_DO_TAMANHO} text-fg-secondary tabular-nums`}>{formatarBytes(arquivo.tamanho)}</td>
      <td className={`${VALOR} max-xl:hidden`}>
        <span className={`${POR_CIMA} block max-w-40 truncate`} data-dica={`${quemMandou(arquivo)}, em ${quando(arquivo.enviadoEm)}`}>
          {quemMandou(arquivo)}
        </span>
      </td>
      <td className={COLUNA_PELO_CONTEUDO}>
        <div className={ACOES_DA_LINHA}>
          <IconButton href={enderecoDoArquivo(arquivo, true)} nativo download size="sm" variant="ghost" aria-label={`Baixar ${arquivo.nome}`} data-dica="Baixar">
            <Download size={15} />
          </IconButton>
          <MenuDoArquivo {...p} />
        </div>
      </td>
    </tr>
  );
}

/** A linha do arquivo no celular. */
export function LinhaDoArquivoNoCelular(p: DoArquivo) {
  const { arquivo, escolhido } = p;
  const r = recuo(p.nivel);
  return (
    <li {...p.linha} className={`relative flex items-center gap-3 px-3 py-2.5 ${r.className} ${corDaLinha(escolhido)}`} style={r.style}>
      {escolhido !== null && (
        <div className={POR_CIMA}>
          <Checkbox checked={escolhido} onChange={p.onEscolher} aria-label={`Selecionar ${arquivo.nome}`} className="shrink-0" />
        </div>
      )}
      <IconeDoArquivo nome={arquivo.nome} />
      <div className="min-w-0 flex-1">
        <NomeDoArquivo arquivo={arquivo} className="block wrap-anywhere text-ui" onAbrir={p.onAbrir} />
        <p className="text-helper text-fg-secondary tabular-nums">
          {[dataRelativa(arquivo.modificadoEm, p.hoje).texto, formatarBytes(arquivo.tamanho), arquivo.peloCliente || arquivo.enviadoPor ? quemMandou(arquivo) : null].filter(Boolean).join(" · ")}
        </p>
        <div className={`${POR_CIMA} flex flex-wrap items-center gap-1.5 empty:hidden`}>
          <SelosDoArquivo {...p} />
        </div>
      </div>
      <div className={POR_CIMA}>
        <MenuDoArquivo {...p} />
      </div>
    </li>
  );
}

/**
 * As linhas de apoio da setinha ▸ (E1), na coluna do nome e no nível dos
 * filhos: "Carregando “Folha”…", o erro com "Tentar de novo" e o "Mostrar mais
 * 47 · Abrir a pasta". As outras colunas ficam vazias — a linha não atravessa
 * a tabela (a regra do `colSpan`, docs/DESIGN-SYSTEM-TABELAS.md).
 */
export type DeApoio = {
  nivel: number;
  /** A lista tem a coluna da caixa de marcar. */
  comCaixa: boolean;
  linha?: DaArvore["linha"];
} & (
  | { tipo: "carregando"; nome: string }
  | { tipo: "erro"; erro: string; onTentarDeNovo: () => void }
  | { tipo: "mais"; nome: string; faltam: number; total: number; carregando: boolean; hrefDaPasta: string; onMostrarMais: () => void }
);

function ConteudoDeApoio(p: DeApoio) {
  if (p.tipo === "carregando") return <Carregando>Carregando “{p.nome}”…</Carregando>;
  if (p.tipo === "erro")
    return (
      <span className="inline-flex flex-wrap items-center gap-2 text-ui text-danger" role="alert">
        {p.erro}
        <Button type="button" variant="linkMuted" size="xs" onClick={p.onTentarDeNovo}>
          Tentar de novo
        </Button>
      </span>
    );
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1 text-ui text-fg-muted tabular-nums">
      <Button type="button" variant="linkMuted" size="xs" data-foco onClick={p.onMostrarMais} loading={p.carregando} loadingLabel="Carregando…">
        Mostrar mais {Math.min(p.faltam, ARQUIVOS_AO_EXPANDIR)}
      </Button>
      <span aria-hidden>·</span>
      <span>
        {rotuloDeArquivos(p.total)} em “{p.nome}”
      </span>
      <span aria-hidden>·</span>
      <Link href={p.hrefDaPasta} className="text-fg-secondary hover:text-brand hover:underline">
        Abrir a pasta
      </Link>
    </span>
  );
}

export function LinhaDeApoio(p: DeApoio) {
  const r = recuo(p.nivel);
  return (
    <tr {...p.linha}>
      {p.comCaixa && <td className={COLUNA_CURTA} />}
      <td className={COLUNA_DO_NOME}>
        <div className={`flex min-w-0 items-center gap-2 ${r.className}`} style={r.style}>
          <SemSeta />
          <ConteudoDeApoio {...p} />
        </div>
      </td>
      <td className={VALOR} />
      <td className={VALOR} />
      <td className={COLUNA_DO_TAMANHO} />
      <td className={`${VALOR} max-xl:hidden`} />
      <td className={COLUNA_PELO_CONTEUDO} />
    </tr>
  );
}

export function LinhaDeApoioNoCelular(p: DeApoio) {
  const r = recuo(p.nivel);
  return (
    <li {...p.linha} className={`flex items-center gap-3 px-3 py-2.5 ${r.className}`} style={r.style}>
      <ConteudoDeApoio {...p} />
    </li>
  );
}

const SO_LEITURA = "Os anexos das solicitações, pendências, processos, envios, transferências, tarefas e contas. Só leitura.";

/** "Do Connect": os anexos que já moram nos módulos, na raiz da empresa. */
export function LinhaDoConnect({ href }: { href: string }) {
  return (
    <tr className="relative">
      <td className={COLUNA_DO_NOME}>
        <div className="flex min-w-0 items-center gap-2">
          <Blocks size={18} className="shrink-0 text-brand" aria-hidden />
          <Link href={href} data-dica={SO_LEITURA} className={`font-medium text-fg hover:text-brand ${LINHA_INTEIRA}`}>
            Do Connect
          </Link>
        </div>
      </td>
      <td className={VALOR}>—</td>
      <td className={VALOR}>Anexos das telas</td>
      <td className={`${COLUNA_DO_TAMANHO} text-fg-muted`}>—</td>
      <td className={`${VALOR} max-xl:hidden`}>—</td>
      <td className={COLUNA_CURTA} />
    </tr>
  );
}

export function LinhaDoConnectNoCelular({ href }: { href: string }) {
  return (
    <li className="relative flex items-center gap-3 px-3 py-2.5">
      <Blocks size={18} className="shrink-0 text-brand" aria-hidden />
      <div className="min-w-0 flex-1">
        <Link href={href} className={`block text-ui font-medium text-fg ${LINHA_INTEIRA}`}>
          Do Connect
        </Link>
        <p className="text-helper text-fg-secondary">{SO_LEITURA}</p>
      </div>
    </li>
  );
}
