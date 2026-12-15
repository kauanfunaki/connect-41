import Link from "next/link";
import { Lock } from "lucide-react";
import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { Selo } from "@/components/ui/Selo";
import { EmptyState } from "@/components/ui/EmptyState";
import { AjudaDoCampo } from "@/components/ui/CampoForm";
import { CabecalhoDeAcoes, COLUNA_PELO_CONTEUDO, TabelaPadrao } from "@/components/shared/ListaResponsiva";
import { contarItens } from "@/components/shared/CascoDaTabela";
import { FormularioDoDp2 } from "@/components/dp2/Formulario";
import { Secao } from "@/components/dp2/Secao";
import { brl } from "@/lib/dp2/tela";
import { conferirGuias, NOME_DA_SITUACAO_DA_GUIA } from "@/lib/dp2/guiasDaFolha";
import { gerarRemessaAction, guardarHoleritesAction, lancarContasAPagarAction } from "../../../actions";
import type { DadosDaFolha } from "../_dados";
import { MenuDaLinha, type ItemDaLinha } from "../_pecas/MenuDaLinha";

const n = (v: unknown) => Number(v ?? 0);
const diaBr = (d: Date) => new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" }).format(d);
const isoBr = (iso: string) => iso.split("-").reverse().join("/");
type Href = (extra: Record<string, string | null | undefined>) => string;

/** Uma saída da folha: o nome (com o "?" do termo técnico), a situação e a ação da linha. */
type Saida = { chave: string; nome: string; dica?: string; situacao: React.ReactNode; acao?: React.ReactNode; mais?: ItemDaLinha[] };

/**
 * A etapa Fechar (09/12/2026, MEL-1280, escolhas FE1, FE2, X7, X9, X11): as
 * guias conferidas com a apuração e as saídas numa tabela, uma linha por saída
 * (Holerites, RPA, GRCSU, Relatórios, Contas a pagar, Remessa do banco,
 * Lançamentos contábeis), com a situação ("Gerada em 01/12", "Falta fechar") e
 * a ação. Eram 4 grupos num grid de 3 colunas, até 8 botões de pesos
 * diferentes. Fechar e reabrir estão no cabeçalho; a data do pagamento é a do
 * cabeçalho ("Acertar a data" no Mais ações), e a remessa usa essa data.
 */
