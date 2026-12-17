import { notFound } from "next/navigation";
import { CircleCheck, Clock, Cloud, Database, FlaskConical, Hand, ListChecks, Lock, Settings2, TriangleAlert } from "lucide-react";
import { getAuthContext } from "@/lib/auth/context";
import { PageContainer } from "@/components/shared/PageContainer";
import { PageHeader } from "@/components/ui/PageHeader";
import { Aviso } from "@/components/ui/Aviso";
import { Card } from "@/components/ui/Card";
import { Selo } from "@/components/ui/Selo";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { AbasDeLink } from "@/components/ui/AbasDeLink";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { FaixaDaTira, type EstadoDoDiaNaTira } from "@/components/ui/TiraDeDias";
import { FormSection } from "@/components/ui/FormSection";
import { PassosNumerados } from "@/components/ui/PassosNumerados";
import { SecaoDaTela } from "@/components/ui/SecaoDaTela";
import { ParesRotuloValor } from "@/components/ui/ParesRotuloValor";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { CabecalhoDeAcoes, COLUNA_PELO_CONTEUDO, TabelaPadrao, TextoDaCelula } from "@/components/shared/ListaResponsiva";
import { CodigoParaCopiar } from "@/components/shared/CodigoParaCopiar";
import { AcoesDoBackup } from "@/components/admin/backup/AcoesDoBackup";
import { CancelarPedidoDeBackup, PassoFeitoHoje } from "@/components/admin/backup/BotoesDoBackup";
import { RegistrarBackupManual } from "@/components/admin/backup/RegistrarBackupManual";
import { ChaveDoServico } from "@/components/admin/backup/ChaveDoServico";
import { CopiaDoBucket, CopiaDoSped } from "@/components/admin/backup/CopiaDoBucket";
import { formatarBytes } from "@/lib/fileSize";
import { formatarNumero, formatInstantDate, formatInstantDateTime } from "@/lib/format";
import { lerPainelDoBackup, type PedidoDaTela } from "@/lib/backup/painelServidor";
import { duracaoLegivel, linhasDasCopias, linhasDosTestes, type LinhaDaCopia } from "@/lib/backup/linhas";
import {
  AVISOS_DO_INCIDENTE,
  COPIA_ATRASADA_HORAS,
  INTERVALO_DOS_PEDIDOS_MIN,
  PASTAS_ESPERADAS,
  RETENCAO_PADRAO,
  ROTULO_DA_RETENCAO,
  ROTULO_DO_PEDIDO,
  ROTULO_DA_SITUACAO_DO_PEDIDO,
  comandosDaCopia,
  frasesDoCusto,
  frequenciaDoPasso,
  horaValida,
  nomeDaPasta,
  passosAtrasados,
  pastasQueFaltam,
  pedidoPerdido,
  proximaCopia,
  proximoTeste,
  quandoCurto,
  resumoDaTira,
  roteiroDoIncidente,
  situacaoDoBackup,
  tiraDosDias,
  type EstadoDoDia,
  type TipoDePedido,
} from "@/lib/backup/regras";
import { ROTULO_DO_RESULTADO } from "@/lib/backup/manual";

export const dynamic = "force-dynamic";

const ABAS = ["copias", "testes", "manual", "passos", "config"] as const;
type Aba = (typeof ABAS)[number];

const NA_TIRA: Record<EstadoDoDia, EstadoDoDiaNaTira> = { certa: "ok", falhou: "falha", faltou: "vazio", hoje: "pendente" };
const TOM_DO_AVISO = { sucesso: "sucesso", atencao: "atencao", perigo: "perigo", neutro: "info" } as const;

const diaEMes = (d: Date) => formatInstantDate(d, { day: "2-digit", month: "2-digit" });

/**
 * O backup da plataforma (09/12/2026, FUN-1296): Configurações › Plataforma ›
 * Backup, só para o Super Admin. Desenho B da página de opções: a frase de
 * situação, quatro números, a tira dos 14 dias e cinco abas — Cópias, Testes,
 * Backup manual, Passos à mão e Como está configurado. É o "resumo acima das
 * abas" do Estoque e do Orquestrador.
 *
 * Tela de plataforma, não de escritório: os dados do backup não têm tenant, e
 * a página, as ações e a leitura conferem o Super Admin no servidor. Baixar e
 * restaurar não acontecem aqui: a tela mostra os comandos para o notebook,
 * porque o Connect nunca tem a senha do restic (escolhas 2.3 e 2.4).
 */
