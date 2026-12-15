// A aba "Documentos e relatórios" de DP › Colaboradores (09/12/2026, MEL-1280,
// escolhas R1, R2 e X17 da página de opções do DP): um formulário de download
// do colaborador (Colaborador · Documento · Ano quando pede · PDF ou Excel) e
// os relatórios da empresa em cartões. Eram cinco seções com formulário próprio.
// A Transparência salarial foi para DP › Indicadores e relatórios
// (`components/dp2/TransparenciaSalarial.tsx`).

import { Secao } from "@/components/dp2/Secao";
import { ListaComTitulo } from "@/components/shared/ListaComTitulo";
import { TabelaPadrao, COLUNA_PELO_CONTEUDO } from "@/components/shared/ListaResponsiva";
import { DownloadDeDocumentos } from "@/components/dp2/DownloadDeDocumentos";
import { FormularioDeDownload } from "@/components/dp2/FormularioDeDownload";
import { JanelaDeAcaoDoDp2 } from "@/components/dp2/JanelaDeAcaoDoDp2";
import { Button } from "@/components/ui/Button";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { CampoForm } from "@/components/ui/CampoForm";
import { CampoPeriodo } from "@/components/ui/CampoPeriodo";
import { Select } from "@/components/ui/Select";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";
import { EscolhaComBusca } from "@/components/shared/EscolhaComBusca";
import { getPrisma } from "@/lib/prisma";
import { formatCalendarDate } from "@/lib/format";
import { brl } from "@/lib/dp2/tela";
import { TEXTO_DO_SALARIO_RESTRITO, type MotivoDoSalarioRestrito } from "@/lib/dp2/salarioRestrito";
import { guardarDocumentoAction } from "@/app/(app)/dp/actions";
import { opcoesDeColaborador, type ParametrosDaTela, type PessoaDoDp, type TelaDaEmpresa } from "./comum";

