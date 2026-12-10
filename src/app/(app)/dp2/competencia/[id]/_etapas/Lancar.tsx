import Link from "next/link";
import { FileSpreadsheet, Link2, ListPlus, Plus, Receipt, RotateCcw, Upload, Users, Wallet, Copy as Copiar, Landmark } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Aviso } from "@/components/ui/Aviso";
import { EmptyState } from "@/components/ui/EmptyState";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { MenuDeMaisAcoes } from "@/components/ui/MenuDeMaisAcoes";
import { ItemDoMenu } from "@/components/ui/Popover";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { CabecalhoDeAcoes, COLUNA_PELO_CONTEUDO, TabelaPadrao, TextoDaCelula } from "@/components/shared/ListaResponsiva";
import { FiltrosDaTela } from "@/components/shared/FiltrosDaTela";
import { DebouncedSearchInput } from "@/components/shared/DebouncedSearchInput";
import { AjudaDoCampo } from "@/components/ui/CampoForm";
import { Secao } from "@/components/dp2/Secao";
import { brl } from "@/lib/dp2/tela";
import { num } from "@/lib/dp2/formato";
import { documentoFormatado } from "@/lib/dp2/outrasBasesInss";
import { CATEGORIAS } from "@/lib/dp2/categorias";
import { INSTRUMENTOS } from "@/lib/dp2/diferencasRetroativas";
import { TIPOS_DE_INFORMACAO, ehTipoDeInformacao } from "@/lib/dp2/apuracao";
import { excluirDiferencasAction, removerEventoAction, retirarInformacaoDaApuracaoAction, retirarOutraBaseInssAction } from "../../../actions";
import { NOME_DA_ORIGEM, type DadosDaFolha } from "../_dados";
import { MenuDaLinha } from "../_pecas/MenuDaLinha";
import type { ParametrosDaFolha } from "../_pecas/enderecos";

const n = (v: unknown) => Number(v ?? 0);
const NOME_DA_CATEGORIA = new Map(CATEGORIAS);
const NOME_DO_INSTRUMENTO = new Map(INSTRUMENTOS);
const minusculo = (s: string) => s.toLocaleLowerCase("pt-BR");
/** O CNPJ (14 dígitos) com a máscara; o que não for CNPJ passa como veio. */
const cnpjFormatado = (d: string) =>
  d.length === 14 ? `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}` : d;

type Href = (extra: Record<string, string | null | undefined>) => string;

/**
 * A etapa Lançar da folha (09/12/2026, MEL-1280, escolhas EV1, EV3, EV5, CF3,
 * X9, X10, X12): uma lista, "Lançamentos do mês", no casco (busca, Filtros por
 * origem e rubrica, contagem e a visão agrupada por rubrica), o "+ Lançar"
 * que abre a janela, e as ferramentas no "Mais ações" da etapa (por rubrica,
 * planilha, cliente, adiantamento, diferenças, outras bases, retenções). O
 * que é raro fica embaixo, em blocos recolhidos com o resumo na linha. Eram
 * até 8 cartões empilhados, com quatro jeitos de lançar no mesmo peso.
 */
