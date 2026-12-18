"use client";

import Link from "next/link";
import {
  Blocks,
  CalendarClock,
  Download,
  Eye,
  Folder,
  FolderInput,
  FolderLock,
  KeyRound,
  Lock,
  MoveRight,
  Pencil,
  RotateCcw,
  Share2,
  Trash2,
  Wand2,
} from "lucide-react";
import { COLUNA_PELO_CONTEUDO } from "@/components/shared/ListaResponsiva";
import { Checkbox } from "@/components/ui/Checkbox";
import { MenuDeMaisAcoes } from "@/components/ui/MenuDeMaisAcoes";
import { ItemDoMenu } from "@/components/ui/Popover";
import { Selo } from "@/components/ui/Selo";
import { formatarBytes } from "@/lib/fileSize";
import { formatCalendarDate, formatInstantDateTime } from "@/lib/format";
import { situacaoDoVencimento } from "@/lib/drive/regras";
import { rotuloDoConteudo, seloDosSetores, tipoDoArquivo, type ArquivoNaTela, type PastaNaTela } from "@/lib/drive/tela";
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

/** Abrir no navegador (PDF, imagem) ou baixar. */
export function enderecoDoArquivo(a: { id: string; previa: boolean }, baixar = false): string {
  return `/api/arquivos/${a.id}${a.previa && !baixar ? "?ver=1" : ""}`;
}

type DaPasta = {
  pasta: PastaNaTela;
  href: string;
  podeMexer: boolean;
  naEmpresa: boolean;
  /** Os arquivos da lista têm a caixa de escolher: a pasta guarda o lugar dela. */
  comSelecao: boolean;
  /** A pasta de cima que já leva esta ao portal, quando há. */
  portalPor: string | null;
  onRenomear: () => void;
  onMover: () => void;
  onCompartilhar: () => void;
  onExcluir: () => void;
};

function IconeDaPasta({ pasta }: { pasta: PastaNaTela }) {
  const Icone = pasta.enviados ? FolderInput : pasta.setores.length > 0 ? FolderLock : Folder;
  return <Icone size={18} className="shrink-0 text-brand" aria-hidden />;
}