export function EtapaFechar({ d, podeAgir, podeGerir, href }: { d: DadosDaFolha; podeAgir: boolean; podeGerir: boolean; href: Href }) {
  if (!d.calculada) {
    return (
      <div className="rounded-lg border border-border bg-surface shadow-xs">
        <EmptyState icon={<Lock />} title="A folha ainda não foi calculada" description="Calcule e confira a folha antes de fechar." />
      </div>
    );
  }
  const id = d.comp.id;
  const faltaFechar = <Selo tom="atencao">Falta fechar</Selo>;
  const fechadaEm = d.comp.fechadaEm ? `Fechada em ${diaBr(d.comp.fechadaEm)}` : "Pronto";
  const remessa = d.remessas[0];
  const foraDaRemessa = remessa ? ((remessa.foraDaRemessa as { nome: string; motivo: string }[]) ?? []) : [];

  const saidas: Saida[] = [
    {
      chave: "holerites",
      nome: "Holerites",
      situacao: d.fechada ? fechadaEm : <span className="text-fg-muted">Prévia: a folha ainda não fechou</span>,
      acao: (
        <Button href={`/api/dp2/competencias/${id}/holerites`} variant="secondary" size="xs" download>
          Baixar
        </Button>
      ),
      mais: d.fechada && podeAgir ? [{ rotulo: "Guardar nos Arquivos", acao: guardarHoleritesAction, campos: { competenciaId: id } }] : undefined,
    },
    ...d.autonomos.map((c) => ({
      chave: `rpa-${c.personId}`,
      nome: `RPA de ${c.person.name}`,
      dica: "Recibo de pagamento a autônomo, para o autônomo assinar.",
      situacao: d.fechada ? fechadaEm : <span className="text-fg-muted">Prévia</span>,
      acao: (
        <Button href={`/api/dp2/competencias/${id}/rpa?pessoa=${c.personId}`} variant="secondary" size="xs" download>
          Baixar
        </Button>
      ),
    })),
    ...(d.temGrcsu
      ? [
          {
            chave: "grcsu",
            nome: "GRCSU dos empregados",
            dica: "Guia de recolhimento da contribuição sindical descontada no mês.",
            situacao: d.fechada ? fechadaEm : <span className="text-fg-muted">Prévia</span>,
            acao: (
              <Button href={`/api/dp2/grcsu?competencia=${id}`} variant="secondary" size="xs" download>
                Baixar
              </Button>
            ),
          },
        ]
      : []),
    {
      chave: "relatorios",
      nome: "Relatórios da folha",
      situacao: d.fechada ? fechadaEm : <span className="text-fg-muted">Prévia</span>,
      acao: (
        <Button href={`/api/dp2/competencias/${id}/relatorios`} variant="secondary" size="xs" download>
          Excel
        </Button>
      ),
      mais: [{ rotulo: "Baixar em PDF", href: `/api/dp2/competencias/${id}/relatorios?formato=pdf`, download: true }],
    },
    {
      chave: "contas",
      nome: "Contas a pagar",
      dica: "Líquidos (5º dia útil), DARF da DCTFWeb e FGTS (dia 20) e PIS (dia 25) do mês seguinte. Lançar de novo atualiza as que seguem em aberto.",
      situacao: d.fechada ? <span className="text-fg-muted">Pronto para lançar</span> : faltaFechar,
      acao:
        d.fechada && podeAgir ? (
          <FormularioDoDp2 acao={lancarContasAPagarAction} rotulo="Lançar" rotuloEnviando="Lançando…" variante="secondary" tamanho="xs" className="[&>div]:mt-0">
            <input type="hidden" name="competenciaId" value={id} />
          </FormularioDoDp2>
        ) : undefined,
    },
    {
      chave: "remessa",
      nome: "Remessa do banco",
      dica: "O arquivo CNAB 240 com os pagamentos dos líquidos, para o internet banking. Sai com a data do pagamento da folha.",
      situacao: remessa ? (
        <span>
          Gerada em {diaBr(remessa.createdAt)} · {contarItens(remessa.quantidade, "pagamento", "pagamentos")}, {brl(n(remessa.total))}, pagar em {isoBr(remessa.dataPagamento)}
          {foraDaRemessa.length > 0 && <span className="block text-warning-fg">Fora: {foraDaRemessa.map((f) => `${f.nome} (${f.motivo})`).join(", ")}</span>}
        </span>
      ) : !d.fechada ? (
        faltaFechar
      ) : d.pagamentoDaFolha ? (
        <Selo tom="atencao">Falta gerar</Selo>
      ) : (
        <Selo tom="atencao">Sem data do pagamento</Selo>
      ),
      acao:
        d.fechada && podeAgir ? (
          d.pagamentoDaFolha ? (
            <FormularioDoDp2 acao={gerarRemessaAction} rotulo={remessa ? "Gerar de novo" : "Gerar"} rotuloEnviando="Gerando…" variante="secondary" tamanho="xs" className="[&>div]:mt-0">
              <input type="hidden" name="competenciaId" value={id} />
              <input type="hidden" name="dataPagamento" value={d.pagamentoDaFolha} />
            </FormularioDoDp2>
          ) : (
            <Button href={href({ janela: "data" })} variant="secondary" size="xs" scroll={false}>
              Acertar a data
            </Button>
          )
        ) : undefined,
      mais: d.remessas.length > 0 ? d.remessas.map((r) => ({ rotulo: `Baixar ${r.nomeArquivo}`, href: `/api/dp2/remessas/${r.id}`, download: true })) : undefined,
    },
    {
      chave: "contabil",
      nome: "Lançamentos contábeis",
      dica: "Pelas contas das rubricas e das contas da folha.",
      situacao: d.contabil ? (
        <span className="inline-flex flex-wrap items-center gap-2">
          {contarItens(d.contabil.lancamentos.length, "lançamento", "lançamentos")} em {isoBr(d.contabil.data)}
          {d.contabil.faltam.length > 0 && <Selo tom="atencao">Faltam contas</Selo>}
        </span>
      ) : (
        "—"
      ),
      acao: (
        <Button href={`/api/dp2/competencias/${id}/lancamentos`} variant="secondary" size="xs" download>
          CSV
        </Button>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-5">
      {d.mensal && d.apuracao && <Guias d={d} podeAgir={podeAgir} href={href} />}

      <Secao titulo="Saídas da folha" contagem={saidas.length} semRespiro>
        <TabelaPadrao className="rounded-none border-0">
          <table className="w-full min-w-160">
            <thead>
              <tr>
                <th>Saída</th>
                <th>Situação</th>
                <CabecalhoDeAcoes />
              </tr>
            </thead>
            <tbody>
              {saidas.map((s) => (
                <tr key={s.chave}>
                  <td className="whitespace-nowrap">
                    <span className="inline-flex items-center gap-1.5">
                      {s.nome}
                      {s.dica && <AjudaDoCampo rotulo={s.nome} texto={s.dica} />}
                    </span>
                  </td>
                  <td>{s.situacao}</td>
                  <td className={COLUNA_PELO_CONTEUDO}>
                    <div className="flex flex-nowrap items-center justify-end gap-1.5 *:shrink-0">
                      {s.acao}
                      {s.mais && <MenuDaLinha rotulo={`Mais de ${s.nome}`} itens={s.mais} />}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TabelaPadrao>
      </Secao>

      {d.contabil && d.contabil.faltam.length > 0 && (
        <Aviso tom="atencao">
          Faltam contas nos lançamentos contábeis: {d.contabil.faltam.slice(0, 4).join("; ")}
          {d.contabil.faltam.length > 4 ? "…" : "."}{" "}
          {/* Só o gestor edita as rubricas (17/11/2026, bug-724): para o resto, o aviso diz a quem pedir. */}
          {podeGerir ? (
            <Link href="/dp/rubricas" className="underline">
              Configurar em Rubricas
            </Link>
          ) : (
            "Peça ao gestor do setor para configurar as contas em Rubricas."
          )}
        </Aviso>
      )}
    </div>
  );
}

/** As guias da folha (funcionalidade-744): o DARF da DCTFWeb e a GFD, conferidos com a apuração. */
function Guias({ d, podeAgir, href }: { d: DadosDaFolha; podeAgir: boolean; href: Href }) {
  const a = d.apuracao!;
  const linhas = conferirGuias({
    // Com a CPRB e, na centralizadora, os estabelecimentos centralizados (funcionalidade-758).
    inssARecolher: d.consolidado?.inss ?? a.inssARecolher,
    irrfARecolher: d.consolidado?.irrf ?? a.irrfARecolher,
    fgtsDoMes: d.consolidado?.fgts ?? d.calculos.reduce((s, c) => s + n(c.fgts), 0),
    valorDarf: d.darfDoMes?.valor != null ? n(d.darfDoMes.valor) : null,
    valorGfd: d.gfdDoMes?.valor != null ? n(d.gfdDoMes.valor) : null,
  });
  return (
    <Secao
      titulo="Guias da folha"
      contagem={linhas.length}
      apoio="O DARF da DCTFWeb (baixado pela rotina do Serpro) e a GFD do FGTS Digital, conferidos com a apuração. O PIS sobre a folha, quando houver, sai em DARF à parte (código 8301), fora da DCTFWeb."
      acao={
        podeAgir ? (
          <Button href={href({ janela: "gfd" })} variant="ghost" size="xs" scroll={false}>
            {d.gfdDoMes ? "Anexar outra GFD" : "Anexar a GFD"}
          </Button>
        ) : undefined
      }
      semRespiro
    >
      <TabelaPadrao className="rounded-none border-0">
        <table className="w-full min-w-160">
          <thead>
            <tr>
              <th>Guia</th>
              <th className={COLUNA_PELO_CONTEUDO}>Apurado</th>
              <th className={COLUNA_PELO_CONTEUDO}>Na guia</th>
              <th className={COLUNA_PELO_CONTEUDO}>Diferença</th>
              <th className={COLUNA_PELO_CONTEUDO}>Situação</th>
              <CabecalhoDeAcoes />
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => {
              const g = l.guia === "DCTFWEB" ? d.darfDoMes : d.gfdDoMes;
              return (
                <tr key={l.guia}>
                  <td>
                    <span className="inline-flex items-center gap-1.5">
                      {l.nome}
                      <AjudaDoCampo
                        rotulo={l.nome}
                        texto={l.guia === "DCTFWEB" ? "O DARF da DCTFWeb recolhe o INSS e o IRRF do mês." : "A GFD é a guia do FGTS Digital. O portal não tem API: baixe a guia lá e anexe aqui."}
                      />
                    </span>
                    {g?.vencimento && <span className="block text-helper text-fg-muted">Vence em {isoBr(g.vencimento)}</span>}
                    <span className="block text-helper text-fg-muted">{l.memoria}</span>
                    {l.guia === "DCTFWEB" && !d.darfDoMes && (
                      <span className="block text-helper text-fg-muted">
                        {d.rotinaDctfweb ? `Rotina da DCTFWeb no Serpro: ${d.rotinaDctfweb.situacao.toLowerCase().split("_").join(" ")}.` : "A rotina da DCTFWeb ainda não trouxe o DARF deste mês."}
                      </span>
                    )}
                  </td>
                  <td className="tabular-nums whitespace-nowrap">{brl(l.esperado)}</td>
                  <td className="tabular-nums whitespace-nowrap">{l.valorDaGuia !== null ? brl(l.valorDaGuia) : "—"}</td>
                  <td className={`tabular-nums whitespace-nowrap ${l.situacao === "DIFERE" ? "font-medium text-danger" : ""}`.trim()}>{l.diferenca !== null ? brl(l.diferenca) : "—"}</td>
                  <td>
                    {l.situacao === "BATE" ? (
                      <span className="text-fg-muted">{NOME_DA_SITUACAO_DA_GUIA[l.situacao]}</span>
                    ) : (
                      <Selo tom={l.situacao === "DIFERE" ? "perigo" : "neutro"}>{NOME_DA_SITUACAO_DA_GUIA[l.situacao]}</Selo>
                    )}
                  </td>
                  <td className={COLUNA_PELO_CONTEUDO}>
                    {g?.driveFileId && (
                      <Button href={`/api/arquivos/${g.driveFileId}?ver=1`} nativo target="_blank" rel="noreferrer" variant="ghost" size="xs">
                        PDF
                      </Button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </TabelaPadrao>
    </Secao>
  );
}