export function EtapaLancar({ d, podeAgir, params, href }: { d: DadosDaFolha; podeAgir: boolean; params: ParametrosDaFolha; href: Href }) {
  const editavel = podeAgir && !d.fechada;
  const outrasBases =
    (d.mensal || d.comp.tipo === "DECIMO_2") && (d.outrasBases.length > 0 || editavel) ? <OutrasBases d={d} editavel={editavel} href={href} /> : null;
  if (!d.mensal) {
    return (
      <div className="flex flex-col gap-5">
        <QuemEntraNoDecimo d={d} />
        {outrasBases}
      </div>
    );
  }

  // As linhas da lista: os lançamentos do mês e as rubricas fixas do contrato que entram sozinhas.
  const termo = minusculo((params.busca ?? "").trim());
  const casa = (pessoa: string, rubrica: string, origem: string, rubricaId: string) =>
    (!termo || minusculo(pessoa).includes(termo) || minusculo(rubrica).includes(termo)) &&
    (!params.origem || params.origem === origem) &&
    (!params.rubrica || params.rubrica === rubricaId);
  const eventos = d.eventos.filter((e) => casa(e.person.name, `${e.rubrica.codigo} ${e.rubrica.nome}`, e.origem, e.rubrica.id));
  const fixas = d.fixasDoMes.filter((f) => casa(d.nomeDe.get(f.personId) ?? "", `${f.rubrica.codigo} ${f.rubrica.nome}`, "FIXA", f.rubrica.id));
  const total = d.eventos.length + d.fixasDoMes.length;
  const linhas = eventos.length + fixas.length;
  const porRubrica = params.agrupar === "rubrica";
  const agrupado = porRubrica ? d.porRubricaDe(eventos, fixas.filter((f) => !f.substituida)) : [];

  // As opções dos Filtros: as origens e as rubricas que a lista tem, com quantas linhas cada uma.
  const contar = (chaves: string[]) => [...chaves.reduce((m, k) => m.set(k, (m.get(k) ?? 0) + 1), new Map<string, number>())];
  const origens = contar([...d.eventos.map((e) => e.origem), ...d.fixasDoMes.map(() => "FIXA")]).map(([k, q]) => ({ value: k, label: NOME_DA_ORIGEM[k] ?? k, n: q }));
  const nomeDaRubrica = new Map([...d.eventos.map((e) => [e.rubrica.id, `${e.rubrica.codigo} · ${e.rubrica.nome}`] as const), ...d.fixasDoMes.map((f) => [f.rubrica.id, `${f.rubrica.codigo} · ${f.rubrica.nome}`] as const)]);
  const rubricas = contar([...d.eventos.map((e) => e.rubrica.id), ...d.fixasDoMes.map((f) => f.rubrica.id)])
    .map(([k, q]) => ({ value: k, label: nomeDaRubrica.get(k) ?? k, n: q }))
    .sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));

  const temPessoas = d.pessoasParaLancar.length > 0;
  const ferramentas = editavel && (
    <MenuDeMaisAcoes rotulo="Mais ações da etapa" size="md" width={300} sempreMenu>
      {temPessoas && (
        <ItemDoMenu href={href({ janela: "por-rubrica" })} icone={<ListPlus />} descricao="A mesma rubrica para vários colaboradores.">
          Lançar por rubrica ou em grupo
        </ItemDoMenu>
      )}
      <ItemDoMenu href={href({ janela: "importar" })} icone={<Upload />} descricao="Excel, CSV ou colado; o relatório do Pontomais.">
        Importar planilha ou Pontomais
      </ItemDoMenu>
      <ItemDoMenu href={href({ janela: "cliente" })} icone={<Link2 />} descricao="Um link para o cliente informar os eventos do mês.">
        Pedir os eventos ao cliente
      </ItemDoMenu>
      {d.cfgDaEmpresa.adiantamento && temPessoas && (
        <ItemDoMenu href={href({ janela: "adiantamento" })} icone={<Wallet />} descricao={`${d.cfgDaEmpresa.adiantamento.percentual}% do salário, dia ${d.cfgDaEmpresa.adiantamento.dia}.`}>
          Lançar o adiantamento
        </ItemDoMenu>
      )}
      {temPessoas && (
        <ItemDoMenu href={href({ janela: "diferencas" })} icone={<RotateCcw />} descricao="Convenção, rubrica paga a menor ou salário-família.">
          Diferenças retroativas
        </ItemDoMenu>
      )}
      <ItemDoMenu href={href({ janela: "copiar-bases" })} icone={<Copiar />} descricao="As outras bases de INSS do mês anterior.">
        Copiar outras bases
      </ItemDoMenu>
      <ItemDoMenu href={href({ janela: "retencao" })} icone={<Receipt />} descricao="Retenção de INSS, compensação, receita do mês.">
        Informar retenção ou compensação
      </ItemDoMenu>
      {d.tomadoresDoMes.length > 0 && (
        <ItemDoMenu href={href({ janela: "retencao-nota" })} icone={<Landmark />} descricao="Os 11% da nota de serviço do tomador.">
          Lançar a retenção na nota
        </ItemDoMenu>
      )}
    </MenuDeMaisAcoes>
  );

  return (
    <div className="flex flex-col gap-5">
      <section aria-label="Lançamentos do mês">
        <h2 className="sr-only">Lançamentos do mês</h2>
        <CascoDaTabela
          busca={<DebouncedSearchInput paramName="busca" placeholder="Buscar colaborador ou rubrica" className="w-64 max-w-full" />}
          filtros={
            <FiltrosDaTela
              naBarra
              campos={[
                { chave: "origem", rotulo: "Origem", opcoes: origens, vazioLabel: "Todas" },
                { chave: "rubrica", rotulo: "Rubrica", opcoes: rubricas, vazioLabel: "Todas" },
              ]}
            />
          }
          acoes={
            <>
              <SegmentedControl
                label="Agrupar por"
                active={porRubrica ? "rubrica" : "colaborador"}
                items={[
                  { key: "colaborador", label: "Colaborador", href: href({ agrupar: null }) },
                  { key: "rubrica", label: "Rubrica", href: href({ agrupar: "rubrica" }) },
                ]}
              />
              {editavel && (
                <Button href={href({ janela: "lancar" })} size="sm" scroll={false}>
                  <Plus size={14} aria-hidden /> Lançar
                </Button>
              )}
              {ferramentas}
            </>
          }
          contagem={porRubrica ? contarItens(agrupado.length, "rubrica", "rubricas") : contarItens(linhas, "lançamento", "lançamentos")}
        >
          {linhas === 0 ? (
            <EmptyState
              icon={<FileSpreadsheet />}
              title={total === 0 ? "Nenhum lançamento neste mês" : "Nenhum lançamento com esse filtro"}
              description={total === 0 ? "Sem lançamento, a folha sai com o salário e as rubricas fixas do contrato." : "Tire o filtro ou mude a busca."}
            />
          ) : porRubrica ? (
            <TabelaPadrao>
              <table className="w-full min-w-140">
                <thead>
                  <tr>
                    <th>Rubrica</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Colaboradores</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Lançamentos</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Quantidade</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Valor</th>
                  </tr>
                </thead>
                <tbody>
                  {agrupado.map((t) => (
                    <tr key={t.rubricaId}>
                      <td>
                        {t.codigo} · {t.nome}
                        {t.tipo === "DESCONTO" && <span className="ml-2 text-helper text-fg-muted">desconto</span>}
                      </td>
                      <td className="tabular-nums">{t.pessoas}</td>
                      <td className="tabular-nums whitespace-nowrap">
                        {t.lancamentos}
                        {t.fixas > 0 && <span className="ml-1 text-helper text-fg-muted">{t.fixas === t.lancamentos ? "fixas" : `${t.fixas} ${t.fixas === 1 ? "fixa" : "fixas"}`}</span>}
                      </td>
                      <td className="tabular-nums">{t.quantidade !== null ? num(t.quantidade) : "—"}</td>
                      <td className="tabular-nums whitespace-nowrap">{t.valor !== null ? brl(t.valor) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TabelaPadrao>
          ) : (
            <TabelaPadrao>
              <table className="w-full min-w-160">
                <thead>
                  <tr>
                    <th>Colaborador</th>
                    <th>Rubrica</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Quantidade</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Valor</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Origem</th>
                    <th>Observação</th>
                    <CabecalhoDeAcoes />
                  </tr>
                </thead>
                <tbody>
                  {eventos.map((e) => (
                    <tr key={e.id}>
                      <td>{e.person.name}</td>
                      <td>
                        <TextoDaCelula>
                          {e.rubrica.codigo} · {e.rubrica.nome}
                        </TextoDaCelula>
                      </td>
                      <td className="tabular-nums">{e.quantidade !== null ? num(n(e.quantidade)) : "—"}</td>
                      <td className="tabular-nums whitespace-nowrap">{e.valor !== null ? brl(n(e.valor)) : "—"}</td>
                      <td className="whitespace-nowrap">{NOME_DA_ORIGEM[e.origem] ?? e.origem}</td>
                      <td className="text-fg-muted">
                        <TextoDaCelula>{e.observacao ?? ""}</TextoDaCelula>
                      </td>
                      <td>
                        {editavel && (
                          <MenuDaLinha
                            rotulo={`Ações do lançamento de ${e.person.name}`}
                            itens={[{ rotulo: "Retirar", perigo: true, acao: removerEventoAction, campos: { eventoId: e.id } }]}
                          />
                        )}
                      </td>
                    </tr>
                  ))}
                  {fixas.map((f) => (
                    <tr key={`fixa-${f.id}`} className={f.substituida ? "text-fg-muted line-through decoration-fg-muted/50" : ""}>
                      <td>{d.nomeDe.get(f.personId) ?? "—"}</td>
                      <td>
                        <TextoDaCelula>
                          {f.rubrica.codigo} · {f.rubrica.nome}
                        </TextoDaCelula>
                      </td>
                      <td className="tabular-nums">{f.quantidade !== null ? num(n(f.quantidade)) : "—"}</td>
                      <td className="tabular-nums whitespace-nowrap">{f.valor !== null ? brl(n(f.valor)) : "—"}</td>
                      <td className="whitespace-nowrap">{f.substituida ? "Fixa · substituída" : "Fixa do contrato"}</td>
                      <td className="text-fg-muted">
                        <TextoDaCelula>{f.substituida ? "Vale o lançamento do mês" : (f.observacao ?? "")}</TextoDaCelula>
                      </td>
                      <td>
                        <MenuDaLinha rotulo={`Ações da fixa de ${d.nomeDe.get(f.personId) ?? "colaborador"}`} itens={[{ rotulo: "Ver no contrato", href: `/dp2/colaboradores?pessoa=${f.personId}` }]} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TabelaPadrao>
          )}
        </CascoDaTabela>
      </section>

      {outrasBases}
      {d.informacoes.length > 0 && <RetencoesECompensacoes d={d} editavel={editavel} href={href} />}
      {d.lotesDeDiferencas.length > 0 && <DiferencasLancadas d={d} editavel={editavel} />}
    </div>
  );
}

/** No 13º, a etapa é a lista de quem entra (bug-1057), com quem fica fora e o motivo. */
function QuemEntraNoDecimo({ d }: { d: DadosDaFolha }) {
  return (
    <Secao titulo="Quem entra no 13º" contagem={d.noDecimo.length} semRespiro={d.noDecimo.length > 0 && d.foraDoDecimo.length === 0}>
      {d.foraDoDecimo.length > 0 && (
        <Aviso tom="info" className="m-4">
          {d.foraDoDecimo.length === 1 ? "1 contrato fica fora do 13º desta folha:" : `${d.foraDoDecimo.length} contratos ficam fora do 13º desta folha:`}{" "}
          {d.foraDoDecimo.map((p, i) => (
            <span key={p.id}>
              {i > 0 && "; "}
              <Link className="text-brand hover:underline" href={`/dp2/colaboradores?pessoa=${p.id}`}>
                {p.name}
              </Link>{" "}
              ({p.motivo})
            </span>
          ))}
          .
        </Aviso>
      )}
      {d.noDecimo.length === 0 ? (
        <div className="px-4">
          <EmptyState
            icon={<Users />}
            title={d.comContrato.length === 0 ? "Ninguém com contrato no DP" : "Nenhum contrato desta empresa tem 13º nesta folha"}
            action={
              <Button href="/dp2/colaboradores" variant="secondary" size="sm">
                {d.comContrato.length === 0 ? "Criar contratos" : "Ver contratos"}
              </Button>
            }
          />
        </div>
      ) : (
        <TabelaPadrao className={d.foraDoDecimo.length > 0 ? "mx-4 mb-4" : "rounded-none border-0"}>
          <table className="w-full min-w-120">
            <thead>
              <tr>
                <th>Colaborador</th>
                <th className={COLUNA_PELO_CONTEUDO}>Salário</th>
              </tr>
            </thead>
            <tbody>
              {d.noDecimo.map((p) => (
                // A linha inteira abre o contrato (X12); o link é o nome.
                <tr key={p.id} className="relative">
                  <td>
                    <Link
                      href={`/dp2/colaboradores?pessoa=${p.id}`}
                      aria-label={`Abrir o contrato de ${p.name}`}
                      className="font-medium text-fg hover:underline after:absolute after:inset-0 after:content-['']"
                    >
                      {p.name}
                    </Link>
                  </td>
                  <td className="tabular-nums whitespace-nowrap">
                    {brl(n(p.dp2Vinculo!.salarioBase))}
                    {p.dp2Vinculo!.tipoSalario === "HORISTA" ? "/h" : ""}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TabelaPadrao>
      )}
    </Secao>
  );
}

/** Outras bases de INSS de quem tem mais de um vínculo (EV3): recolhido, com o resumo; o formulário em janela. */
function OutrasBases({ d, editavel, href }: { d: DadosDaFolha; editavel: boolean; href: Href }) {
  const soma = d.outrasBases.reduce((s, o) => s + n(o.remuneracao), 0);
  const pessoas = new Set(d.outrasBases.map((o) => o.personId)).size;
  return (
    <BlocoRecolhivel
      className="bg-surface shadow-xs"
      titulo="Outras bases de INSS"
      resumo={d.outrasBases.length === 0 ? (d.mensal ? "Ninguém neste mês" : "Ninguém neste ano") : `${contarItens(pessoas, "pessoa", "pessoas")} · ${brl(soma)}`}
      espacoDaAcao="pr-56"
      acao={
        editavel ? (
          <span className="flex items-center gap-1">
            <AjudaDoCampo rotulo="Outras bases de INSS" texto="Quem tem mais de um vínculo: a remuneração na outra empresa entra no teto do INSS desta folha." />
            <Button href={href({ janela: "outra-base" })} variant="ghost" size="xs" scroll={false}>
              <Plus size={13} aria-hidden /> Informar
            </Button>
          </span>
        ) : undefined
      }
    >
      {d.outrasBases.length === 0 ? (
        <p className="text-helper text-fg-muted">{d.mensal ? "Ninguém com remuneração em outra empresa neste mês." : "Ninguém com 13º em outra empresa neste ano."}</p>
      ) : (
        <TabelaPadrao>
          <table className="w-full min-w-140">
            <thead>
              <tr>
                <th>Colaborador</th>
                <th className={COLUNA_PELO_CONTEUDO}>Outra empresa</th>
                <th>Categoria na outra empresa</th>
                <th className={COLUNA_PELO_CONTEUDO}>Remuneração</th>
                <CabecalhoDeAcoes />
              </tr>
            </thead>
            <tbody>
              {d.outrasBases.map((o) => (
                <tr key={o.id}>
                  <td>{d.nomeDe.get(o.personId) ?? "—"}</td>
                  <td className="tabular-nums whitespace-nowrap">{documentoFormatado(o.tpInsc, o.nrInsc)}</td>
                  <td>
                    <TextoDaCelula>{NOME_DA_CATEGORIA.get(o.codCateg) ?? o.codCateg}</TextoDaCelula>
                  </td>
                  <td className="tabular-nums whitespace-nowrap">{brl(n(o.remuneracao))}</td>
                  <td>
                    {editavel && (
                      <MenuDaLinha
                        rotulo={`Ações da outra base de ${d.nomeDe.get(o.personId) ?? "colaborador"}`}
                        itens={[{ rotulo: "Retirar", perigo: true, acao: retirarOutraBaseInssAction, campos: { outraBaseId: o.id } }]}
                      />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TabelaPadrao>
      )}
    </BlocoRecolhivel>
  );
}

/** Retenções, compensações e receitas do mês (CF3): entradas da folha, informadas aqui; a Apuração só lê. */
function RetencoesECompensacoes({ d, editavel, href }: { d: DadosDaFolha; editavel: boolean; href: Href }) {
  const soma = d.informacoes.reduce((s, i) => s + n(i.valor), 0);
  return (
    <BlocoRecolhivel
      className="bg-surface shadow-xs"
      titulo="Retenções e compensações"
      resumo={`${contarItens(d.informacoes.length, "informação", "informações")} · ${brl(soma)}`}
      espacoDaAcao="pr-48"
      acao={
        editavel ? (
          <Button href={href({ janela: "retencao" })} variant="ghost" size="xs" scroll={false}>
            <Plus size={13} aria-hidden /> Informar
          </Button>
        ) : undefined
      }
    >
      <TabelaPadrao>
        <table className="w-full min-w-160">
          <thead>
            <tr>
              <th>Tipo</th>
              <th>Tomador ou origem</th>
              <th className={COLUNA_PELO_CONTEUDO}>Valor</th>
              <th>Observação</th>
              <CabecalhoDeAcoes />
            </tr>
          </thead>
          <tbody>
            {d.informacoes.map((i) => (
              <tr key={i.id}>
                <td>{ehTipoDeInformacao(i.tipo) ? TIPOS_DE_INFORMACAO[i.tipo].curto : i.tipo}</td>
                <td className="tabular-nums">{i.documento ? `${cnpjFormatado(i.documento)} · ${i.referencia ?? ""}` : `Crédito de ${i.referencia ?? "—"}`}</td>
                <td className="tabular-nums whitespace-nowrap">{brl(n(i.valor))}</td>
                <td className="text-fg-muted">
                  <TextoDaCelula>{i.observacao ?? ""}</TextoDaCelula>
                </td>
                <td>
                  {editavel && (
                    <MenuDaLinha rotulo="Ações da informação" itens={[{ rotulo: "Retirar", perigo: true, acao: retirarInformacaoDaApuracaoAction, campos: { informacaoId: i.id } }]} />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TabelaPadrao>
    </BlocoRecolhivel>
  );
}

/** Os lançamentos de diferenças retroativas da folha, recolhidos; o pedido novo é a janela em passos (EV2). */
function DiferencasLancadas({ d, editavel }: { d: DadosDaFolha; editavel: boolean }) {
  const soma = d.lotesDeDiferencas.reduce((s, l) => s + l.valor, 0);
  return (
    <BlocoRecolhivel
      className="bg-surface shadow-xs"
      titulo="Diferenças retroativas"
      resumo={`${contarItens(d.lotesDeDiferencas.length, "lançamento", "lançamentos")} · ${brl(soma)}`}
    >
      <TabelaPadrao>
        <table className="w-full min-w-180">
          <thead>
            <tr>
              <th>Lançamento</th>
              <th className={COLUNA_PELO_CONTEUDO}>Meses</th>
              <th className={COLUNA_PELO_CONTEUDO}>Pessoas</th>
              <th className={COLUNA_PELO_CONTEUDO}>Diferença</th>
              <th className={COLUNA_PELO_CONTEUDO}>INSS</th>
              <CabecalhoDeAcoes />
            </tr>
          </thead>
          <tbody>
            {d.lotesDeDiferencas.map((l) => (
              <tr key={l.loteId}>
                <td>
                  {l.descricao}
                  <span className="block text-helper text-fg-muted">
                    {l.tipo}
                    {l.instrumento ? ` · ${NOME_DO_INSTRUMENTO.get(l.instrumento) ?? l.instrumento}` : ""}
                  </span>
                </td>
                <td className="tabular-nums whitespace-nowrap">{l.meses}</td>
                <td className="tabular-nums">{l.pessoas}</td>
                <td className="tabular-nums whitespace-nowrap">{brl(l.valor)}</td>
                <td className="tabular-nums whitespace-nowrap">{l.inss ? brl(l.inss) : "—"}</td>
                <td>
                  {editavel && (
                    <MenuDaLinha
                      rotulo="Ações das diferenças"
                      itens={[
                        {
                          rotulo: "Excluir",
                          perigo: true,
                          acao: excluirDiferencasAction,
                          campos: { loteId: l.loteId },
                          confirmar: { titulo: "Excluir as diferenças?", texto: "As diferenças desse lançamento saem da folha. Calcule a folha de novo depois.", rotulo: "Excluir" },
                        },
                      ]}
                    />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TabelaPadrao>
    </BlocoRecolhivel>
  );
}