export default async function BackupPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const ctx = await getAuthContext();
  if (ctx.role !== "SUPER_ADMIN") notFound();
  const params = await searchParams;
  const aba: Aba = ABAS.find((a) => a === params.aba) ?? "copias";
  const agora = new Date();
  const painel = await lerPainelDoBackup(agora);

  if (painel.situacao === "sem-tabelas") {
    return (
      <PageContainer>
        <PageHeader title="Backup" />
        <Aviso tom="atencao">Falta aplicar a migration 20261209160000_backup_da_plataforma neste banco. Depois do migrate deploy, a tela abre.</Aviso>
      </PageContainer>
    );
  }

  const { rodadas } = painel;
  const configuracao = rodadas.find((r) => r.detalhes.configuracao)?.detalhes.configuracao ?? null;
  const reter = configuracao?.reter ?? RETENCAO_PADRAO;
  const horaDoBackup = configuracao?.hora && horaValida(configuracao.hora) ? configuracao.hora : "03:15";
  const diaDoTeste = configuracao?.dia_do_teste ?? 1;
  const ultimaBoa = rodadas.find((r) => r.tipo === "backup" && r.ok) ?? null;
  const ultimoTeste = rodadas.find((r) => r.tipo === "teste") ?? null;
  const ultimoBackup = rodadas.find((r) => r.tipo === "backup") ?? null;
  const tamanho = rodadas.find((r) => r.tipo === "backup" && r.tamanhoNoDestino !== null)?.tamanhoNoDestino ?? null;
  const linhas = linhasDasCopias(painel.copias, rodadas, reter);
  const copias = linhas.filter((l): l is Extract<LinhaDaCopia, { tipo: "copia" }> => l.tipo === "copia");
  const nomeDoPedido = new Map(painel.pedidos.map((p) => [p.id, p.pedidoPorNome]));
  const testes = linhasDosTestes(rodadas, nomeDoPedido);
  const atrasados = passosAtrasados(painel.passos);
  const situacao = situacaoDoBackup({
    agora,
    rodadas: rodadas.map((r) => ({ tipo: r.tipo === "teste" ? "teste" : "backup", ok: r.ok, terminadaEm: r.terminadaEm, motivo: r.motivo })),
    passosAtrasados: atrasados,
  });
  const tira = tiraDosDias(rodadas, agora);
  const copiaAtrasada = !ultimaBoa || agora.getTime() - ultimaBoa.terminadaEm.getTime() > COPIA_ATRASADA_HORAS * 3_600_000;
  const desde = (p: PedidoDaTela | undefined) =>
    p ? { situacao: p.situacao, desde: formatInstantDateTime(p.pegoEm ?? p.pedidoEm, { hour: "2-digit", minute: "2-digit" }) } : null;
  const href = (a: Aba, extra = "") => `/admin/backup${a === "copias" ? "" : `?aba=${a}`}${extra}`;
  const selecionada = params.copia ? copias.find((c) => c.chave === params.copia) ?? null : null;
  // A cópia do "Como baixar ou restaurar": a escolhida na tabela ou, sem escolha, a mais nova.
  const naTela = selecionada ?? copias[0] ?? null;
  const abertos = Object.values(painel.abertos).filter((p): p is PedidoDaTela => !!p);

  return (
    <PageContainer>
      <PageHeader
        title="Backup"
        meta="Banco e arquivos do Connect inteiro · cópia cifrada no Cloudflare R2"
        action={
          aba === "manual" ? <RegistrarBackupManual /> : <AcoesDoBackup abertos={{ backup: desde(painel.abertos.backup), teste: desde(painel.abertos.teste) }} />
        }
      />

      <div className="mb-4 flex flex-col gap-2">
        <Aviso tom={TOM_DO_AVISO[situacao.tom]}>
          <strong>{situacao.titulo}</strong> {situacao.frase}
        </Aviso>
        {abertos.map((p) => (
          <Aviso key={p.id} tom="info">
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>
                <strong>{ROTULO_DO_PEDIDO[p.tipo]}</strong>, pedido por {p.pedidoPorNome} às {formatInstantDateTime(p.pedidoEm, { hour: "2-digit", minute: "2-digit" })}:{" "}
                {p.situacao === "PENDENTE"
                  ? `esperando o serviço, que pergunta a cada ${INTERVALO_DOS_PEDIDOS_MIN} minutos.`
                  : pedidoPerdido(p, agora)
                    ? "o serviço pegou e não respondeu. Confira o serviço de backup no EasyPanel."
                    : `em andamento desde ${formatInstantDateTime(p.pegoEm ?? p.pedidoEm, { hour: "2-digit", minute: "2-digit" })}.`}
              </span>
              {p.situacao === "PENDENTE" && <CancelarPedidoDeBackup id={p.id} />}
            </span>
          </Aviso>
        ))}
      </div>

      <FaixaDeTotais
        className="mb-4"
        itens={[
          {
            rotulo: "Última cópia boa",
            valor: ultimaBoa ? quandoCurto(ultimaBoa.terminadaEm, agora) : "Nenhuma",
            icone: <CircleCheck />,
            tom: copiaAtrasada ? "text-danger" : "text-success-fg",
            detalhe: ultimaBoa ? `levou ${duracaoLegivel(ultimaBoa.detalhes.duracaoSeg)}` : "o serviço ainda não relatou",
          },
          {
            rotulo: "Guardado no R2",
            valor: tamanho === null ? "—" : formatarBytes(tamanho),
            icone: <Cloud />,
            detalhe: tamanho === null ? "sem relatório ainda" : frasesDoCusto(tamanho),
          },
          {
            rotulo: "Próxima cópia",
            valor: quandoCurto(proximaCopia(agora, horaDoBackup), agora),
            icone: <Clock />,
            detalhe: contarItens(copias.length, "cópia guardada", "cópias guardadas"),
          },
          {
            rotulo: "Teste de restauração",
            valor: ultimoTeste ? `${ultimoTeste.ok ? "Passou" : "Falhou"} em ${diaEMes(ultimoTeste.terminadaEm)}` : "Nenhum",
            icone: <FlaskConical />,
            tom: ultimoTeste ? (ultimoTeste.ok ? "text-success-fg" : "text-danger") : "text-warning-fg",
            detalhe: `próximo automático: ${diaEMes(proximoTeste(agora, diaDoTeste, horaDoBackup))}`,
          },
        ]}
      />

      <FaixaDaTira
        className="mb-5"
        titulo="Últimos 14 dias"
        resumo={resumoDaTira(tira)}
        rotulo="As cópias dos últimos 14 dias"
        dias={tira.map((d) => ({ chave: d.dia, estado: NA_TIRA[d.estado], rotulo: d.rotulo }))}
      />

      <AbasDeLink
        ativa={aba}
        aria-label="Partes do backup"
        abas={[
          { chave: "copias", rotulo: "Cópias", href: href("copias"), icone: <Database size={16} />, contagem: copias.length },
          { chave: "testes", rotulo: "Testes", href: href("testes"), icone: <FlaskConical size={16} />, contagem: testes.length },
          { chave: "manual", rotulo: "Backup manual", href: href("manual"), icone: <Hand size={16} />, contagem: painel.totalDeManuais },
          {
            chave: "passos",
            rotulo: "Passos à mão",
            href: href("passos"),
            icone: <ListChecks size={16} />,
            contagem: atrasados || undefined,
            dica: atrasados ? `${atrasados} ${atrasados === 1 ? "passo atrasado" : "passos atrasados"}` : undefined,
          },
          { chave: "config", rotulo: "Como está configurado", href: href("config"), icone: <Settings2 size={16} /> },
        ]}
      />

      {aba === "copias" && (
        <div className="flex flex-col gap-4">
          <CascoDaTabela contagem={contarItens(copias.length, "cópia", "cópias")}>
            {linhas.length === 0 ? (
              <EmptyState
                icon={<Database />}
                title="Nenhuma cópia ainda"
                description="As cópias aparecem quando o serviço de backup mandar o primeiro relatório. Ele precisa do R2 e da chave do serviço (aba “Como está configurado”)."
              />
            ) : (
              <TabelaPadrao>
                <table className="w-full">
                  <thead>
                    <tr>
                      <th className={COLUNA_PELO_CONTEUDO}>Quando</th>
                      <th className={COLUNA_PELO_CONTEUDO}>Situação</th>
                      <th className={COLUNA_PELO_CONTEUDO}>Guardada como</th>
                      <th className={COLUNA_PELO_CONTEUDO}>Banco</th>
                      <th className={COLUNA_PELO_CONTEUDO}>Arquivos</th>
                      <th className={COLUNA_PELO_CONTEUDO}>Novo no R2</th>
                      <th className={COLUNA_PELO_CONTEUDO}>Tempo</th>
                      <th className={COLUNA_PELO_CONTEUDO}>Código</th>
                      <CabecalhoDeAcoes />
                    </tr>
                  </thead>
                  <tbody>
                    {linhas.map((l) =>
                      l.tipo === "falha" ? (
                        <tr key={l.chave} className="border-b border-border-soft bg-danger/5">
                          <td className={COLUNA_PELO_CONTEUDO}>{formatInstantDateTime(l.quando)}</td>
                          <td className={COLUNA_PELO_CONTEUDO}>
                            <SituacaoNaCelula ok={false} motivo={l.motivo ?? "O serviço não disse o motivo. Veja o log do serviço no EasyPanel."} />
                          </td>
                          <td className="text-fg-muted">—</td>
                          <td className="text-fg-muted">—</td>
                          <td className="text-fg-muted">—</td>
                          <td className="text-fg-muted">—</td>
                          <td className="text-fg-muted">—</td>
                          <td className="text-fg-muted">—</td>
                          <td />
                        </tr>
                      ) : (
                        <tr key={l.chave} className={`border-b border-border-soft ${selecionada?.chave === l.chave ? "bg-surface-hover" : l.falhou ? "bg-danger/5" : ""}`.trim()}>
                          <td className={COLUNA_PELO_CONTEUDO}>{formatInstantDateTime(l.quando)}</td>
                          <td className={COLUNA_PELO_CONTEUDO}>
                            {/* A rodada guardou as cópias e falhou depois (a cópia do bucket, por exemplo): o motivo aparece aqui. */}
                            <SituacaoNaCelula ok={!l.falhou} motivo={l.falhou?.motivo ?? "O serviço não disse o motivo. Veja o log do serviço no EasyPanel."} />
                          </td>
                          <td className={COLUNA_PELO_CONTEUDO}>
                            <span className="inline-flex gap-1">
                              {l.motivos.length === 0 ? (
                                <span className="text-fg-muted">—</span>
                              ) : (
                                l.motivos.map((m) => (
                                  <Selo key={m} tom={m === "diaria" ? "neutro" : "marca"}>
                                    {ROTULO_DA_RETENCAO[m]}
                                  </Selo>
                                ))
                              )}
                            </span>
                          </td>
                          <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{l.banco?.tamanho != null ? formatarBytes(l.banco.tamanho) : "—"}</td>
                          <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>
                            <span className="inline-flex items-center gap-1">
                              {l.pastas?.tamanho != null ? formatarBytes(l.pastas.tamanho) : "—"}
                              {l.pastas && l.pastas.faltam.length > 0 && (
                                <Selo tom="perigo">{l.pastas.faltam.length === 1 ? `falta ${l.pastas.faltam[0]}` : `faltam ${l.pastas.faltam.length} pastas`}</Selo>
                              )}
                            </span>
                          </td>
                          <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{l.novo === null ? "—" : `+${formatarBytes(l.novo)}`}</td>
                          <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{duracaoLegivel(l.duracaoSeg)}</td>
                          <td className={`${COLUNA_PELO_CONTEUDO} font-mono`}>{l.banco?.codigo ?? l.pastas?.codigo ?? "—"}</td>
                          <td className={COLUNA_PELO_CONTEUDO}>
                            <Button href={href("copias", `?copia=${encodeURIComponent(l.chave)}#copia`)} variant="secondary" size="xs">
                              Ver o que entrou<span className="sr-only"> na cópia de {formatInstantDateTime(l.quando)}</span>
                            </Button>
                          </td>
                        </tr>
                      ),
                    )}
                  </tbody>
                </table>
              </TabelaPadrao>
            )}
          </CascoDaTabela>
          <p className="text-helper text-fg-muted">
            “Novo no R2” é o que a cópia acrescentou: o restic guarda só o que mudou. Ficam {reter.diarios} diárias, {reter.semanais} semanais e {reter.mensais} mensais.
          </p>
          {naTela && (
            <div id="copia" className="scroll-mt-4">
              <BlocoRecolhivel
                key={naTela.chave}
                abertoInicial={!!selecionada}
                titulo="Como baixar ou restaurar"
                resumo={resumoDaCopia(naTela, !selecionada)}
                resumoLongo
                className="bg-surface shadow-xs"
                classeDoConteudo="px-4 pb-4"
              >
                <DetalheDaCopia linha={naTela} />
              </BlocoRecolhivel>
            </div>
          )}
        </div>
      )}

      {aba === "testes" && (
        <div className="flex flex-col gap-4">
          <CascoDaTabela contagem={contarItens(testes.length, "teste", "testes")}>
            {testes.length === 0 ? (
              <EmptyState icon={<FlaskConical />} title="Nenhum teste de restauração ainda" description="O serviço testa sozinho no dia 1 de cada mês, depois da cópia. Peça um agora em “Mais ações”." />
            ) : (
              <TabelaPadrao>
                <table className="w-full">
                  <thead>
                    <tr>
                      <th className={COLUNA_PELO_CONTEUDO}>Quando</th>
                      <th className={COLUNA_PELO_CONTEUDO}>Situação</th>
                      <th>Quem pediu</th>
                      <th className={COLUNA_PELO_CONTEUDO}>Cópia testada</th>
                      <th className={COLUNA_PELO_CONTEUDO}>Tabelas</th>
                      <th className={COLUNA_PELO_CONTEUDO}>Contagens</th>
                      <th className={COLUNA_PELO_CONTEUDO}>Tempo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {testes.map((t) => (
                      <tr key={t.id} className={`border-b border-border-soft ${t.ok ? "" : "bg-danger/5"}`.trim()}>
                        <td className={COLUNA_PELO_CONTEUDO}>{formatInstantDateTime(t.quando)}</td>
                        <td className={COLUNA_PELO_CONTEUDO}>
                          <SituacaoNaCelula ok={t.ok} rotuloOk="Passou" motivo={[t.motivo, ...t.problemas].filter(Boolean).join("; ") || "Sem motivo no relatório."} />
                        </td>
                        <td className={t.quemPediu === "Automático" ? "text-fg-muted" : undefined}>
                          <TextoDaCelula linhas={2}>{t.quemPediu}</TextoDaCelula>
                        </td>
                        <td className={`${COLUNA_PELO_CONTEUDO} font-mono`}>{t.copiaTestada ?? "—"}</td>
                        <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{t.tabelas === null ? "—" : formatarNumero(t.tabelas, 0)}</td>
                        <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{t.contagensConferidas ? `${t.contagensQueBateram} de ${t.contagensConferidas}` : "—"}</td>
                        <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{duracaoLegivel(t.duracaoSeg)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TabelaPadrao>
            )}
          </CascoDaTabela>
          <Aviso tom="info" icone={<Clock size={14} />}>
            Próximo automático: {formatInstantDateTime(proximoTeste(agora, diaDoTeste, horaDoBackup))}, depois da cópia. O teste compara as contagens do banco restaurado com o manifesto da cópia. O teste de
            “dia ruim”, no notebook, fica em Passos à mão.
          </Aviso>
        </div>
      )}

      {aba === "manual" && (
        <div className="flex flex-col gap-4">
          <CascoDaTabela contagem={contarItens(painel.totalDeManuais, "backup manual", "backups manuais")}>
            {painel.manuais.length === 0 ? (
              <EmptyState
                icon={<Hand />}
                title="Nenhum backup manual registrado"
                description="Rode o backup-manual.ps1 no notebook e registre aqui o .json que ele grava ao lado do arquivo."
              />
            ) : (
              <TabelaPadrao>
                <table className="w-full">
                  <thead>
                    <tr>
                      <th className={COLUNA_PELO_CONTEUDO}>Quando</th>
                      <th className={COLUNA_PELO_CONTEUDO}>Conferência</th>
                      <th>Arquivo</th>
                      <th className={COLUNA_PELO_CONTEUDO}>Tamanho</th>
                      <th className={COLUNA_PELO_CONTEUDO}>SHA-256</th>
                      <th>Onde guardou</th>
                      <th>Quem</th>
                    </tr>
                  </thead>
                  <tbody>
                    {painel.manuais.map((m) => (
                      <tr key={m.id} className="border-b border-border-soft">
                        <td className={COLUNA_PELO_CONTEUDO}>{formatInstantDateTime(m.feitoEm)}</td>
                        <td className={COLUNA_PELO_CONTEUDO}>
                          <Selo tom={m.resultado === "ok" ? "sucesso" : m.resultado === "desconhecido" ? "neutro" : "atencao"}>{ROTULO_DO_RESULTADO[m.resultado] ?? m.resultado}</Selo>
                        </td>
                        <td className="font-mono">
                          <TextoDaCelula largura="max-w-56">{m.arquivo}</TextoDaCelula>
                        </td>
                        <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{m.tamanho === null ? "—" : formatarBytes(m.tamanho)}</td>
                        <td className={`${COLUNA_PELO_CONTEUDO} font-mono`} title={m.sha256}>
                          {m.sha256.slice(0, 8)}…{m.sha256.slice(-4)}
                        </td>
                        <td>
                          <TextoDaCelula largura="max-w-56" linhas={2}>
                            {m.ondeGuardou}
                          </TextoDaCelula>
                        </td>
                        <td>
                          <TextoDaCelula linhas={2}>{m.registradoPorNome}</TextoDaCelula>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TabelaPadrao>
            )}
          </CascoDaTabela>
          <Aviso tom="info" icone={<Lock size={14} />}>
            Só os dados do arquivo sobem — nome, tamanho, SHA-256 e o resultado —, nunca o dump nem a senha do 7-Zip. O roteiro do backup manual está em docs/BACKUP.md.
          </Aviso>
        </div>
      )}

      {aba === "passos" && (
        <Card className="flex flex-col divide-y divide-border-soft p-0">
          {painel.passos.map((p) => (
            <div key={p.chave} className="flex flex-wrap items-start gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 text-ui font-semibold text-fg">
                  {p.titulo}
                  {p.atrasado ? <Selo tom="atencao">Atrasado</Selo> : p.venceEm && <Selo tom="sucesso">Em dia até {diaEMes(p.venceEm)}</Selo>}
                </p>
                <p className="mt-0.5 text-helper text-fg-secondary">{p.como}</p>
                <p className="mt-1 text-helper text-fg-muted">
                  {p.ultimaVez ? `Última vez em ${formatInstantDate(p.ultimaVez)}, por ${p.quem}` : "Nunca marcado"} · {frequenciaDoPasso(p.cadaMeses)}
                </p>
              </div>
              <PassoFeitoHoje passo={p.chave} titulo={p.titulo} />
            </div>
          ))}
        </Card>
      )}

      {aba === "config" && (
        <div className="flex flex-col gap-4">
          <SecaoDaTela id="backup-servico" titulo="O serviço de backup">
            <ParesRotuloValor
              disposicao="grade"
              pares={[
                { rotulo: "Horário", valor: `Todo dia às ${horaDoBackup} (Brasília)` },
                { rotulo: "Teste de restauração", valor: `Dia ${diaDoTeste} de cada mês, depois da cópia` },
                { rotulo: "Retenção", valor: `${reter.diarios} diárias · ${reter.semanais} semanais · ${reter.mensais} mensais` },
                { rotulo: "Conferência dos dados", valor: "5% do guardado, aos domingos" },
                { rotulo: "Destino", valor: configuracao?.destino ?? "—" },
                { rotulo: "Versão do restic", valor: configuracao?.versao_restic ?? "—" },
                { rotulo: "Último relatório", valor: ultimoBackup ? formatInstantDateTime(ultimoBackup.terminadaEm) : "Nenhum ainda" },
                {
                  rotulo: "Pastas copiadas",
                  largo: true,
                  valor: <PastasDaCopia caminhos={ultimoBackup?.detalhes.volumes ?? []} semRelatorio={!ultimoBackup} />,
                },
                {
                  rotulo: "Cópia do bucket dos Arquivos",
                  largo: true,
                  valor: ultimoBackup ? (
                    <CopiaDoBucket arquivos={ultimoBackup.detalhes.arquivos} motivoDaRodada={ultimoBackup.motivo} />
                  ) : (
                    <span className="text-ui text-fg-muted">O serviço ainda não relatou.</span>
                  ),
                },
                {
                  rotulo: "Cópia do bucket do SPED",
                  largo: true,
                  valor: ultimoBackup ? <CopiaDoSped sped={ultimoBackup.detalhes.sped} /> : <span className="text-ui text-fg-muted">O serviço ainda não relatou.</span>,
                },
              ]}
            />
            <Aviso tom="info" icone={<Lock size={14} />}>
              {configuracao ? "Valores do último relatório do serviço." : "Ainda sem relatório: estes são os valores de fábrica."} Mudar qualquer valor: nas variáveis do serviço de backup no EasyPanel
              (HORA_DO_BACKUP, DIA_DO_TESTE_DE_RESTAURACAO, RETER_DIARIOS, RETER_SEMANAIS, RETER_MENSAIS, VOLUMES, ARQUIVOS_ORIGEM_BUCKET e as demais ARQUIVOS_*, SPED_ORIGEM_BUCKET e as demais SPED_*). Senhas e chaves nunca aparecem aqui.
            </Aviso>
          </SecaoDaTela>

          <SecaoDaTela id="backup-avisos" titulo="Avisos de falha">
            <ul className="flex list-disc flex-col gap-1 pl-5 text-ui text-fg-secondary">
              <li>No Connect: o sino dos Super Admins, a cada cópia ou teste de restauração que falha.</li>
              <li>
                No Slack: pelo Healthchecks, que também avisa quando o serviço para de mandar sinal — o que o Connect não consegue, se ele mesmo estiver fora do ar.{" "}
                {configuracao ? (
                  configuracao.aviso_externo ? (
                    <Selo tom="sucesso">PING_URL configurada</Selo>
                  ) : (
                    <Selo tom="perigo">Sem PING_URL: ninguém é avisado de fora</Selo>
                  )
                ) : null}
              </li>
            </ul>
            <BlocoRecolhivel titulo="Como ligar o Healthchecks ao Slack" resumo="5 passos, feito uma vez, fora do Connect" className="bg-surface-2" classeDoConteudo="px-4 pb-4">
              <PassosNumerados
                aria-label="Como ligar o Healthchecks ao Slack"
                passos={PASSOS_DO_HEALTHCHECKS.map((passo, i) => ({ chave: String(i), conteudo: <p>{passo}</p> }))}
              />
            </BlocoRecolhivel>
          </SecaoDaTela>

          <SecaoDaTela
            id="backup-chave"
            titulo="Chave do serviço"
            descricao="O serviço manda o relatório e busca os pedidos com esta chave (variáveis CONNECT_URL e CONNECT_TOKEN). Ela só serve para isso: não lê nada do Connect. Sem ela, o serviço funciona como antes, só sem falar com o Connect."
          >
            <ChaveDoServico
              existe={painel.chave.existe}
              version={painel.chave.version}
              resumo={
                painel.chave.existe ? (
                  <>
                    <span className="font-mono text-fg">{painel.chave.pista}</span>
                    {painel.chave.criadaPorNome && painel.chave.criadaEm && <>, criada por {painel.chave.criadaPorNome} em {formatInstantDate(painel.chave.criadaEm)}</>}
                    . Último contato do serviço: {painel.chave.ultimoContatoEm ? quandoCurto(painel.chave.ultimoContatoEm, agora) : "nunca"}.
                  </>
                ) : (
                  "Sem chave: o Connect não recebe relatório e os pedidos não saem."
                )
              }
            />
          </SecaoDaTela>

          {painel.pedidos.length > 0 && (
            <CascoDaTabela contagem={contarItens(painel.pedidos.length, "pedido recente", "pedidos recentes")}>
              <TabelaPadrao>
                <table className="w-full">
                  <thead>
                    <tr>
                      <th className={COLUNA_PELO_CONTEUDO}>Quando</th>
                      <th className={COLUNA_PELO_CONTEUDO}>Situação</th>
                      <th className={COLUNA_PELO_CONTEUDO}>Pedido</th>
                      <th>Quem</th>
                      <th>Motivo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {painel.pedidos.map((p) => (
                      <tr key={p.id} className="border-b border-border-soft">
                        <td className={COLUNA_PELO_CONTEUDO}>{formatInstantDateTime(p.pedidoEm)}</td>
                        <td className={COLUNA_PELO_CONTEUDO}>
                          <Selo tom={p.situacao === "FEITO" ? "sucesso" : p.situacao === "FALHOU" || p.situacao === "PERDIDO" ? "perigo" : p.situacao === "CANCELADO" ? "neutro" : "marca"}>
                            {ROTULO_DA_SITUACAO_DO_PEDIDO[p.situacao as keyof typeof ROTULO_DA_SITUACAO_DO_PEDIDO] ?? p.situacao}
                          </Selo>
                        </td>
                        <td className={COLUNA_PELO_CONTEUDO}>{ROTULO_DO_PEDIDO[p.tipo as TipoDePedido]}</td>
                        <td>
                          <TextoDaCelula linhas={2}>{p.pedidoPorNome}</TextoDaCelula>
                        </td>
                        <td>{p.motivo ? <TextoDaCelula largura="max-w-72">{p.motivo}</TextoDaCelula> : <span className="text-fg-muted">—</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TabelaPadrao>
            </CascoDaTabela>
          )}
        </div>
      )}
    </PageContainer>
  );
}

/** As seis pastas esperadas, com a que faltou em vermelho, e a que sobrou (fora da lista) em neutro. */
function PastasDaCopia({ caminhos, semRelatorio = false }: { caminhos: readonly string[]; semRelatorio?: boolean }) {
  if (semRelatorio) return <span className="text-ui text-fg-muted">O serviço ainda não relatou.</span>;
  const faltam = new Set(pastasQueFaltam(caminhos));
  const esperadas = new Set<string>(PASTAS_ESPERADAS);
  const extras = caminhos.map(nomeDaPasta).filter((n) => !esperadas.has(n));
  return (
    <span className="flex flex-wrap gap-1.5">
      {PASTAS_ESPERADAS.map((p) => (
        <Selo key={p} tom={faltam.has(p) ? "perigo" : "neutro"}>
          <span className="font-mono">{p}</span>
          {faltam.has(p) && " · faltou"}
        </Selo>
      ))}
      {extras.map((p) => (
        <Selo key={p} tom="neutro">
          <span className="font-mono">{p}</span>
        </Selo>
      ))}
    </span>
  );
}


/** Os passos do Healthchecks com o Slack, feitos uma vez, fora do Connect. */
const PASSOS_DO_HEALTHCHECKS = [
  "No Healthchecks, crie o monitor do backup com período de 1 dia e tolerância de 2 horas, e copie o endereço de ping.",
  "No EasyPanel, cole o endereço na variável PING_URL do serviço de backup e reinicie o serviço.",
  "No Healthchecks, abra “Integrations”, escolha “Slack” e clique em “Add Integration”: o Slack pede para escolher o canal (o de alertas da Tech).",
  "Volte ao monitor do backup e, em “Integrations”, deixe o Slack ligado.",
  "Teste: em “Integrations”, “Test!” manda uma mensagem de exemplo ao canal.",
] as const;

/**
 * A situação da linha numa coluna só (10/12/2026, BUG-1321): o selo e, quando
 * falhou, o motivo cortado numa linha com a dica. Era uma célula com colSpan
 * de toda a largura, que desmontava as colunas das linhas boas.
 */
function SituacaoNaCelula({ ok, rotuloOk = "Certa", motivo }: { ok: boolean; rotuloOk?: string; motivo?: string }) {
  if (ok) return <Selo tom="sucesso">{rotuloOk}</Selo>;
  return (
    <span className="inline-flex max-w-full items-center gap-2">
      <Selo tom="perigo">Falhou</Selo>
      {motivo && (
        <TextoDaCelula largura="max-w-40" className="text-danger-fg">
          {motivo}
        </TextoDaCelula>
      )}
    </span>
  );
}

/** O resumo na linha do "Como baixar ou restaurar": de quando é a cópia e o código. */
function resumoDaCopia(linha: Extract<LinhaDaCopia, { tipo: "copia" }>, maisNova: boolean): string {
  const codigo = linha.banco?.codigo ?? linha.pastas?.codigo;
  return [maisNova ? `a mais nova, de ${formatInstantDateTime(linha.quando)}` : `cópia de ${formatInstantDateTime(linha.quando)}`, codigo].filter(Boolean).join(" · ");
}

/**
 * O que entrou numa cópia e como baixá-la ou restaurá-la pelo notebook
 * (escolhas 2.3 e 2.4). Desde 10/12/2026 (BUG-1321) em três seções: os dados
 * da cópia em pares rótulo/valor, os comandos em passos numerados com o
 * "Copiar" e o roteiro do incidente com o aviso em destaque. Era texto corrido.
 */
function DetalheDaCopia({ linha }: { linha: Extract<LinhaDaCopia, { tipo: "copia" }> }) {
  const contagens = Object.entries(linha.contagens ?? {});
  const comandos = comandosDaCopia({ banco: linha.banco?.codigo ?? null, pastas: linha.pastas?.codigo ?? null });
  return (
    <div className="pt-1">
      <FormSection title="O que entrou" descricao={`Cópia de ${formatInstantDateTime(linha.quando)}.`}>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <ParesRotuloValor
            pares={[
              {
                rotulo: "Banco",
                valor: linha.banco ? <span className="font-mono">{linha.banco.codigo}</span> : <span className="text-fg-muted">Esta rodada não copiou o banco.</span>,
              },
              { rotulo: "MySQL", valor: linha.banco && (linha.versaoDoMysql ?? "—") },
              { rotulo: "Última migration", valor: linha.banco && (linha.ultimaMigration ? <span className="font-mono">{linha.ultimaMigration}</span> : "—") },
              {
                rotulo: "Pastas",
                valor: linha.pastas ? (
                  <span className="flex flex-col gap-1.5">
                    <span>
                      <span className="font-mono">{linha.pastas.codigo}</span>
                      <span className="text-fg-muted">
                        {" "}
                        · {PASTAS_ESPERADAS.length - linha.pastas.faltam.length} de {PASTAS_ESPERADAS.length}
                      </span>
                    </span>
                    <PastasDaCopia caminhos={linha.pastas.caminhos} />
                  </span>
                ) : (
                  <span className="text-fg-muted">Esta rodada não copiou as pastas.</span>
                ),
              },
              {
                rotulo: "Bucket dos Arquivos",
                valor: <CopiaDoBucket arquivos={linha.arquivos} motivoDaRodada={linha.falhou?.motivo ?? null} />,
              },
            ]}
          />
          {contagens.length > 0 && (
            <div className="flex flex-col gap-2">
              <p className="text-ui font-semibold text-fg">Contagens no manifesto</p>
              <dl className="grid grid-cols-1 gap-x-4 gap-y-1.5 text-ui sm:grid-cols-2">
                {contagens.map(([tabela, n]) => (
                  <div key={tabela} className="flex items-baseline justify-between gap-2 border-b border-border-soft pb-1">
                    <dt className="min-w-0 truncate font-mono text-fg-secondary" title={tabela}>
                      {tabela}
                    </dt>
                    <dd className="font-medium tabular-nums text-fg">{n < 0 ? "—" : formatarNumero(n, 0)}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
        </div>
      </FormSection>

      <FormSection title="Baixar pelo notebook" descricao="No PowerShell, com o Docker Desktop. O arquivo sai na pasta em que o PowerShell está.">
        <PassosNumerados
          aria-label="Baixar pelo notebook"
          passos={comandos.map((c) => ({
            chave: c.rotulo,
            conteudo: (
              <>
                <p>{c.rotulo}</p>
                <CodigoParaCopiar codigo={c.codigo} />
              </>
            ),
          }))}
        />
      </FormSection>

      <FormSection title="Restaurar de verdade (incidente)" descricao="Restaurar troca o banco que o próprio Connect usa: por isso não é um botão.">
        <Aviso tom="atencao" icone={<TriangleAlert />}>
          <ul className="flex flex-col gap-1">
            {AVISOS_DO_INCIDENTE.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        </Aviso>
        <PassosNumerados
          aria-label="Restaurar de verdade"
          passos={roteiroDoIncidente(linha.banco?.codigo ?? null).map((passo) => ({ chave: passo, conteudo: <p>{passo}</p> }))}
        />
      </FormSection>
    </div>
  );
}
