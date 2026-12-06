import { Button } from "@/components/ui/Button";
import { Selo } from "@/components/ui/Selo";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { CascoDaTabela } from "@/components/shared/CascoDaTabela";
import { FiltrosDaTela, type CampoDeFiltro } from "@/components/shared/FiltrosDaTela";
import { TabelaFiscal } from "@/components/fiscal/previa/Compartilhados";
import type { TelaDoMotor } from "@/lib/fiscal/motor/tela";
import type { PermissaoDeEscrita } from "@/lib/fiscal/motor/escrita";
import type { ImportacoesDoMotor } from "@/lib/fiscal/motor/telas/documentos";
import type { Params } from "@/lib/fiscal/motor/telas/comum";
import { hrefComParams, hrefDoMotor } from "@/lib/fiscal/motor/url";
import { contagemDoMotor, dataHora } from "@/lib/fiscal/motor/formato";
import { CAMINHO_DO_ENVIO, novosDaImportacao, origemDaImportacao } from "@/lib/fiscal/motor/enviarEEntrega";
import { ErroDaLeitura, PaginacaoDoMotor } from "./LeituraDoMotor";
import { ReprocessarQuarentena, ResolverRejeitado } from "./EscritasDocumentos";

const ESTADO_DA_IMPORTACAO: Record<string, string> = { concluida: "Concluída", executando: "Executando", em_andamento: "Executando", erro: "Erro", cancelada: "Cancelada" };

/**
 * Aba Importações de Enviar documentos (desenho B, MIG-1056): a lista do motor
 * com origem, situação e as contagens; "Ver os recusados" abre a aba Recusados
 * só com os daquela importação. Por padrão, as que tocaram a competência.
 */
export function ImportacoesDoEnvio({ tela, params, d }: { tela: TelaDoMotor; params: Params; d: ImportacoesDoMotor }) {
  const { contexto } = tela;
  if (!contexto) return null;
  const aqui = (m: Record<string, string | number | null> = {}) => hrefComParams(CAMINHO_DO_ENVIO, params, m);
  if (d.lista.erro !== null) return <ErroDaLeitura falha={d.lista} hrefDeNovo={aqui()} />;
  const lista = d.lista.dados;
  return <div className="space-y-3">
    <CascoDaTabela contagem={d.todas ? `${lista.itens.length} importação(ões) nesta página` : `${lista.itens.length} importação(ões) com documentos de ${contexto.competencia}`}
      acoes={<Button size="sm" variant="secondary" href={aqui({ todas: d.todas ? null : "1", c_imp: null })} scroll={false}>{d.todas ? `Só as de ${contexto.competencia}` : "Mostrar todas"}</Button>}>
      <TabelaFiscal vazio="Nenhuma importação nesta página." descricaoVazio={lista.foraDaCompetencia > 0 ? `${lista.foraDaCompetencia} importação(ões) desta página não tocaram a competência. Use "Mostrar todas" ou a próxima página.` : "O motor não registrou importações."}
        colunas={["Importação", "Origem", "Situação", "Lidos", "Novos", "Já existiam", "Recusados", "Ações"]} linhas={lista.itens.map((i) => ({ id: String(i.id), celulas: [
          <span key="i" className="whitespace-nowrap">#{i.id}<span className="block text-helper text-fg-muted">{dataHora(i.iniciado_em)}</span></span>,
          <span key="o" className="block max-w-56 break-words">{origemDaImportacao(i)}</span>,
          <Selo key="e" tom={i.erro_fatal || i.estado === "erro" ? "perigo" : i.estado === "concluida" ? "sucesso" : "neutro"}>{ESTADO_DA_IMPORTACAO[i.estado] ?? i.estado}</Selo>,
          contagemDoMotor(i.lidos),
          contagemDoMotor(novosDaImportacao(i)),
          contagemDoMotor(i.ja_existentes),
          i.rejeitados > 0 ? <Selo key="r" tom="perigo">{contagemDoMotor(i.rejeitados)}</Selo> : "0",
          <Button key="a" size="xs" variant="secondary" href={hrefDoMotor(CAMINHO_DO_ENVIO, contexto, { aba: "recusados", importacao: i.id, classe: "todas", pendentes: "0" })} scroll={false}>Ver os recusados</Button>,
        ] }))} />
    </CascoDaTabela>
    <PaginacaoDoMotor temCursor={!!d.cursorImportacoes} proximo={lista.proximo_cursor} hrefInicio={aqui({ c_imp: null })} hrefProxima={(c) => aqui({ c_imp: c })} />
  </div>;
}

