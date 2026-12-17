// A aba Implantação de DP › Colaboradores (09/12/2026, MEL-1280, escolhas I1 e
// X8 da página de opções do DP): as ferramentas de trazer o quadro de um
// cliente novo, fora do dia a dia — importar por planilha, importar do eSocial,
// as férias, o 13º e o FGTS de antes do DP (FUN-1274), o saldo inicial das
// médias e unificar cadastros duplicados (só para quem
// gere). O "Simular custo" foi para o "Mais ações" do cabeçalho.

import { Secao } from "@/components/dp2/Secao";
import { TabelaPadrao, CabecalhoDeAcoes, COLUNA_PELO_CONTEUDO } from "@/components/shared/ListaResponsiva";
import { EscolhaComBusca } from "@/components/shared/EscolhaComBusca";
import { ImportarColaboradores } from "@/components/dp2/ImportarColaboradores";
import { ImportarDoEsocial } from "@/components/dp2/ImportarDoEsocial";
import { FormularioDoDp2 } from "@/components/dp2/Formulario";
import { JanelaDeAcaoDoDp2 } from "@/components/dp2/JanelaDeAcaoDoDp2";
import { MenuDeAcoesDaLinha, type ItemDaLinha } from "@/components/dp2/MenuDeAcoesDaLinha";
import { Aviso } from "@/components/ui/Aviso";
import { CampoForm } from "@/components/ui/CampoForm";
import { Selo } from "@/components/ui/Selo";
import { Textarea } from "@/components/ui/Textarea";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";
import { getPrisma } from "@/lib/prisma";
import { brl } from "@/lib/dp2/tela";
import { documentoDoEmpregador } from "@/lib/dp2/esocial/documentos";
import { resumirSaldoInicial } from "@/lib/dp2/saldoInicial";
import { apagarSaldoInicialAction, conferirSaldoInicialAction, importarSaldoInicialAction, unificarPessoasAction } from "@/app/(app)/dp/actions";
import { SecaoDoHistorico } from "./SecaoDoHistorico";
import type { PessoaDoDp, TelaDaEmpresa } from "./comum";

const chaveDeNome = (n: string) => n.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const mesDe = (c: string) => c.split("-").reverse().join("/");

