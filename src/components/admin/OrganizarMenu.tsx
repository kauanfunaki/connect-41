"use client";

import { useState, useTransition } from "react";
import { ArrowDown, ArrowRightLeft, ArrowUp, BookOpen, CalendarDays, ContactRound, Eye, EyeOff, FolderKanban, Headset, LayoutGrid, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Aviso } from "@/components/ui/Aviso";
import { Card } from "@/components/ui/Card";
import { Selo } from "@/components/ui/Selo";
import { useToast } from "@/components/ui/Toast";
import { Icone, ModuleIcon } from "@/components/shared/ModuleIcon";
import { ICONE_DO_GRUPO } from "@/lib/module-catalog";
import { montarMenuDoSetor, pelaOrdem, telasDoBloco, type BlocoDoMenu, type EntradaDoMenu, type OrdemDoMenu, type TelaDoMenu } from "@/lib/menuDoSetor";
import { abasNoMenu, alternarOculta, type ItemDoOlho } from "@/lib/organizarMenu";
import type { ActionState } from "@/lib/actionState";

type Props = {
  /** O nome do setor, para o texto. */
  setor: string;
  /** O código do setor: a ordem padrão do menu dele (`ORDEM_DO_MENU_DO_SETOR`). */
  codigoDoSetor?: string;
  /** As telas do menu do setor, na ordem do catálogo. */
  telas: TelaDoMenu[];
  /** Os itens do Geral do setor, com as telas de dentro dos grupos — para o olho (`itensDoGeralNoOlho`). */
  geral?: ItemDoOlho[];
  ordemInicial: OrdemDoMenu;
  personalizada: boolean;
  /** O banco respondeu — sem a tabela (deploy antes da migration), não dá para salvar. */
  disponivel: boolean;
  salvar: (json: string) => Promise<ActionState>;
  restaurar: () => Promise<ActionState>;
};

/** Troca dois itens de lugar numa lista (cópia). */
function trocar<T>(lista: readonly T[], i: number, j: number): T[] {
  const nova = [...lista];
  [nova[i], nova[j]] = [nova[j]!, nova[i]!];
  return nova;
}

/** O ícone de cada item do Geral — os mesmos do menu (`listaDoGeral`, no AppShell). */
const ICONE_DO_GERAL: Record<string, React.ReactNode> = {
  cadastros: <ContactRound />,
  quadros: <FolderKanban />,
  transferencias: <ArrowRightLeft />,
  chamados: <ModuleIcon code="helpdesk" />,
  agenda: <CalendarDays />,
  clientes: <Headset />,
  apoio: <BookOpen />,
};

/**
 * A chave da linha da última mudança, que fica em azul: `bloco:<grupo>` (o
 * grupo, ou a tela solta), `tela:<código>`, `geral:<chave>` ou
 * `dentro:<menu>:<chave>`.
 */
type Marca = string | null;

// As duas colunas fixas de toda linha (MEL-1037): "Posição" cabe as duas setas
// pequenas (2 × 28px); "No menu", o olho.
const COLUNA_DA_POSICAO = "flex w-15 shrink-0 items-center justify-center gap-0.5";
const COLUNA_DO_OLHO = "flex w-12 shrink-0 items-center justify-center";
/** O recuo de cada nível: a linha do menu, a tela do grupo (ou a filha da solta) e a filha da tela do grupo. */
const RECUO = ["pl-2.5", "pl-9", "pl-14"] as const;

/**
 * Ordem no menu (05/11/2026, pedido do Kauan): o super admin sobe, desce,
 * esconde e mostra os grupos e as telas do menu de um setor. Cada clique grava
 * na hora; se a gravação falha, a lista volta. A lista é a mesma regra do menu
 * (`montarMenuDoSetor`), então o que se vê aqui é o menu.
 *
 * Setas, e não arrastar: dá para fazer só com o teclado e o leitor de tela diz
 * o que mudou.
 *
 * 07/12/2026 (Notion 07/12, ponto 4): um seletor só. Eram duas listas à
 * esquerda — "Geral · só mostrar ou esconder" e "Telas de {setor}", com as
 * setas e o olho — e, à direita, a prévia "Como fica o menu de {setor}". Agora
 * a própria prévia é onde se decide: o menu desenhado como fica (o Geral e o
 * bloco do setor, com ícone e nome), as telas de dentro logo abaixo, recuadas,
 * e em cada linha as setas (coluna "Posição") e o olho (coluna "No menu"). O
 * Geral só tem o olho: a posição dele é a do Connect. O item escondido fica no
 * lugar, apagado e com o selo "Escondida", e um clique o devolve ao menu; a
 * linha da última mudança fica em azul.
 *
 * Sem o "N ›" do menu ao lado do grupo (07/12/2026, escolha 19.1 do Kauan):
 * aqui as telas de dentro já estão listadas logo abaixo, e o número repetia o
 * que se vê. O grupo com uma tela escondida segue como grupo (19.2), para a
 * escondida continuar à vista e voltar com um clique.
 */