export async function AbaDocumentos({ tela, pessoas, params, restrito }: { tela: TelaDaEmpresa; pessoas: PessoaDoDp[]; params: ParametrosDaTela; restrito: MotivoDoSalarioRestrito }) {
  const escondeSalario = restrito !== null;
  const empresaId = tela.empresa.id;
  const comContrato = opcoesDeColaborador(pessoas, (p) => !!p.dp2Vinculo);
  // Histórico salarial da empresa (funcionalidade-760): as últimas mudanças (I2: vai para os relatórios).
  const historico = escondeSalario
    ? []
    : await getPrisma().dp2HistoricoSalarial.findMany({ where: { tenantId: tela.tenantId, companyId: empresaId }, orderBy: [{ data: "desc" }, { createdAt: "desc" }], take: 30 });
  const nomeDe = new Map(pessoas.map((p) => [p.id, p.name]));
  const empresa = encodeURIComponent(empresaId);

  return (
    <div className="flex flex-col gap-6">
      <Secao
        titulo="Documentos do colaborador"
        apoio="A ficha de registro, o contrato de experiência (do contrato por prazo determinado, com o termo de prorrogação), a ficha de atualização da CTPS, o histórico PPP (S-2240 e ASO), a ficha cadastral, o termo de quitação anual (art. 507-B da CLT), a ficha financeira e o informe de rendimentos do ano. O que faltar no cadastro sai com um traço."
      >
        {escondeSalario ? (
          <VazioDeSecao>{TEXTO_DO_SALARIO_RESTRITO[restrito!]}</VazioDeSecao>
        ) : comContrato.length === 0 ? (
          <VazioDeSecao>Ninguém com contrato nesta empresa ainda.</VazioDeSecao>
        ) : (
          <DownloadDeDocumentos pessoas={comContrato} empresaId={empresaId} anoAtual={new Date().getFullYear()} personIdInicial={params.colaborador} />
        )}
      </Secao>

      {!escondeSalario && comContrato.length > 0 && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Secao titulo="Relação de empregados" apoio="A relação de empregados da empresa, com documentos, contrato e dependentes.">
            <div className="flex flex-wrap gap-2">
              <Button href={`/api/dp2/cadastrais?empresa=${empresa}&relatorio=empregados&formato=pdf`} variant="secondary" size="sm" download>
                PDF
              </Button>
              <Button href={`/api/dp2/cadastrais?empresa=${empresa}&relatorio=empregados&formato=xlsx`} variant="ghost" size="sm" download>
                Excel
              </Button>
              <Button href={`/api/dp2/cadastrais?empresa=${empresa}&relatorio=empregados&formato=xlsx&todos=1`} variant="ghost" size="sm" download>
                Com os desligados (Excel)
              </Button>
            </div>
          </Secao>
          <Secao titulo="Quadro de horário" apoio="O quadro de horário de trabalho da empresa, para afixar.">
            <Button href={`/api/dp2/quadro-de-horario?empresa=${empresa}`} variant="secondary" size="sm" download>
              Baixar (PDF)
            </Button>
          </Secao>
          <Secao titulo="Movimentação de empregados" apoio="Admissões, desligamentos e transferências do período.">
            <FormularioDeDownload action="/api/dp2/movimentacao" className="flex flex-wrap items-end gap-3">
              <input type="hidden" name="empresa" value={empresaId} />
              <CampoForm label="Período" htmlFor="mov-periodo" required>
                <CampoPeriodo id="mov-periodo" nomeDe="de" nomeAte="ate" />
              </CampoForm>
              <Button type="submit" variant="secondary" size="sm">
                Baixar (PDF)
              </Button>
            </FormularioDeDownload>
          </Secao>
          {/* MEL-1349 (15/12/2026): o cartão estica até a altura do vizinho
              (Movimentação, com o campo de período) e o botão fica no meio
              dele, na vertical. É a `ListaComTitulo` do `Secao`, direto, para o
              conteúdo poder ocupar a altura que sobra. */}
          <ListaComTitulo titulo="Guardar nos Arquivos" dica="Põe o documento na pasta Departamento Pessoal da empresa, nos Arquivos." className="flex flex-col">
            <div className="flex flex-1 items-center p-4">
              {tela.podeAgir ? (
                <JanelaDeAcaoDoDp2
                  acao={guardarDocumentoAction}
                  titulo="Guardar nos Arquivos"
                  rotulo="Guardar"
                  botao={{ rotulo: "Guardar um documento…", variante: "secondary", tamanho: "sm" }}
                  ocultos={{ companyId: empresaId }}
                >
                  <div className="flex flex-col gap-4">
                    <CampoForm label="Documento" htmlFor="gd-tipo">
                      <Select id="gd-tipo" name="tipo" defaultValue="FICHA">
                        <option value="FICHA">Ficha de registro de empregado</option>
                        <option value="EXPERIENCIA">Contrato de experiência</option>
                        <option value="CTPS">Ficha de atualização da CTPS</option>
                        <option value="PPP">Histórico PPP (S-2240 e ASO)</option>
                        <option value="QUADRO">Quadro de horário da empresa</option>
                        <option value="MOVIMENTACAO">Movimentação de empregados (período)</option>
                      </Select>
                    </CampoForm>
                    <CampoForm label="Colaborador" htmlFor="gd-pessoa" dica="Para os documentos do colaborador. O quadro de horário e a movimentação são da empresa.">
                      <EscolhaComBusca id="gd-pessoa" name="pessoa" defaultValue={params.colaborador ?? ""} vazioLabel="Nenhum (documento da empresa)" placeholder="Digite o nome…" opcoes={comContrato.map((p) => ({ value: p.id, label: p.nome }))} />
                    </CampoForm>
                    <CampoForm label="Período (na movimentação)" htmlFor="gd-periodo">
                      <CampoPeriodo id="gd-periodo" nomeDe="de" nomeAte="ate" />
                    </CampoForm>
                  </div>
                </JanelaDeAcaoDoDp2>
              ) : (
                <p className="text-helper text-fg-muted">Só quem age no DP guarda documentos nos Arquivos.</p>
              )}
            </div>
          </ListaComTitulo>
        </div>
      )}

      {!escondeSalario && historico.length > 0 && (
        <BlocoRecolhivel titulo="Histórico salarial" resumo={`As últimas ${historico.length} mudanças de salário da empresa`} className="bg-surface">
          <TabelaPadrao className="my-1">
            <table className="w-full min-w-3xl">
              <thead>
                <tr>
                  <th>Colaborador</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Desde</th>
                  <th className={COLUNA_PELO_CONTEUDO}>De</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Para</th>
                  <th>Motivo</th>
                </tr>
              </thead>
              <tbody>
                {historico.map((h) => (
                  <tr key={h.id}>
                    <td>{nomeDe.get(h.personId) ?? "Fora desta empresa"}</td>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{formatCalendarDate(h.data)}</td>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{h.salarioAnterior !== null ? brl(Number(h.salarioAnterior)) : "—"}</td>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{brl(Number(h.salario))}</td>
                    <td>{h.motivo}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TabelaPadrao>
        </BlocoRecolhivel>
      )}
    </div>
  );
}