/**
 * Aba Recusados (a quarentena do motor): arquivo, motivo, chave, quando e
 * situação, com Ver XML e Resolver ou Reabrir. Os filtros são os do motor:
 * classe (por padrão, os que pedem decisão) e situação (por padrão, pendentes).
 */
export function RecusadosDoEnvio({ tela, params, d, escrita }: { tela: TelaDoMotor; params: Params; d: ImportacoesDoMotor; escrita: PermissaoDeEscrita }) {
  const { contexto } = tela;
  if (!contexto) return null;
  const aqui = (m: Record<string, string | number | null> = {}) => hrefComParams(CAMINHO_DO_ENVIO, params, m);
  const xml = (id: number) => `/api/fiscal/sped/quarentena/${id}/xml?raiz=${contexto.raiz}`;
  const classes = d.resumo.dados?.por_classe ?? [];
  const hrefFila = tela.modulos.includes("fiscal_operacao") ? hrefDoMotor("/sped-fiscal/motor/operacao", contexto, { aba: "executar" }) : null;
  const filtros: CampoDeFiltro[] = [
    { chave: "classe", rotulo: "Classe", vazioLabel: "Pedem decisão (desconhecido)", opcoes: [{ value: "todas", label: "Todas as classes" }, ...classes.filter((c) => c.classe !== "desconhecido").map((c) => ({ value: c.classe, label: `${c.classe} (${contagemDoMotor(c.total)})` }))] },
    { chave: "pendentes", rotulo: "Situação", vazioLabel: "Só pendentes", opcoes: [{ value: "0", label: "Pendentes e resolvidos" }] },
  ];
  const daImportacao = d.detalhe?.dados?.id ?? null;
  return <div className="space-y-3">
    {d.quarentena.erro !== null ? <ErroDaLeitura falha={d.quarentena} hrefDeNovo={aqui()} /> : <>
      <CascoDaTabela contagem={daImportacao ? `${d.quarentena.dados.itens.length} recusado(s) da importação #${daImportacao}` : `${d.quarentena.dados.itens.length} recusado(s) nesta página`}
        filtros={<FiltrosDaTela naBarra campos={filtros} />}
        acoes={daImportacao ? <Button size="sm" variant="ghost" href={aqui({ importacao: null, c_quar: null })} scroll={false}>Ver de todas as importações</Button> : undefined}>
        <TabelaFiscal vazio="Nenhum recusado neste filtro." descricaoVazio="Troque a classe ou inclua os resolvidos." colunas={["Arquivo", "Motivo", "Chave", "Quando", "Situação", "Ações"]} linhas={d.quarentena.dados.itens.map((r) => ({ id: String(r.id), celulas: [
          <span key="a" className="block max-w-56 break-all text-helper">{r.arquivo || `#${r.id}`}</span>,
          <span key="m" className="block max-w-56 break-words">{r.motivo || "—"}{r.classe ? <span className="block text-helper text-fg-muted">{r.classe}</span> : null}</span>,
          r.chave ? <span key="c" className="block max-w-40 break-all text-helper">{r.chave}</span> : "—",
          dataHora(r.criado_em),
          r.resolvido ? <span key="s"><Selo tom="sucesso">{r.resolvido_por ? `Resolvido por ${r.resolvido_por}` : "Resolvido"}</Selo>{r.resolvido_em && <span className="block text-helper text-fg-muted">{dataHora(r.resolvido_em)}</span>}</span> : <Selo key="s" tom="atencao">Pendente</Selo>,
          <span key="x" className="flex flex-wrap items-center justify-center gap-2">
            <Button size="xs" variant="secondary" href={xml(r.id)} nativo target="_blank" rel="noopener">Ver XML</Button>
            <ResolverRejeitado raiz={contexto.raiz} id={r.id} resolvido={r.resolvido} permissao={escrita} />
          </span>,
        ] }))} />
        {escrita.visivel && escrita.motivo && <p className="px-5 py-2 text-helper text-fg-muted">{escrita.motivo}</p>}
      </CascoDaTabela>
      <PaginacaoDoMotor temCursor={!!d.cursorQuarentena} proximo={d.quarentena.dados.proximo_cursor} hrefInicio={aqui({ c_quar: null })} hrefProxima={(c) => aqui({ c_quar: c })} />
    </>}
    {escrita.visivel && <BlocoRecolhivel className="bg-surface shadow-xs" titulo="Reprocessar a quarentena" resumo="Relê os recusados com as regras de hoje" abertoInicial={false}>
      <ReprocessarQuarentena raiz={contexto.raiz} classes={classes.map((c) => c.classe)} permissao={escrita} hrefFila={hrefFila} />
    </BlocoRecolhivel>}
  </div>;
}
