"use client";

import { useState, type ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { Check, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { Dropdown } from "@/components/ui/Dropdown";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { CampoPeriodo } from "@/components/ui/CampoPeriodo";
import { useNavegarSemRecarregar } from "@/components/shared/NavegacaoSemRecarregar";
import {
  atalhosDaPilulaDePeriodo,
  atalhosDeCompetencia,
  competenciaPorExtenso,
  hojeIso,
  lerAnoIso,
  lerMesIso,
  mesCurto,
  mesIso,
  mesesNoIntervalo,
  periodoPorExtenso,
  type Atalho,
} from "@/lib/datas/calendario";

/**
 * As pílulas de data da barra (07/12/2026, Notion 07/12 ponto 37, MEL-1214 —
 * opção A da página de opções, "Uma pílula para período e outra para
 * competência"). Duas, com o mesmo desenho e o mesmo lugar, na barra ao lado
 * do Filtros:
 *
 * - **Período**, para a tela por dia: os atalhos ("Hoje", "Últimos 7 dias",
 *   "Este mês"…) e as datas escolhidas à mão. É a pílula que a Auditoria já
 *   tinha (`ChipDePeriodo`), agora comum.
 * - **Competência**, para a tela por mês (o Fiscal): os atalhos ("Este mês",
 *   "Mês passado", "Últimos 6 meses", "Este ano") e a escolha do mês inicial e
 *   do final numa grade do ano. Com `intervalo={false}`, um mês só.
 *
 * As duas vivem na URL (copiável, o voltar do navegador desfaz) e voltam a
 * lista para o começo, como o `FiltrosDaTela`. No lugar dos campos soltos do
 * Fiscal: o mês sem rótulo, o "De … até …" e as datas num formulário.
 */

const CLASSE_DA_PILULA =
  "inline-flex items-center gap-1.5 h-8 px-3 rounded-full border text-fs-2 font-medium whitespace-nowrap transition-colors";

function classeDaPilula(ligada: boolean): string {
  return `${CLASSE_DA_PILULA} ${
    ligada ? "border-brand/40 bg-brand-subtle text-brand font-semibold" : "border-border-strong bg-surface text-fg-secondary hover:bg-surface-hover hover:text-fg"
  }`;
}

/** O gatilho da pílula: "Competência: jun a nov 2026 ▾". */
function GatilhoDaPilula({ rotulo, valor, ligada, open, toggle }: { rotulo: string; valor: string; ligada: boolean; open: boolean; toggle: () => void }) {
  return (
    <button type="button" onClick={toggle} className={classeDaPilula(ligada || open)} aria-label={`${rotulo}: ${valor}`}>
      <span className={ligada || open ? "" : "text-fg-muted"}>{rotulo}:</span>
      {valor}
      <ChevronDown size={13} aria-hidden className={`transition-transform ${open ? "rotate-180" : ""}`} />
    </button>
  );
}

/** Os atalhos, um por linha, com a marca no escolhido — a lista do painel do Filtros. */
function ListaDeAtalhos({
  atalhos,
  escolhido,
  escolher,
  rotulo,
  duasColunas = false,
}: {
  atalhos: Atalho[];
  escolhido: string | null;
  escolher: (a: Atalho) => void;
  rotulo: string;
  /** Muitos atalhos (os de dia e os de mês e ano): em duas colunas, para o painel não crescer. */
  duasColunas?: boolean;
}) {
  return (
    <ul className={duasColunas ? "grid grid-cols-2 gap-0.5" : "flex flex-col gap-0.5"} aria-label={rotulo}>
      {atalhos.map((a) => {
        const marcado = a.rotulo === escolhido;
        return (
          <li key={a.rotulo}>
            <button
              type="button"
              aria-pressed={marcado}
              onClick={() => escolher(a)}
              className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md text-ui text-left transition-colors ${
                marcado ? "bg-brand-subtle text-brand font-medium" : "text-fg-secondary hover:bg-surface-hover hover:text-fg"
              }`}
            >
              {a.rotulo}
              {marcado && <Check size={13} aria-hidden />}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** Trocar a data na URL: volta a lista para o começo e tira o que era do recorte anterior. */
function useTrocarData(tambemTira: string[]) {
  const pathname = usePathname();
  const params = useSearchParams();
  const { ir } = useNavegarSemRecarregar();
  return {
    params,
    trocar(mudanca: Record<string, string | null>) {
      const q = new URLSearchParams(params.toString());
      for (const [k, v] of Object.entries(mudanca)) {
        if (v) q.set(k, v);
        else q.delete(k);
      }
      for (const k of ["pagina", "page", "cursor", ...tambemTira]) q.delete(k);
      for (const k of [...q.keys()]) if (k.startsWith("c_")) q.delete(k);
      const s = q.toString();
      ir(s ? `${pathname}?${s}` : pathname);
    },
  };
}

type Comum = {
  /** Outros parâmetros que saem quando a data muda (o item aberto, o cursor da lista). */
  tambemTira?: string[];
  /** Destaque de filtro ligado; sem isto, ligada quando a data está na URL. */
  ligada?: boolean;
  /** "Período", "Competência", ou o nome da data da tela ("Rota"). */
  rotulo?: string;
  /**
   * Quando a tela também abre sem data (todos os meses, qualquer data): o nome
   * desse caso ("Todas", "Qualquer data"). Vira o primeiro atalho do painel, que
   * tira a data da URL, e é o que a pílula diz sem data (08/12/2026, MEL-1214,
   * os filtros do Contábil Core).
   */
  vazio?: string;
};

/** O atalho "sem data" (`vazio`), antes dos outros. */
function comVazio(atalhos: Atalho[], vazio?: string): Atalho[] {
  return vazio ? [{ rotulo: vazio, de: "", ate: "" }, ...atalhos] : atalhos;
}

/**
 * A pílula de Período, por dia. Os dias vão em `nomeDe`/`nomeAte` (ISO,
 * "AAAA-MM-DD"); `de`/`ate` são os que a tela está usando (o padrão dela,
 * quando a URL não diz).
 */
export function PilulaDePeriodo({
  de,
  ate,
  nomeDe = "de",
  nomeAte = "ate",
  min,
  max,
  rotulo = "Período",
  tambemTira = [],
  ligada,
  vazio,
  aoEscolher,
  atalhos: atalhosDaTela,
  comMeses = false,
}: Comum & {
  /**
   * Os atalhos da tela, no lugar dos de sempre (que olham para trás): a
   * Escala olha para a frente, "Próximos 30 dias" (09/12/2026, MEL-1280, S1).
   */
  atalhos?: Atalho[];
  de: string;
  ate: string;
  nomeDe?: string;
  nomeAte?: string;
  min?: string;
  max?: string;
  /**
   * Também os atalhos de mês e de ano (Últimos 3 e 12 meses, Este ano, Ano
   * passado), em dias: a tela que era por mês e passou a ser por dia — os
   * relatórios prontos do BPO (09/12/2026, MEL-1291).
   */
  comMeses?: boolean;
  /**
   * A escolha fica com a tela, sem ir para a URL — a lista que guarda o filtro
   * no navegador (as Notas do Contábil Core). Passe também `ligada`.
   */
  aoEscolher?: (de: string, ate: string) => void;
}) {
  const { params, trocar: trocarNaUrl } = useTrocarData(tambemTira);
  const trocar = (m: Record<string, string | null>) => (aoEscolher ? aoEscolher(m[nomeDe] ?? "", m[nomeAte] ?? "") : trocarNaUrl(m));
  const [datas, setDatas] = useState({ de, ate });
  const atalhos = comVazio(
    (atalhosDaTela ?? atalhosDaPilulaDePeriodo(hojeIso(), comMeses)).filter((a) => (!min || a.de >= min) && (!max || a.ate <= max)),
    vazio,
  );
  const escolhido = atalhos.find((a) => a.de === de && a.ate === ate)?.rotulo ?? null;
  const valor = escolhido ?? (periodoPorExtenso(de, ate) || vazio || "Qualquer data");
  const completas = /^\d{4}-\d{2}-\d{2}$/.test(datas.de) && /^\d{4}-\d{2}-\d{2}$/.test(datas.ate) && datas.de <= datas.ate;
  const acesa = ligada ?? (params.has(nomeDe) || params.has(nomeAte));
  return (
    <Dropdown width={comMeses ? 360 : 320} trigger={({ open, toggle }) => <GatilhoDaPilula rotulo={rotulo} valor={valor} ligada={acesa} open={open} toggle={() => { setDatas({ de, ate }); toggle(); }} />}>
      {({ close }) => (
        <div className="flex flex-col gap-2">
          <p className="c41-rotulo px-1">{rotulo}</p>
          <ListaDeAtalhos rotulo={rotulo} atalhos={atalhos} escolhido={escolhido} duasColunas={comMeses} escolher={(a) => { close(); trocar({ [nomeDe]: a.de || null, [nomeAte]: a.ate || null }); }} />
          <div className="border-t border-border pt-2.5 mt-1 flex flex-col gap-2">
            <p className="c41-rotulo px-1">Escolher as datas</p>
            <CampoPeriodo compact de={datas.de} ate={datas.ate} min={min} max={max} onChange={(p) => setDatas(p)} aria-label={rotulo} />
            <Button size="sm" variant="secondary" disabled={!completas} onClick={() => { close(); trocar({ [nomeDe]: datas.de, [nomeAte]: datas.ate }); }}>
              Aplicar as datas
            </Button>
          </div>
        </div>
      )}
    </Dropdown>
  );
}

/**
 * A grade dos meses de um ano, com o ano trocado pelas setas. No intervalo, o
 * primeiro clique é o mês inicial e o segundo o final (a faixa entre eles
 * marcada); de um mês só, o clique escolhe.
 */
function GradeDeMeses({
  inicio,
  fim,
  min,
  max,
  intervalo,
  escolher,
  rodape,
}: {
  inicio: string;
  fim: string;
  min?: string;
  max?: string;
  intervalo: boolean;
  escolher: (de: string, ate: string) => void;
  rodape?: (ano: number) => ReactNode;
}) {
  const doInicio = lerMesIso(inicio) ?? (lerAnoIso(inicio) !== null ? { ano: lerAnoIso(inicio)!, mes: 1 } : null);
  const [ano, setAno] = useState(doInicio?.ano ?? Number(hojeIso().slice(0, 4)));
  // O mês inicial escolhido, esperando o final.
  const [primeiro, setPrimeiro] = useState<string | null>(null);
  const [sobre, setSobre] = useState<string | null>(null);
  const de = primeiro ?? (lerMesIso(inicio) ? inicio : "");
  const ate = primeiro ? (sobre && sobre >= primeiro ? sobre : primeiro) : lerMesIso(fim) ? fim : de;
  const minAno = min ? Number(min.slice(0, 4)) : -Infinity;
  const maxAno = max ? Number(max.slice(0, 4)) : Infinity;

  function clicar(m: string) {
    if (!intervalo) return escolher(m, m);
    if (!primeiro) return setPrimeiro(m);
    const [a, b] = m < primeiro ? [m, primeiro] : [primeiro, m];
    setPrimeiro(null);
    escolher(a, b);
  }

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between">
        <IconButton size="sm" title="Ano anterior" disabled={ano - 1 < minAno} onClick={() => setAno(ano - 1)}>
          <ChevronLeft size={14} />
        </IconButton>
        <span className="text-ui font-semibold text-fg tabular-nums" aria-live="polite">{ano}</span>
        <IconButton size="sm" title="Próximo ano" disabled={ano + 1 > maxAno} onClick={() => setAno(ano + 1)}>
          <ChevronRight size={14} />
        </IconButton>
      </div>
      <div className="grid grid-cols-4 gap-1" role="group" aria-label={`Meses de ${ano}`} onMouseLeave={() => setSobre(null)}>
        {Array.from({ length: 12 }, (_, i) => {
          const m = mesIso(ano, i + 1);
          const ponta = m === de || m === ate;
          const dentro = !!de && m > de && m < ate;
          const fora = (min && m < min) || (max && m > max);
          return (
            <button
              key={m}
              type="button"
              disabled={!!fora}
              aria-pressed={ponta || dentro}
              onMouseEnter={() => setSobre(m)}
              onClick={() => clicar(m)}
              className={`h-8 rounded-md text-fs-2 font-medium transition-colors disabled:opacity-[var(--c41-disabled-op)] disabled:cursor-not-allowed ${
                ponta ? "bg-brand-solid text-on-brand" : dentro ? "bg-brand-subtle text-brand" : "text-fg-secondary hover:bg-surface-hover hover:text-fg"
              }`}
            >
              {mesCurto(i + 1)}
            </button>
          );
        })}
      </div>
      {intervalo && (
        <p className="px-1 text-micro text-fg-muted" role="status">
          {primeiro ? "Agora o mês final." : "Clique no mês inicial e depois no final."}
        </p>
      )}
      {rodape?.(ano)}
    </div>
  );
}

/**
 * A pílula de Competência, por mês ("AAAA-MM"). No intervalo, `nomeDe` e
 * `nomeAte` levam o primeiro e o último mês; de um mês só (`intervalo={false}`),
 * só `nomeDe`. `aceitaAno`: o ano inteiro ("AAAA") também vale, como no SPED
 * anual.
 */
export function PilulaDeCompetencia({
  de,
  ate,
  nomeDe = "competencia",
  nomeAte,
  intervalo = true,
  maximoDeMeses,
  min,
  max,
  aceitaAno = false,
  mesEmNumero = false,
  rotulo = "Competência",
  tambemTira = [],
  ligada,
  disabled = false,
  aoEscolher,
  vazio,
}: Comum & {
  de: string;
  ate?: string;
  nomeDe?: string;
  nomeAte?: string;
  intervalo?: boolean;
  /** Teto do intervalo (a leitura das retenções vai até doze meses). */
  maximoDeMeses?: number;
  /** "AAAA-MM". */
  min?: string;
  max?: string;
  aceitaAno?: boolean;
  /** "10/2026", sempre, no lugar de "out 2026" ou "Mês passado" — a família da DRE (pedido do Kauan, 14/10/2026). */
  mesEmNumero?: boolean;
  disabled?: boolean;
  /**
   * A escolha fica com a tela, sem ir para a URL — o cenário de teste do
   * Fiscal (a prévia), que guarda o contexto no navegador.
   */
  aoEscolher?: (de: string, ate: string) => void;
}) {
  const { params, trocar } = useTrocarData(tambemTira);
  const [aviso, setAviso] = useState<string | null>(null);
  const fim = ate ?? de;
  const atalhos = comVazio(
    atalhosDeCompetencia(hojeIso(), { intervalo })
      .filter((a) => (!min || a.de >= min) && (!max || a.ate <= max))
      .filter((a) => !maximoDeMeses || mesesNoIntervalo(a.de, a.ate) <= maximoDeMeses),
    vazio,
  );
  const escolhido = atalhos.find((a) => a.de === de && a.ate === fim)?.rotulo ?? null;
  const acesa = ligada ?? (params.has(nomeDe) || (!!nomeAte && params.has(nomeAte)));

  function aplicar(novoDe: string, novoAte: string, close: () => void) {
    if (intervalo && novoDe && maximoDeMeses && mesesNoIntervalo(novoDe, novoAte) > maximoDeMeses) {
      setAviso(`No máximo ${maximoDeMeses} meses.`);
      return;
    }
    setAviso(null);
    close();
    if (aoEscolher) aoEscolher(novoDe, novoAte);
    else trocar(intervalo && nomeAte ? { [nomeDe]: novoDe || null, [nomeAte]: novoAte || null } : { [nomeDe]: novoDe || null });
  }

  if (disabled) {
    return (
      <span className={`${classeDaPilula(false)} opacity-[var(--c41-disabled-op)] cursor-not-allowed`} aria-disabled>
        <span className="text-fg-muted">{rotulo}:</span>
        {competenciaPorExtenso(de, fim) || vazio}
      </span>
    );
  }

  return (
    <Dropdown
      width={300}
      trigger={({ open, toggle }) => (
        <GatilhoDaPilula rotulo={rotulo} valor={mesEmNumero && /^\d{4}-\d{2}$/.test(de) ? de.split("-").reverse().join("/") : (escolhido ?? (competenciaPorExtenso(de, fim) || vazio || "Escolha"))} ligada={acesa} open={open} toggle={() => { setAviso(null); toggle(); }} />
      )}
    >
      {({ close }) => (
        <div className="flex flex-col gap-2">
          <p className="c41-rotulo px-1">{rotulo}</p>
          <ListaDeAtalhos rotulo={rotulo} atalhos={atalhos} escolhido={escolhido} escolher={(a) => aplicar(a.de, a.ate, close)} />
          <div className="border-t border-border pt-2.5 mt-1 flex flex-col gap-2">
            <p className="c41-rotulo px-1">{intervalo ? "Escolher os meses" : "Escolher o mês"}</p>
            <GradeDeMeses
              inicio={de}
              fim={fim}
              min={min}
              max={max}
              intervalo={intervalo}
              escolher={(a, b) => aplicar(a, b, close)}
              rodape={
                aceitaAno
                  ? (ano) => (
                      <Button size="sm" variant="secondary" onClick={() => { close(); trocar({ [nomeDe]: String(ano) }); }}>
                        Ano inteiro de {ano}
                      </Button>
                    )
                  : undefined
              }
            />
            {aviso && <p className="px-1 text-fs-2 text-danger" role="alert">{aviso}</p>}
          </div>
        </div>
      )}
    </Dropdown>
  );
}
