// "Férias, 13º e FGTS de antes do DP", na aba Implantação (17/12/2026,
// FUN-1274): o que cada colaborador traz do sistema de antes. A tabela mostra,
// ao lado do informado, as férias que ficam a gozar com ele: é o que se confere.

import { CampoComMascara } from "@/components/dp2/CampoComMascara";
import { FormularioDoDp2 } from "@/components/dp2/Formulario";
import { JanelaDeAcaoDoDp2 } from "@/components/dp2/JanelaDeAcaoDoDp2";
import { MenuDeAcoesDaLinha, type ItemDaLinha } from "@/components/dp2/MenuDeAcoesDaLinha";
import { Secao, SubtituloComDica } from "@/components/dp2/Secao";
import { EscolhaComBusca } from "@/components/shared/EscolhaComBusca";
import { CabecalhoDeAcoes, COLUNA_PELO_CONTEUDO, TabelaPadrao } from "@/components/shared/ListaResponsiva";
import { CampoData } from "@/components/ui/CampoData";
import { CampoForm } from "@/components/ui/CampoForm";
import { CampoNumero } from "@/components/ui/CampoNumero";
import { Selo } from "@/components/ui/Selo";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";
import { hojeIso } from "@/lib/datas/calendario";
import { historicoDeFerias, semTabelaVazio } from "@/lib/dp2/historicoAnteriorServidor";
import { periodosAquisitivos } from "@/lib/dp2/periodosDeFerias";
import { brl } from "@/lib/dp2/tela";
import { getPrisma } from "@/lib/prisma";
import { apagarHistoricoAnteriorAction, conferirHistoricoAnteriorAction, importarHistoricoAnteriorAction, informarHistoricoAnteriorAction } from "@/app/(app)/dp/acoes/historicoAnterior";
import { CamposDaLista } from "./CamposDoHistorico";
import type { PessoaDoDp, TelaDaEmpresa } from "./comum";

const iso = (d: Date) => d.toISOString().slice(0, 10);
const br = (s: string) => s.split("-").reverse().join("/");

