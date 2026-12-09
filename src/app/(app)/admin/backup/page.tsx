import { notFound } from "next/navigation";
import { CircleCheck, Clock, Cloud, Database, FlaskConical, Hand, ListChecks, Lock, Settings2 } from "lucide-react";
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
import { TiraDeDias, type EstadoDoDiaNaTira } from "@/components/ui/TiraDeDias";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { COLUNA_PELO_CONTEUDO, TabelaPadrao, TextoDaCelula } from "@/components/shared/ListaResponsiva";
import { CodigoParaCopiar } from "@/components/shared/CodigoParaCopiar";
import { AcoesDoBackup } from "@/components/admin/backup/AcoesDoBackup";
import { CancelarPedidoDeBackup, PassoFeitoHoje } from "@/components/admin/backup/BotoesDoBackup";
import { RegistrarBackupManual } from "@/components/admin/backup/RegistrarBackupManual";
import { ChaveDoServico } from "@/components/admin/backup/ChaveDoServico";
import { formatarBytes } from "@/lib/fileSize";
import { formatarNumero, formatInstantDate, formatInstantDateTime } from "@/lib/format";
import { lerPainelDoBackup, type PedidoDaTela } from "@/lib/backup/painelServidor";
import { duracaoLegivel, linhasDasCopias, linhasDosTestes, type LinhaDaCopia } from "@/lib/backup/linhas";
import {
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
  const abertos = Object.values(painel.abertos).filter((p): p is PedidoDaTela => !!p);

  return (
    <PageContainer>
      <PageHeader
        title="Backup"
        meta="Banco e arquivos do Connect inteiro · cópia cifrada no Cloudflare R2"
        action={<AcoesDoBackup abertos={{ backup: desde(painel.abertos.backup), teste: desde(painel.abertos.teste) }} />}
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

      <div className="mb-5 flex flex-wrap items-center gap-x-3 gap-y-1 text-ui">
        <span className="text-fg-muted">Últimos 14 dias</span>
        <TiraDeDias rotulo="As cópias dos últimos 14 dias" dias={tira.map((d) => ({ chave: d.dia, estado: NA_TIRA[d.estado], rotulo: d.rotulo }))} />
        <span className="text-helper text-fg-muted">{resumoDaTira(tira)}</span>
      </div>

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
                <table className="w-full min-w-180">
                  <thead>
                    <tr>
                      <th className="text-left">Quando</th>
                      <th className={COLUNA_PELO_CONTEUDO}>Guardada como</th>
                      <th className={COLUNA_PELO_CONTEUDO}>Banco</th>
                      <th className={COLUNA_PELO_CONTEUDO}>Arquivos</th>
                      <th className={COLUNA_PELO_CONTEUDO}>Novo no R2</th>
                      <th className={COLUNA_PELO_CONTEUDO}>Tempo</th>
                      <th className={COLUNA_PELO_CONTEUDO}>Código</th>
                      <th className={COLUNA_PELO_CONTEUDO}>
                        <span className="sr-only">Detalhes</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {linhas.map((l) =>
                      l.tipo === "falha" ? (
                        <tr key={l.chave} className="border-b border-border-soft bg-danger/5">
                          <td className="text-left">{formatInstantDateTime(l.quando)}</td>
                          <td colSpan={7} className="text-left">
                            <span className="inline-flex flex-wrap items-center gap-2">
                              <Selo tom="perigo">Falhou</Selo>
                              <TextoDaCelula largura="max-w-160" className="text-danger-fg">
                                {l.motivo ?? "O serviço não disse o motivo. Veja o log do serviço no EasyPanel."}
                              </TextoDaCelula>
                            </span>
                          </td>
                        </tr>
                      ) : (
                        <tr key={l.chave} className={`border-b border-border-soft ${selecionada?.chave === l.chave ? "bg-surface-hover" : ""}`}>
                          <td className="text-left">{formatInstantDateTime(l.quando)}</td>
                          <td>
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
                          <td className="tabular-nums">{l.banco?.tamanho != null ? formatarBytes(l.banco.tamanho) : "—"}</td>
                          <td className="tabular-nums">
                            {l.pastas?.tamanho != null ? formatarBytes(l.pastas.tamanho) : "—"}
                            {l.pastas && l.pastas.faltam.length > 0 && (
                              <Selo tom="perigo" className="ml-1">
                                {l.pastas.faltam.length === 1 ? `falta ${l.pastas.faltam[0]}` : `faltam ${l.pastas.faltam.length} pastas`}
                              </Selo>
                            )}
                          </td>
                          <td className="tabular-nums">{l.novo === null ? "—" : `+${formatarBytes(l.novo)}`}</td>
                          <td className="tabular-nums">{duracaoLegivel(l.duracaoSeg)}</td>
                          <td className="font-mono">{l.banco?.codigo ?? l.pastas?.codigo ?? "—"}</td>
                          <td>
                            <Button href={href("copias", `?copia=${encodeURIComponent(l.chave)}#copia`)} variant="link" size="xs">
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
          {selecionada ? (
            <Card id="copia" className="scroll-mt-4">
              <DetalheDaCopia linha={selecionada} />
            </Card>
          ) : (
            copias[0] && (
              <BlocoRecolhivel titulo="Como baixar ou restaurar" resumo={`a cópia mais nova, ${copias[0].banco?.codigo ?? copias[0].pastas?.codigo ?? ""}`} className="bg-surface shadow-xs">
                <DetalheDaCopia linha={copias[0]} />
              </BlocoRecolhivel>
            )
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
                <table className="w-full min-w-180">
                  <thead>
                    <tr>
                      <th className="text-left">Quando</th>
                      <th className={COLUNA_PELO_CONTEUDO}>Quem pediu</th>
                      <th className={COLUNA_PELO_CONTEUDO}>Cópia testada</th>
                      <th className="text-left">Resultado</th>
                      <th className={COLUNA_PELO_CONTEUDO}>Tabelas</th>
                      <th className={COLUNA_PELO_CONTEUDO}>Contagens</th>
                      <th className={COLUNA_PELO_CONTEUDO}>Tempo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {testes.map((t) => (
                      <tr key={t.id} className={`border-b border-border-soft ${t.ok ? "" : "bg-danger/5"}`}>
                        <td className="text-left">{formatInstantDateTime(t.quando)}</td>
                        <td className={t.quemPediu === "Automático" ? "text-fg-muted" : ""}>{t.quemPediu}</td>
                        <td className="font-mono">{t.copiaTestada ?? "—"}</td>
                        <td className="text-left">
                          <span className="inline-flex flex-wrap items-center gap-2">
                            <Selo tom={t.ok ? "sucesso" : "perigo"}>{t.ok ? "Passou" : "Falhou"}</Selo>
                            {!t.ok && (
                              <TextoDaCelula largura="max-w-96" className="text-danger-fg">
                                {[t.motivo, ...t.problemas].filter(Boolean).join("; ") || "Sem motivo no relatório."}
                              </TextoDaCelula>
                            )}
                          </span>
                        </td>
                        <td className="tabular-nums">{t.tabelas === null ? "—" : formatarNumero(t.tabelas, 0)}</td>
                        <td className="tabular-nums">{t.contagensConferidas ? `${t.contagensQueBateram} de ${t.contagensConferidas}` : "—"}</td>
                        <td className="tabular-nums">{duracaoLegivel(t.duracaoSeg)}</td>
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
          <CascoDaTabela contagem={contarItens(painel.totalDeManuais, "backup manual", "backups manuais")} acoes={<RegistrarBackupManual />}>
            {painel.manuais.length === 0 ? (
              <EmptyState
                icon={<Hand />}
                title="Nenhum backup manual registrado"
                description="Rode o backup-manual.ps1 no notebook e registre aqui o .json que ele grava ao lado do arquivo."
              />
            ) : (
              <TabelaPadrao>
                <table className="w-full min-w-180">
                  <thead>
                    <tr>
                      <th className="text-left">Quando</th>
                      <th className={COLUNA_PELO_CONTEUDO}>Quem</th>
                      <th className="text-left">Arquivo</th>
                      <th className={COLUNA_PELO_CONTEUDO}>Tamanho</th>
                      <th className={COLUNA_PELO_CONTEUDO}>Conferência</th>
                      <th className={COLUNA_PELO_CONTEUDO}>SHA-256</th>
                      <th className="text-left">Onde guardou</th>
                    </tr>
                  </thead>
                  <tbody>
                    {painel.manuais.map((m) => (
                      <tr key={m.id} className="border-b border-border-soft">
                        <td className="text-left">{formatInstantDateTime(m.feitoEm)}</td>
                        <td>{m.registradoPorNome}</td>
                        <td className="text-left font-mono">
                          <TextoDaCelula largura="max-w-72">{m.arquivo}</TextoDaCelula>
                        </td>
                        <td className="tabular-nums">{m.tamanho === null ? "—" : formatarBytes(m.tamanho)}</td>
                        <td>
                          <Selo tom={m.resultado === "ok" ? "sucesso" : m.resultado === "desconhecido" ? "neutro" : "atencao"}>{ROTULO_DO_RESULTADO[m.resultado] ?? m.resultado}</Selo>
                        </td>
                        <td className="font-mono" title={m.sha256}>
                          {m.sha256.slice(0, 8)}…{m.sha256.slice(-4)}
                        </td>
                        <td className="text-left">
                          <TextoDaCelula largura="max-w-64">{m.ondeGuardou}</TextoDaCelula>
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
          <Card>
            <h2 className="mb-3 text-section font-semibold text-fg">O serviço de backup</h2>
            <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-ui sm:grid-cols-2 xl:grid-cols-3">
              <Item rotulo="Horário">Todo dia às {horaDoBackup} (Brasília)</Item>
              <Item rotulo="Teste de restauração">Dia {diaDoTeste} de cada mês, depois da cópia</Item>
              <Item rotulo="Retenção">
                {reter.diarios} diárias · {reter.semanais} semanais · {reter.mensais} mensais
              </Item>
              <Item rotulo="Conferência dos dados">5% do guardado, aos domingos</Item>
              <Item rotulo="Destino">{configuracao?.destino ?? "—"}</Item>
              <Item rotulo="Versão do restic">{configuracao?.versao_restic ?? "—"}</Item>
              <Item rotulo="Último relatório">{ultimoBackup ? formatInstantDateTime(ultimoBackup.terminadaEm) : "Nenhum ainda"}</Item>
              <div className="sm:col-span-2 xl:col-span-3">
                <dt className="text-helper text-fg-muted">Pastas copiadas</dt>
                <dd className="mt-1">
                  <PastasDaCopia caminhos={ultimoBackup?.detalhes.volumes ?? []} semRelatorio={!ultimoBackup} />
                </dd>
              </div>
            </dl>
            <Aviso tom="info" icone={<Lock size={14} />} className="mt-4">
              {configuracao ? "Valores do último relatório do serviço." : "Ainda sem relatório: estes são os valores de fábrica."} Mudar qualquer valor: nas variáveis do serviço de backup no EasyPanel
              (HORA_DO_BACKUP, DIA_DO_TESTE_DE_RESTAURACAO, RETER_DIARIOS, RETER_SEMANAIS, RETER_MENSAIS, VOLUMES). Senhas e chaves nunca aparecem aqui.
            </Aviso>
          </Card>

          <Card>
            <h2 className="mb-1 text-section font-semibold text-fg">Avisos de falha</h2>
            <ul className="mb-3 flex list-disc flex-col gap-1 pl-5 text-ui text-fg-secondary">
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
            <BlocoRecolhivel titulo="Como ligar o Healthchecks ao Slack" resumo="feito uma vez, fora do Connect">
              <ol className="flex list-decimal flex-col gap-1 pl-5 text-ui text-fg-secondary">
                <li>No Healthchecks, crie o monitor do backup com período de 1 dia e tolerância de 2 horas, e copie o endereço de ping.</li>
                <li>No EasyPanel, cole o endereço na variável PING_URL do serviço de backup e reinicie o serviço.</li>
                <li>No Healthchecks, abra “Integrations”, escolha “Slack” e clique em “Add Integration”: o Slack pede para escolher o canal (o de alertas da Tech).</li>
                <li>Volte ao monitor do backup e, em “Integrations”, deixe o Slack ligado.</li>
                <li>Teste: em “Integrations”, “Test!” manda uma mensagem de exemplo ao canal.</li>
              </ol>
            </BlocoRecolhivel>
          </Card>

          <Card>
            <h2 className="mb-1 text-section font-semibold text-fg">Chave do serviço</h2>
            <p className="mb-3 text-helper text-fg-muted">
              O serviço manda o relatório e busca os pedidos com esta chave (variáveis CONNECT_URL e CONNECT_TOKEN). Ela só serve para isso: não lê nada do Connect. Sem ela, o serviço
              funciona como antes, só sem falar com o Connect.
            </p>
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
          </Card>

          {painel.pedidos.length > 0 && (
            <CascoDaTabela contagem={contarItens(painel.pedidos.length, "pedido recente", "pedidos recentes")}>
              <TabelaPadrao>
                <table className="w-full min-w-150">
                  <thead>
                    <tr>
                      <th className="text-left">Quando</th>
                      <th className={COLUNA_PELO_CONTEUDO}>Pedido</th>
                      <th className={COLUNA_PELO_CONTEUDO}>Quem</th>
                      <th className={COLUNA_PELO_CONTEUDO}>Situação</th>
                      <th className="text-left">Motivo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {painel.pedidos.map((p) => (
                      <tr key={p.id} className="border-b border-border-soft">
                        <td className="text-left">{formatInstantDateTime(p.pedidoEm)}</td>
                        <td>{ROTULO_DO_PEDIDO[p.tipo as TipoDePedido]}</td>
                        <td>{p.pedidoPorNome}</td>
                        <td>
                          <Selo tom={p.situacao === "FEITO" ? "sucesso" : p.situacao === "FALHOU" || p.situacao === "PERDIDO" ? "perigo" : p.situacao === "CANCELADO" ? "neutro" : "marca"}>
                            {ROTULO_DA_SITUACAO_DO_PEDIDO[p.situacao as keyof typeof ROTULO_DA_SITUACAO_DO_PEDIDO] ?? p.situacao}
                          </Selo>
                        </td>
                        <td className="text-left">
                          <TextoDaCelula largura="max-w-72">{p.motivo ?? "—"}</TextoDaCelula>
                        </td>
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

function Item({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-helper text-fg-muted">{rotulo}</dt>
      <dd className="text-fg">{children}</dd>
    </div>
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

/** O que entrou numa cópia e como baixá-la ou restaurá-la pelo notebook (escolhas 2.3 e 2.4). */
function DetalheDaCopia({ linha }: { linha: Extract<LinhaDaCopia, { tipo: "copia" }> }) {
  const contagens = Object.entries(linha.contagens ?? {});
  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-section font-semibold text-fg">Cópia de {formatInstantDateTime(linha.quando)}</h2>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="flex flex-col gap-1 text-ui">
          <p className="text-micro font-semibold uppercase tracking-wide text-fg-muted">Banco</p>
          {linha.banco ? (
            <>
              <p className="text-fg-secondary">
                Código <span className="font-mono text-fg">{linha.banco.codigo}</span>
                {linha.versaoDoMysql && <> · MySQL {linha.versaoDoMysql}</>}
              </p>
              <p className="text-fg-secondary">Última migration: {linha.ultimaMigration ?? "—"}</p>
              {contagens.length > 0 && <p className="text-fg-secondary">{contagens.map(([t, n]) => `${t} ${n < 0 ? "—" : formatarNumero(n, 0)}`).join(" · ")}</p>}
            </>
          ) : (
            <p className="text-fg-muted">Esta rodada não copiou o banco.</p>
          )}
        </div>
        <div className="flex flex-col gap-1 text-ui">
          <p className="text-micro font-semibold uppercase tracking-wide text-fg-muted">
            Pastas {linha.pastas ? `(${PASTAS_ESPERADAS.length - linha.pastas.faltam.length} de ${PASTAS_ESPERADAS.length})` : ""}
          </p>
          {linha.pastas ? <PastasDaCopia caminhos={linha.pastas.caminhos} /> : <p className="text-fg-muted">Esta rodada não copiou as pastas.</p>}
        </div>
      </div>
      <div className="flex flex-col gap-3">
        <p className="text-micro font-semibold uppercase tracking-wide text-fg-muted">Baixar pelo notebook (PowerShell, com o Docker Desktop)</p>
        {comandosDaCopia({ banco: linha.banco?.codigo ?? null, pastas: linha.pastas?.codigo ?? null }).map((c) => (
          <CodigoParaCopiar key={c.rotulo} rotulo={c.rotulo} codigo={c.codigo} />
        ))}
      </div>
      <div className="flex flex-col gap-2">
        <p className="text-micro font-semibold uppercase tracking-wide text-fg-muted">Restaurar de verdade (incidente)</p>
        <ol className="flex list-decimal flex-col gap-1 pl-5 text-ui text-fg-secondary">
          {roteiroDoIncidente(linha.banco?.codigo ?? null).map((passo) => (
            <li key={passo}>{passo}</li>
          ))}
        </ol>
      </div>
    </div>
  );
}