function SelosDaPasta({ pasta, naEmpresa, portalPor }: Pick<DaPasta, "pasta" | "naEmpresa" | "portalPor">) {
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

function MenuDaPasta({ pasta, onRenomear, onMover, onCompartilhar, onExcluir }: DaPasta) {
  return (
    <MenuDeMaisAcoes fechaAoEscolher rotulo={`Ações da pasta ${pasta.nome}`} sempreMenu>
      <ItemDoMenu icone={<Share2 size={14} />} onClick={onCompartilhar}>
        Compartilhar
      </ItemDoMenu>
      {!pasta.daCasa && (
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

export function LinhaDaPasta(p: DaPasta) {
  const { pasta } = p;
  return (
    <tr className="relative">
      {p.comSelecao && <td className={COLUNA_CURTA} />}
      <td className={COLUNA_DO_NOME}>
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <IconeDaPasta pasta={pasta} />
          <Link href={p.href} className={`min-w-0 font-medium text-fg hover:text-brand ${LINHA_INTEIRA}`}>
            {pasta.nome}
          </Link>
          <span className={`${POR_CIMA} inline-flex flex-wrap items-center gap-1.5`}>
            <SelosDaPasta {...p} />
          </span>
        </div>
      </td>
      <td className={VALOR}>{pasta.modificadoEm ? quando(pasta.modificadoEm) : "—"}</td>
      <td className={VALOR}>Pasta de arquivos</td>
      <td className={VALOR}>{rotuloDoConteudo(pasta.conteudo)}</td>
      <td className={`${VALOR} max-xl:hidden`}>—</td>
      <td className={COLUNA_PELO_CONTEUDO}>
        {p.podeMexer && (
          <div className={`${POR_CIMA} inline-flex`}>
            <MenuDaPasta {...p} />
          </div>
        )}
      </td>
    </tr>
  );
}

/** A linha da pasta no celular. */
export function LinhaDaPastaNoCelular(p: DaPasta) {
  const { pasta } = p;
  return (
    <li className="relative flex items-center gap-3 px-3 py-2.5">
      <IconeDaPasta pasta={pasta} />
      <div className="min-w-0 flex-1">
        <Link href={p.href} className={`block wrap-anywhere text-ui font-medium text-fg ${LINHA_INTEIRA}`}>
          {pasta.nome}
        </Link>
        <p className="text-helper text-fg-secondary tabular-nums">{rotuloDoConteudo(pasta.conteudo)}</p>
        <div className={`${POR_CIMA} flex flex-wrap items-center gap-1.5 empty:hidden`}>
          <SelosDaPasta {...p} />
        </div>
      </div>
      {p.podeMexer && (
        <div className={POR_CIMA}>
          <MenuDaPasta {...p} />
        </div>
      )}
    </li>
  );
}

type DoArquivo = {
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
};

const quemMandou = (a: ArquivoNaTela) => (a.peloCliente ? "Cliente" : a.enviadoPor ?? "—");

function NomeDoArquivo({ arquivo, className }: { arquivo: ArquivoNaTela; className: string }) {
  return (
    <a
      href={enderecoDoArquivo(arquivo)}
      target={arquivo.previa ? "_blank" : undefined}
      rel="noreferrer"
      // O que o clique faz vai no nome acessível (auditoria de UX, 30/10/2026).
      aria-label={`${arquivo.previa ? "Abrir" : "Baixar"} ${arquivo.nome}`}
      className={`min-w-0 font-medium text-fg hover:text-brand ${LINHA_INTEIRA} ${className}`}
    >
      {arquivo.nome}
    </a>
  );
}

function SelosDoArquivo({ arquivo, hoje, notaSigilosa, mostrarCliente }: Pick<DoArquivo, "arquivo" | "hoje" | "notaSigilosa" | "mostrarCliente">) {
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

function MenuDoArquivo({ arquivo, podeMexer, notaSigilosa, onNotaSigilosa, onRenomear, onVencimento, onMover, onExcluir, onTentarDeNovo }: DoArquivo) {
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

export function LinhaDoArquivo(p: DoArquivo) {
  const { arquivo, escolhido } = p;
  return (
    <tr className={`relative ${escolhido ? "bg-brand/8" : ""}`}>
      {escolhido !== null && (
        <td className={COLUNA_CURTA}>
          <div className={`${POR_CIMA} flex`}>
            <Checkbox checked={escolhido} onChange={p.onEscolher} aria-label={`Selecionar ${arquivo.nome}`} />
          </div>
        </td>
      )}
      <td className={COLUNA_DO_NOME}>
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <IconeDoArquivo nome={arquivo.nome} />
          <NomeDoArquivo arquivo={arquivo} className="flex-1 basis-40" />
          <span className={`${POR_CIMA} inline-flex flex-wrap items-center gap-1.5`}>
            <SelosDoArquivo {...p} />
          </span>
        </div>
      </td>
      <td className={VALOR}>{quando(arquivo.modificadoEm)}</td>
      <td className={VALOR}>{tipoDoArquivo(arquivo.nome)}</td>
      <td className={VALOR}>{formatarBytes(arquivo.tamanho)}</td>
      <td className={`${VALOR} max-xl:hidden`}>
        <span className={`${POR_CIMA} block max-w-40 truncate`} data-dica={`${quemMandou(arquivo)}, em ${quando(arquivo.enviadoEm)}`}>
          {quemMandou(arquivo)}
        </span>
      </td>
      <td className={COLUNA_PELO_CONTEUDO}>
        <div className={`${POR_CIMA} inline-flex`}>
          <MenuDoArquivo {...p} />
        </div>
      </td>
    </tr>
  );
}

/** A linha do arquivo no celular. */
export function LinhaDoArquivoNoCelular(p: DoArquivo) {
  const { arquivo, escolhido } = p;
  return (
    <li className={`relative flex items-center gap-3 px-3 py-2.5 ${escolhido ? "bg-brand/8" : ""}`}>
      {escolhido !== null && (
        <div className={POR_CIMA}>
          <Checkbox checked={escolhido} onChange={p.onEscolher} aria-label={`Selecionar ${arquivo.nome}`} className="shrink-0" />
        </div>
      )}
      <IconeDoArquivo nome={arquivo.nome} />
      <div className="min-w-0 flex-1">
        <NomeDoArquivo arquivo={arquivo} className="block wrap-anywhere text-ui" />
        <p className="text-helper text-fg-secondary tabular-nums">
          {[quando(arquivo.modificadoEm), formatarBytes(arquivo.tamanho), arquivo.peloCliente || arquivo.enviadoPor ? quemMandou(arquivo) : null].filter(Boolean).join(" · ")}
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
      <td className={VALOR}>—</td>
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