export async function SecaoDoHistorico({ tela, pessoas }: { tela: TelaDaEmpresa; pessoas: PessoaDoDp[] }) {
  const prisma = getPrisma();
  const onde = { tenantId: tela.tenantId, companyId: tela.empresa.id };
  const hoje = hojeIso();
  const ano = Number(hoje.slice(0, 4));
  const [saldos, periodos] = await Promise.all([
    semTabelaVazio(prisma.dp2SaldoInicialPessoa.findMany({ where: onde }), null),
    semTabelaVazio(prisma.dp2SaldoInicialFerias.findMany({ where: onde, orderBy: { aquisitivoInicio: "asc" } }), null),
  ]);
  // Sem a migration de 17/12/2026, a seção avisa em vez de derrubar a aba inteira (BUG-1415).
  if (!saldos || !periodos) {
    return (
      <Secao titulo="Férias, 13º e FGTS de antes do DP" apoio="O que cada colaborador já gozou e recebeu no sistema de antes.">
        <VazioDeSecao>Ainda não disponível: falta atualizar o banco do Connect. As férias seguem contadas desde a admissão.</VazioDeSecao>
      </Secao>
    );
  }
  const ids = [...new Set([...saldos, ...periodos].map((l) => l.personId))];
  const [historico, gravadas] = await Promise.all([
    historicoDeFerias(tela.tenantId, ids, true),
    prisma.dp2Ferias.findMany({ where: { tenantId: tela.tenantId, personId: { in: ids } }, select: { personId: true, aquisitivoInicio: true, aquisitivoFim: true, diasGozo: true, diasAbono: true, faltas: true } }),
  ]);
  const linhas = ids
    .map((id) => {
      const pessoa = pessoas.find((p) => p.id === id);
      const s = saldos.find((x) => x.personId === id);
      const dela = periodos.filter((x) => x.personId === id);
      const aGozar = pessoa?.admissionDate
        ? periodosAquisitivos(
            pessoa.admissionDate,
            new Date(`${hoje}T00:00:00.000Z`),
            gravadas.filter((g) => g.personId === id).map((g) => ({ aquisitivoInicio: iso(g.aquisitivoInicio), aquisitivoFim: iso(g.aquisitivoFim), diasGozo: g.diasGozo, diasAbono: g.diasAbono, faltas: g.faltas, terco: 0, tercoAbono: 0 })),
            pessoa.dismissalDate,
            historico.get(id),
          ).filter((p) => p.situacao === "A_GOZAR" || p.situacao === "EM_DOBRO")
        : null;
      return { id, nome: pessoa?.name ?? "Fora desta empresa", s, periodos: dela, aGozar, pendente: (s ? !s.conferidoEm : false) || dela.some((p) => !p.conferidoEm) };
    })
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  const pendentes = linhas.filter((l) => l.pendente).length;
  const opcoes = pessoas.filter((p) => p.dp2Vinculo && !p.dismissalDate).map((p) => ({ value: p.id, label: p.name, descricao: p.admissionDate ? `admissão em ${br(iso(p.admissionDate))}` : "sem admissão" }));

  return (
    <Secao
      titulo="Férias, 13º e FGTS de antes do DP"
      contagem={linhas.length}
      apoio="O que cada colaborador já gozou e recebeu no sistema de antes. Sem isso, quem foi admitido há anos aparece com todas as férias vencidas, e a rescisão paga a mais. Só vale nos cálculos depois de conferido."
      detalhe={linhas.length === 0 ? undefined : pendentes > 0 ? `${pendentes} a conferir` : "Conferido"}
      acao={
        tela.podeAgir ? (
          <div className="flex flex-wrap items-center gap-2">
            {pendentes > 0 && (
              <FormularioDoDp2 acao={conferirHistoricoAnteriorAction} rotulo="Conferir todos" rotuloEnviando="Conferindo…" variante="ghost" tamanho="sm">
                <input type="hidden" name="companyId" value={tela.empresa.id} />
              </FormularioDoDp2>
            )}
            <JanelaDeAcaoDoDp2
              acao={importarHistoricoAnteriorAction}
              titulo="Colar férias, 13º e FGTS"
              rotulo="Importar"
              botao={{ rotulo: "Colar a lista…", variante: "secondary", tamanho: "sm" }}
              ocultos={{ companyId: tela.empresa.id }}
              maxWidth="max-w-2xl"
            >
              <CamposDaLista ano={ano} hoje={hoje} />
            </JanelaDeAcaoDoDp2>
            <JanelaDeAcaoDoDp2
              acao={informarHistoricoAnteriorAction}
              titulo="Informar um colaborador"
              apoio="Preencha só o que tiver. O que ficar em branco não muda."
              rotulo="Salvar"
              botao={{ rotulo: "Informar um colaborador…", variante: "secondary", tamanho: "sm" }}
              ocultos={{ companyId: tela.empresa.id }}
              maxWidth="max-w-2xl"
            >
              <div className="flex flex-col gap-4">
                <CampoForm label="Colaborador" htmlFor="hist-pessoa" required>
                  <EscolhaComBusca id="hist-pessoa" name="personId" required placeholder="Digite o nome…" opcoes={opcoes} />
                </CampoForm>
                <CampoForm label="Férias quitadas até" htmlFor="hist-quitadas" dica="O fim do último período aquisitivo já gozado por inteiro. Ex.: admitido em 10/03 e com tudo gozado até o ano passado, 09/03 deste ano.">
                  <CampoData id="hist-quitadas" name="quitadasAte" />
                </CampoForm>
                <SubtituloComDica titulo="Período gozado em parte" dica="O período aquisitivo que ainda tem saldo, com o que já foi gozado dele. Com mais de um, salve e informe o próximo." />
                <div className="grid items-start gap-4 sm:grid-cols-2">
                  <CampoForm label="Início do período" htmlFor="hist-inicio">
                    <CampoData id="hist-inicio" name="inicio" />
                  </CampoForm>
                  <CampoForm label="Fim do período" htmlFor="hist-fim">
                    <CampoData id="hist-fim" name="fim" />
                  </CampoForm>
                </div>
                <div className="grid items-start gap-4 sm:grid-cols-3">
                  <CampoForm label="Dias gozados" htmlFor="hist-gozados">
                    <CampoNumero id="hist-gozados" name="gozados" min={0} max={30} />
                  </CampoForm>
                  <CampoForm label="Dias vendidos" htmlFor="hist-abonados" dica="O abono pecuniário, de até 10 dias.">
                    <CampoNumero id="hist-abonados" name="abonados" min={0} max={10} />
                  </CampoForm>
                  <CampoForm label="Faltas" htmlFor="hist-faltas" dica="As injustificadas do período, lançadas no sistema de antes. As de Atestados e faltas do Connect são somadas.">
                    <CampoNumero id="hist-faltas" name="faltas" min={0} />
                  </CampoForm>
                </div>
                <SubtituloComDica titulo="13º e FGTS" dica="O 13º adiantado abate a 2ª parcela e a rescisão do ano. O saldo do FGTS serve para a multa da rescisão." />
                <div className="grid items-start gap-4 sm:grid-cols-2">
                  <CampoForm label="13º já adiantado" htmlFor="hist-decimo">
                    <CampoComMascara id="hist-decimo" name="decimo" mascara="dinheiro" />
                  </CampoForm>
                  <CampoForm label="Ano do 13º" htmlFor="hist-ano">
                    <CampoComMascara id="hist-ano" name="decimoAno" mascara="digitos" maxDigitos={4} defaultValue={String(ano)} />
                  </CampoForm>
                  <CampoForm label="Saldo do FGTS" htmlFor="hist-fgts" dica="Para fins rescisórios, do extrato da Caixa.">
                    <CampoComMascara id="hist-fgts" name="fgts" mascara="dinheiro" />
                  </CampoForm>
                  <CampoForm label="Dia do saldo" htmlFor="hist-fgts-em" dica="A data do extrato. O FGTS das folhas fechadas no DP depois dela é somado.">
                    <CampoData id="hist-fgts-em" name="fgtsEm" defaultValue={hoje} />
                  </CampoForm>
                </div>
              </div>
            </JanelaDeAcaoDoDp2>
          </div>
        ) : undefined
      }
    >
      {linhas.length === 0 ? (
        <VazioDeSecao>Nada informado: as férias são contadas desde a admissão, como se nada tivesse sido gozado antes do Connect.</VazioDeSecao>
      ) : (
        <TabelaPadrao>
          <table className="w-full min-w-3xl">
            <thead>
              <tr>
                <th>Colaborador</th>
                <th>Férias informadas</th>
                <th>Ficam a gozar</th>
                <th className={COLUNA_PELO_CONTEUDO}>13º adiantado</th>
                <th className={COLUNA_PELO_CONTEUDO}>Saldo do FGTS</th>
                <th className={COLUNA_PELO_CONTEUDO}>Situação</th>
                <CabecalhoDeAcoes />
              </tr>
            </thead>
            <tbody>
              {linhas.map((l) => {
                const campos = { companyId: tela.empresa.id, personId: l.id };
                const itens: ItemDaLinha[] = !tela.podeAgir
                  ? []
                  : [
                      ...(l.pendente ? [{ tipo: "acao" as const, rotulo: "Conferir", acao: conferirHistoricoAnteriorAction, campos }] : []),
                      {
                        tipo: "acao" as const,
                        rotulo: "Apagar",
                        perigo: true,
                        acao: apagarHistoricoAnteriorAction,
                        campos,
                        confirmar: { titulo: "Apagar o histórico?", texto: `As férias, o 13º e o FGTS de antes do DP de ${l.nome} saem dos cálculos. As férias voltam a ser contadas desde a admissão.`, rotulo: "Apagar" },
                      },
                    ];
                return (
                  <tr key={l.id}>
                    <td>{l.nome}</td>
                    <td className="tabular-nums">
                      {l.s?.feriasQuitadasAte && <div>Quitadas até {br(iso(l.s.feriasQuitadasAte))}</div>}
                      {l.periodos.map((p) => (
                        <div key={p.id}>
                          {br(iso(p.aquisitivoInicio))} a {br(iso(p.aquisitivoFim))}: {p.diasGozados + p.diasAbonados} dia(s){p.faltas > 0 ? `, ${p.faltas} falta(s)` : ""}
                        </div>
                      ))}
                      {!l.s?.feriasQuitadasAte && l.periodos.length === 0 && <span className="text-fg-muted">—</span>}
                    </td>
                    <td className="tabular-nums">
                      {l.aGozar === null ? (
                        <span className="text-fg-muted">Sem admissão na ficha</span>
                      ) : l.aGozar.length === 0 ? (
                        <span className="text-fg-muted">Nada vencido</span>
                      ) : (
                        l.aGozar.map((p) => (
                          <div key={p.inicio}>
                            {p.saldo} dia(s) de {br(p.inicio)} a {br(p.fim)}
                          </div>
                        ))
                      )}
                    </td>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{l.s?.decimoAdiantado != null ? `${brl(Number(l.s.decimoAdiantado))} em ${l.s.decimoAno}` : "—"}</td>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{l.s?.saldoFgts != null ? `${brl(Number(l.s.saldoFgts))} em ${br(iso(l.s.saldoFgtsEm!))}` : "—"}</td>
                    <td className={COLUNA_PELO_CONTEUDO}>{l.pendente ? <Selo tom="atencao">A conferir</Selo> : <span className="text-fg-secondary">Conferido</span>}</td>
                    <td className={`${COLUNA_PELO_CONTEUDO} text-right`}>
                      <MenuDeAcoesDaLinha itens={itens} rotulo={`Mais ações do histórico de ${l.nome}`} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TabelaPadrao>
      )}
    </Secao>
  );
}