export function OrganizarMenu({ setor, codigoDoSetor, telas, geral = [], ordemInicial, personalizada, disponivel, salvar, restaurar }: Props) {
  const toast = useToast();
  const [isPending, startTransition] = useTransition();
  const [ordem, setOrdem] = useState<OrdemDoMenu>(ordemInicial);
  const [mexeu, setMexeu] = useState(personalizada);
  const [aviso, setAviso] = useState("");
  const [ultima, setUltima] = useState<Marca>(null);
  const blocos = montarMenuDoSetor(telas, ordem, codigoDoSetor);
  const todasAsTelas = (bs: BlocoDoMenu[]) => bs.flatMap(telasDoBloco).map((t) => t.code);
  const itensDoGeral = pelaOrdem(geral, (g) => g.chave, ordem.geral ?? []);
  const ocultas = ordem.ocultas ?? [];

  function aplicar(nova: OrdemDoMenu, frase: string, marca: Marca) {
    const anterior = ordem;
    const marcaAnterior = ultima;
    setOrdem(nova);
    setAviso(frase);
    setUltima(marca);
    startTransition(async () => {
      const r = await salvar(JSON.stringify(nova));
      if (r?.error) {
        setOrdem(anterior);
        setUltima(marcaAnterior);
        setAviso("");
        toast.error(r.error);
        return;
      }
      setMexeu(true);
    });
  }

  function moverBloco(i: number, passo: -1 | 1) {
    const b = blocos[i]!;
    aplicar(
      { ...ordem, grupos: trocar(blocos.map((x) => x.grupo), i, i + passo), telas: todasAsTelas(blocos) },
      `${nomeDoBloco(b)} ${passo < 0 ? "subiu" : "desceu"} no menu de ${setor}.`,
      `bloco:${b.grupo}`,
    );
  }

  /** Troca duas telas de lugar (irmãs: do mesmo grupo, ou filhas da mesma mãe). */
  function moverTela(a: TelaDoMenu, b: TelaDoMenu, passo: -1 | 1) {
    const lista = todasAsTelas(blocos);
    aplicar(
      { ...ordem, grupos: blocos.map((x) => x.grupo), telas: trocar(lista, lista.indexOf(a.code), lista.indexOf(b.code)) },
      `${a.label} ${passo < 0 ? "subiu" : "desceu"} no menu de ${setor}.`,
      `tela:${a.code}`,
    );
  }

  /** O olho de uma tela do setor (`ocultas`). */
  function alternarTela(t: TelaDoMenu, marca: string) {
    const sai = !ocultas.includes(t.code);
    aplicar({ ...ordem, ocultas: alternarOculta(ocultas, t.code) }, `${t.label} ${sai ? "saiu do" : "voltou ao"} menu de ${setor}.`, marca);
  }

  /** O olho de um item do Geral (`mae` ausente) ou de dentro de um menu (`ocultasDentro[mae]`). */
  function alternarItem(item: ItemDoOlho, mae?: string) {
    const atual = mae ? ordem.ocultasDentro?.[mae] ?? [] : ordem.ocultasGeral ?? [];
    const sai = !atual.includes(item.chave);
    const novo = alternarOculta(atual, item.chave);
    aplicar(
      mae ? { ...ordem, ocultasDentro: { ...ordem.ocultasDentro, [mae]: novo } } : { ...ordem, ocultasGeral: novo },
      `${item.label} ${sai ? "saiu do" : "voltou ao"} menu de ${setor}.`,
      mae ? `dentro:${mae}:${item.chave}` : `geral:${item.chave}`,
    );
  }
  const escondido = (chave: string, mae?: string) => (mae ? ordem.ocultasDentro?.[mae] ?? [] : ordem.ocultasGeral ?? []).includes(chave);
  const quantasEscondidas = ocultas.length + (ordem.ocultasGeral?.length ?? 0) + Object.values(ordem.ocultasDentro ?? {}).reduce((n, l) => n + l.length, 0);

  // Quantas telas de dentro aparecem no menu: o grupo sem nenhuma fica apagado, como some do menu.
  const abasVisiveis = (code: string) => abasNoMenu(code).filter((a) => !escondido(a.chave, code));
  const dentroDa = (e: EntradaDoMenu) => e.filhas.filter((f) => !ocultas.includes(f.code)).length + abasVisiveis(e.tela.code).length;
  const noGrupo = (entradas: EntradaDoMenu[]) => entradas.filter((e) => !ocultas.includes(e.tela.code)).reduce((n, e) => n + 1 + dentroDa(e), 0);

  function voltarAoPadrao() {
    startTransition(async () => {
      const r = await restaurar();
      if (r?.error) {
        toast.error(r.error);
        return;
      }
      setOrdem({ grupos: [], telas: [] });
      setMexeu(false);
      setUltima(null);
      setAviso(`O menu de ${setor} voltou à ordem padrão.`);
    });
  }

  const travado = !disponivel || isPending;
  /** A coluna "Posição": as setas, sem moldura; vazia quando não há com quem trocar. */
  const posicao = (rotulo: string, i: number, total: number, mover: (passo: -1 | 1) => void) => (
    <span className={COLUNA_DA_POSICAO}>
      {total > 1 && (
        <>
          <IconButton size="sm" title={`Subir ${rotulo}`} disabled={travado || i === 0} onClick={() => mover(-1)}>
            <ArrowUp size={14} aria-hidden />
          </IconButton>
          <IconButton size="sm" title={`Descer ${rotulo}`} disabled={travado || i === total - 1} onClick={() => mover(1)}>
            <ArrowDown size={14} aria-hidden />
          </IconButton>
        </>
      )}
    </span>
  );
  const semPosicao = <span aria-hidden className={COLUNA_DA_POSICAO} />;
  /** A coluna "No menu": o olho; vazia na linha do grupo, que some sozinha quando todas as telas dele somem. */
  const olho = (label: string, oculto: boolean, alternar: () => void) => (
    <span className={COLUNA_DO_OLHO}>
      <IconButton size="sm" title={oculto ? `Mostrar ${label} no menu` : `Esconder ${label} do menu`} disabled={travado} onClick={alternar}>
        {oculto ? <EyeOff size={14} aria-hidden /> : <Eye size={14} aria-hidden />}
      </IconButton>
    </span>
  );
  const semOlho = <span aria-hidden className={COLUNA_DO_OLHO} />;

  /**
   * Uma linha do menu. No primeiro nível, com o ícone, como no menu; dentro,
   * recuada e com o traço. Escondida pelo olho:
   * apagada e com o selo "Escondida". Escondida junto com a de cima: só
   * apagada (o selo fica na de cima).
   */
  const linha = (o: {
    chave: string;
    marca: string;
    label: string;
    nivel: 0 | 1 | 2;
    icone?: React.ReactNode;
    oculto?: boolean;
    apagada?: boolean;
    colunas: React.ReactNode;
  }) => {
    const marcada = o.marca === ultima;
    return (
      <div
        key={o.chave}
        className={`flex min-h-9 items-center gap-2 rounded-md py-0.5 ${RECUO[o.nivel]} ${marcada ? "bg-brand-subtle ring-1 ring-inset ring-brand" : ""}`}
      >
        <span className="flex min-w-0 flex-1 items-center gap-2 [&>svg]:size-4 [&>svg]:shrink-0 [&>svg]:text-fg-muted">
          {o.nivel > 0 && <span aria-hidden className="-ml-3.5 h-px w-2.5 shrink-0 bg-border-strong" />}
          {o.nivel === 0 && (o.icone ?? <LayoutGrid />)}
          <span
            className={`min-w-0 truncate text-ui ${marcada ? "font-semibold text-brand" : o.oculto || o.apagada ? "text-fg-muted" : o.nivel === 0 ? "text-fg" : "text-fg-secondary"}`}
          >
            {o.label}
            {o.apagada && !o.oculto && <span className="sr-only"> (fora do menu com a de cima)</span>}
          </span>
          {o.oculto && (
            <Selo tom="neutro" className="shrink-0">
              Escondida
            </Selo>
          )}
        </span>
        {o.colunas}
      </div>
    );
  };

  /** As filhas e as abas de uma tela do setor, um nível abaixo dela. */
  const deDentro = (e: EntradaDoMenu, nivel: 1 | 2) => {
    const maeOculta = ocultas.includes(e.tela.code);
    const abas = abasNoMenu(e.tela.code);
    if (e.filhas.length === 0 && abas.length === 0) return null;
    return (
      <ul aria-label={`Telas dentro de ${e.tela.label}`}>
        {e.filhas.map((f, j) => (
          <li key={f.code}>
            {linha({
              chave: f.code,
              marca: `tela:${f.code}`,
              label: f.label,
              nivel,
              oculto: ocultas.includes(f.code),
              apagada: maeOculta,
              colunas: (
                <>
                  {posicao(f.label, j, e.filhas.length, (passo) => moverTela(f, e.filhas[j + passo]!, passo))}
                  {olho(f.label, ocultas.includes(f.code), () => alternarTela(f, `tela:${f.code}`))}
                </>
              ),
            })}
          </li>
        ))}
        {abas.map((a) => (
          <li key={a.chave}>
            {linha({
              chave: a.chave,
              marca: `dentro:${e.tela.code}:${a.chave}`,
              label: a.label,
              nivel,
              oculto: escondido(a.chave, e.tela.code),
              apagada: maeOculta,
              colunas: (
                <>
                  {semPosicao}
                  {olho(a.label, escondido(a.chave, e.tela.code), () => alternarItem(a, e.tela.code))}
                </>
              ),
            })}
          </li>
        ))}
      </ul>
    );
  };

  /** O rótulo de uma parte do menu ("Geral", o setor), com o nome das colunas. */
  const rotuloDaParte = (titulo: string, comPosicao: boolean, primeira: boolean) => (
    <div className={`flex items-center gap-2 px-2.5 pb-1 ${primeira ? "pt-1" : "pt-3"}`}>
      <span className="c41-rotulo min-w-0 flex-1 truncate">{titulo}</span>
      <span aria-hidden className={`c41-rotulo ${COLUNA_DA_POSICAO}`}>
        {comPosicao ? "Posição" : ""}
      </span>
      <span aria-hidden className={`c41-rotulo ${COLUNA_DO_OLHO}`}>
        No menu
      </span>
    </div>
  );

  return (
    <Card as="section" aria-labelledby="ordem-no-menu" className="space-y-3 p-5">
      {/* As regras da ordem foram para o artigo de ajuda (17/11/2026, melhoria-707).
          Desde 07/12/2026 (tema 12A) é o conteúdo da aba Menu do setor: aberto,
          sem o recolhível, com "Padrão" ou "Personalizada" ao lado do título. */}
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="ordem-no-menu" className="text-card-title font-semibold text-fg">
          Ordem no menu
        </h2>
        <p className="text-fs-2 text-fg-muted">
          {mexeu ? "Personalizada" : "Padrão"}
          {quantasEscondidas > 0 && ` · ${quantasEscondidas} ${quantasEscondidas === 1 ? "escondida" : "escondidas"}`}
        </p>
      </div>
      {!disponivel && <Aviso tom="atencao">Falta atualizar o banco (migration): por ora vale a ordem padrão.</Aviso>}

      {/* O menu à esquerda, na largura de um painel; ao lado, como mexer e a volta ao padrão (tema 12A). */}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-3">
        <div className="rounded-lg border border-border bg-sidebar-bg px-2 py-2.5 lg:col-span-2">
          {itensDoGeral.length > 0 && (
            <>
              {rotuloDaParte("Geral", false, true)}
              <ul aria-label="Geral" className="flex flex-col gap-0.5">
                {itensDoGeral.map((g) => {
                  const filhos = g.filhos?.length ? pelaOrdem(g.filhos, (x) => x.chave, ordem.dentro?.[g.chave] ?? []) : [];
                  const visiveis = filhos.filter((f) => !escondido(f.chave, g.chave)).length;
                  return (
                    <li key={g.chave}>
                      {linha({
                        chave: g.chave,
                        marca: `geral:${g.chave}`,
                        label: g.label,
                        nivel: 0,
                        icone: ICONE_DO_GERAL[g.chave],
                        oculto: escondido(g.chave),
                        // Grupo com todas as telas escondidas não aparece no menu.
                        apagada: filhos.length > 0 && visiveis === 0,
                        colunas: (
                          <>
                            {semPosicao}
                            {olho(g.label, escondido(g.chave), () => alternarItem(g))}
                          </>
                        ),
                      })}
                      {filhos.length > 0 && (
                        <ul aria-label={`Telas dentro de ${g.label}`}>
                          {filhos.map((x) => (
                            <li key={x.chave}>
                              {linha({
                                chave: x.chave,
                                marca: `dentro:${g.chave}:${x.chave}`,
                                label: x.label,
                                nivel: 1,
                                oculto: escondido(x.chave, g.chave),
                                apagada: escondido(g.chave),
                                colunas: (
                                  <>
                                    {semPosicao}
                                    {olho(x.label, escondido(x.chave, g.chave), () => alternarItem(x, g.chave))}
                                  </>
                                ),
                              })}
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ul>
            </>
          )}

          {rotuloDaParte(setor, telas.length > 0, itensDoGeral.length === 0)}
          {telas.length === 0 ? (
            <p className="px-2.5 py-1.5 text-fs-1 text-fg-muted">O menu de {setor} não tem telas do setor.</p>
          ) : (
            <ul aria-label={`Menu de ${setor}`} className="flex flex-col gap-0.5">
              {blocos.map((b, i) => {
                const doBloco = posicao(b.tipo === "grupo" ? `o grupo ${b.grupo}` : b.entrada.tela.label, i, blocos.length, (passo) => moverBloco(i, passo));
                if (b.tipo === "solta") {
                  const t = b.entrada.tela;
                  return (
                    <li key={b.grupo}>
                      {linha({
                        chave: t.code,
                        marca: `bloco:${b.grupo}`,
                        label: t.label,
                        nivel: 0,
                        icone: <ModuleIcon code={t.code} />,
                        oculto: ocultas.includes(t.code),
                        colunas: (
                          <>
                            {doBloco}
                            {olho(t.label, ocultas.includes(t.code), () => alternarTela(t, `bloco:${b.grupo}`))}
                          </>
                        ),
                      })}
                      {deDentro(b.entrada, 1)}
                    </li>
                  );
                }
                const n = noGrupo(b.entradas);
                return (
                  <li key={b.grupo}>
                    {/* O grupo sobe e desce pela própria linha; o olho é o de cada tela. */}
                    {linha({
                      chave: b.grupo,
                      marca: `bloco:${b.grupo}`,
                      label: b.grupo,
                      nivel: 0,
                      icone: <Icone nome={ICONE_DO_GRUPO[b.grupo]} />,
                      apagada: n === 0,
                      colunas: (
                        <>
                          {doBloco}
                          {semOlho}
                        </>
                      ),
                    })}
                    <ul aria-label={`Grupo ${b.grupo}`}>
                      {b.entradas.map((e, j) => (
                        <li key={e.tela.code}>
                          {linha({
                            chave: e.tela.code,
                            marca: `tela:${e.tela.code}`,
                            label: e.tela.label,
                            nivel: 1,
                            oculto: ocultas.includes(e.tela.code),
                            colunas: (
                              <>
                                {posicao(e.tela.label, j, b.entradas.length, (passo) => moverTela(e.tela, b.entradas[j + passo]!.tela, passo))}
                                {olho(e.tela.label, ocultas.includes(e.tela.code), () => alternarTela(e.tela, `tela:${e.tela.code}`))}
                              </>
                            ),
                          })}
                          {deDentro(e, 2)}
                        </li>
                      ))}
                    </ul>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="space-y-2 rounded-lg bg-surface-hover p-3 text-helper text-fg-secondary">
          <p>Mexa direto no menu: as setas mudam a ordem e o olho esconde.{ultima !== null && " Em azul, a última mudança."}</p>
          {disponivel && mexeu && (
            <Button variant="ghost" size="sm" onClick={voltarAoPadrao} disabled={isPending} className="-ml-3">
              <RotateCcw size={13} aria-hidden /> Voltar à ordem padrão
            </Button>
          )}
        </div>
      </div>

      <p role="status" aria-live="polite" className="sr-only">
        {aviso}
      </p>
    </Card>
  );
}

function nomeDoBloco(b: BlocoDoMenu): string {
  return b.tipo === "grupo" ? `O grupo ${b.grupo}` : b.entrada.tela.label;
}