export async function AbaImplantacao({ tela, pessoas, escondeSalario }: { tela: TelaDaEmpresa; pessoas: PessoaDoDp[]; escondeSalario: boolean }) {
  const prisma = getPrisma();
  const empresaId = tela.empresa.id;
  const [cadastroDaEmpresa, linhasDoSaldo] = await Promise.all([
    prisma.company.findFirst({ where: { id: empresaId, tenantId: tela.tenantId }, select: { cnpj: true, cpf: true, kind: true } }),
    escondeSalario
      ? Promise.resolve([])
      : prisma.dp2SaldoInicialMedia.findMany({ where: { tenantId: tela.tenantId, companyId: empresaId }, select: { personId: true, competencia: true, valor: true, conferidoEm: true } }),
  ]);
  // O CNPJ, ou o CPF do empregador pessoa física (doméstico), para o Assinador buscar no eSocial.
  const cnpj = cadastroDaEmpresa ? documentoDoEmpregador(cadastroDaEmpresa) : null;
  const saldo = resumirSaldoInicial(linhasDoSaldo.map((l) => ({ personId: l.personId, competencia: l.competencia, valor: Number(l.valor), conferido: l.conferidoEm !== null })));
  const pendentes = saldo.reduce((s, r) => s + r.pendentes, 0);
  const nomeDe = new Map(pessoas.map((p) => [p.id, p.name]));
  const duplicados: string[][] = [];
  for (let i = 0; i < pessoas.length; i++)
    for (let j = i + 1; j < pessoas.length; j++) {
      const a = pessoas[i];
      const b = pessoas[j];
      const cpfA = (a.cpf ?? "").replace(/\D/g, "");
      const cpfB = (b.cpf ?? "").replace(/\D/g, "");
      if ((cpfA && cpfA === cpfB) || chaveDeNome(a.name) === chaveDeNome(b.name)) duplicados.push([a.name, b.name]);
    }
  const opcoesDeCadastro = pessoas.map((p) => ({ value: p.id, label: p.name, descricao: [p.cpf ?? "sem CPF", p.dp2Vinculo ? "com contrato" : null].filter(Boolean).join(" · ") }));

  return (
    <div className="flex flex-col gap-6">
      {tela.podeAgir && <ImportarColaboradores companyId={empresaId} />}

      {tela.podeAgir && (
        <Secao
          titulo="Importar do eSocial"
          apoio="Buscar no eSocial por CPF e admissão, pelo Assinador do Connect (até 10 acessos por dia por empresa), ou enviar o .zip ou .xml baixado no portal. Nada é gravado antes de conferir a prévia."
          acao={<ImportarDoEsocial companyId={empresaId} cnpj={cnpj} empresa={tela.empresa.nome} />}
        >
          <p className="text-helper text-fg-muted">A pessoa e o contrato de cada trabalhador do eSocial, com a prévia antes de gravar.</p>
        </Secao>
      )}

      {!escondeSalario && <SecaoDoHistorico tela={tela} pessoas={pessoas} />}

      {!escondeSalario && (
        <Secao
          titulo="Saldo inicial das médias"
          contagem={saldo.length}
          apoio="O histórico de antes do DP, para a média de férias, 13º e rescisão: cole da Domínio (Utilitários › Lançamentos › Lançamento de Rubricas para Médias). As linhas só entram na média depois de conferidas, e valem nos meses sem competência fechada no DP."
          detalhe={saldo.length === 0 ? undefined : pendentes > 0 ? `${pendentes} linha(s) a conferir` : "Conferido"}
          acao={
            tela.podeAgir ? (
              <div className="flex flex-wrap items-center gap-2">
                {pendentes > 0 && (
                  <FormularioDoDp2 acao={conferirSaldoInicialAction} rotulo="Conferir todos" rotuloEnviando="Conferindo…" variante="ghost" tamanho="sm">
                    <input type="hidden" name="companyId" value={empresaId} />
                  </FormularioDoDp2>
                )}
                <JanelaDeAcaoDoDp2
                  acao={importarSaldoInicialAction}
                  titulo="Importar saldo inicial"
                  rotulo="Importar"
                  botao={{ rotulo: "Importar saldo inicial…", variante: "secondary", tamanho: "sm" }}
                  ocultos={{ companyId: empresaId }}
                  maxWidth="max-w-2xl"
                >
                  <CampoForm
                    label="Linhas da Domínio"
                    htmlFor="saldo-inicial"
                    required
                    dica="Uma linha por rubrica e mês: CPF; competência (MM/AAAA); código da rubrica no DP; valor. Vale ; ou tabulação (colado de planilha). Importar de novo troca o da mesma pessoa, mês e rubrica."
                  >
                    <Textarea id="saldo-inicial" name="texto" rows={8} required placeholder={"123.456.789-09;03/2026;150;412,30\n123.456.789-09;04/2026;150;380,00"} className="font-mono" />
                  </CampoForm>
                </JanelaDeAcaoDoDp2>
              </div>
            ) : undefined
          }
        >
          {saldo.length === 0 ? (
            <VazioDeSecao>Nenhum saldo inicial importado.</VazioDeSecao>
          ) : (
            <TabelaPadrao>
              <table className="w-full min-w-3xl">
                <thead>
                  <tr>
                    <th>Colaborador</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Meses</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Total das rubricas</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Situação</th>
                    <CabecalhoDeAcoes />
                  </tr>
                </thead>
                <tbody>
                  {saldo.map((r) => {
                    const nome = nomeDe.get(r.personId) ?? "Fora desta empresa";
                    const itens: ItemDaLinha[] = !tela.podeAgir
                      ? []
                      : [
                          ...(r.pendentes > 0 ? [{ tipo: "acao" as const, rotulo: "Conferir", acao: conferirSaldoInicialAction, campos: { companyId: empresaId, personId: r.personId } }] : []),
                          {
                            tipo: "acao" as const,
                            rotulo: "Apagar",
                            perigo: true,
                            acao: apagarSaldoInicialAction,
                            campos: { companyId: empresaId, personId: r.personId },
                            confirmar: { titulo: "Apagar o saldo inicial?", texto: `O saldo inicial de ${nome} sai, e a média volta a usar só as competências do DP.`, rotulo: "Apagar" },
                          },
                        ];
                    return (
                      <tr key={r.personId}>
                        <td>{nome}</td>
                        <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>
                          {r.meses} ({mesDe(r.de)} a {mesDe(r.ate)})
                        </td>
                        <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{brl(r.total)}</td>
                        <td className={COLUNA_PELO_CONTEUDO}>{r.pendentes > 0 ? <Selo tom="atencao">{r.pendentes} a conferir</Selo> : <span className="text-fg-secondary">Conferido</span>}</td>
                        <td className={`${COLUNA_PELO_CONTEUDO} text-right`}>
                          <MenuDeAcoesDaLinha itens={itens} rotulo={`Mais ações do saldo de ${nome}`} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </TabelaPadrao>
          )}
        </Secao>
      )}

      {tela.podeGerir && pessoas.length > 1 && (
        <Secao
          titulo="Unificar cadastros duplicados"
          apoio="Quando a mesma pessoa tem dois cadastros: tudo o que está ligado ao duplicado (contrato, cálculos, férias, documentos, dependentes…) passa para o que fica, e o duplicado sai. Os CPFs, se os dois tiverem, precisam ser iguais; os dois não podem ter contrato no DP."
          acao={
            <JanelaDeAcaoDoDp2
              acao={unificarPessoasAction}
              titulo="Unificar cadastros duplicados"
              rotulo="Unificar"
              botao={{ rotulo: "Unificar…", variante: "secondary", tamanho: "sm" }}
              ocultos={{ companyId: empresaId }}
              confirmar={{ titulo: "Unificar os cadastros?", texto: "O duplicado sai, e o que estava ligado a ele passa para o cadastro que fica. Não dá para desfazer.", rotulo: "Unificar" }}
            >
              <div className="flex flex-col gap-4">
                <CampoForm label="Fica" htmlFor="uni-fica" required>
                  <EscolhaComBusca id="uni-fica" name="ficaId" required placeholder="O cadastro que fica…" opcoes={opcoesDeCadastro} />
                </CampoForm>
                <CampoForm label="Sai (duplicado)" htmlFor="uni-sai" required>
                  <EscolhaComBusca id="uni-sai" name="saiId" required placeholder="O duplicado…" opcoes={opcoesDeCadastro} />
                </CampoForm>
              </div>
            </JanelaDeAcaoDoDp2>
          }
        >
          {duplicados.length > 0 ? (
            <Aviso tom="atencao">Possíveis duplicados: {duplicados.map((par) => par.join(" e ")).join("; ")}.</Aviso>
          ) : (
            <VazioDeSecao>Nenhum duplicado provável pelo nome ou pelo CPF.</VazioDeSecao>
          )}
        </Secao>
      )}
    </div>
  );
}
