// A seção "Empréstimo consignado" da tela de colaboradores (01/12/2026,
// funcionalidade-750): os contratos do Crédito do Trabalhador, o cadastro e o
// relatório do mês por instituição. Componente do servidor num arquivo próprio.

import { Secao, TD, TD_NUM, TH, TH_NUM, TR, SubtituloComDica } from "@/components/dp2/Secao";
import { TabelaPadrao } from "@/components/shared/ListaResponsiva";
import { FormularioDoDp2 } from "@/components/dp2/Formulario";
import { FormularioDeDownload } from "@/components/dp2/FormularioDeDownload";
import { Button } from "@/components/ui/Button";
import { CampoForm } from "@/components/ui/CampoForm";
import { CampoMes } from "@/components/ui/CampoMes";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Selo } from "@/components/ui/Selo";
import { getPrisma } from "@/lib/prisma";
import { brl } from "@/lib/dp2/tela";
import { parcelaNoMes, saldoDevedor } from "@/lib/dp2/consignado";
import { cadastrarConsignadoAction, encerrarConsignadoAction } from "@/app/(app)/dp2/acoes/consignado";
import { ImportarConsignados } from "@/components/dp2/ImportarConsignados";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";

const mesBr = (m: string) => m.split("-").reverse().join("/");

export async function Consignados({ tenantId, companyId, podeAgir, pessoas, hoje }: { tenantId: string; companyId: string; podeAgir: boolean; pessoas: { id: string; name: string }[]; hoje: string }) {
  const [contratos, empresa] = await Promise.all([
    getPrisma().dp2Consignado.findMany({
      where: { tenantId, companyId },
      include: { person: { select: { name: true } } },
      orderBy: [{ encerrado: "asc" }, { createdAt: "desc" }],
    }),
    getPrisma().company.findFirst({ where: { id: companyId, tenantId }, select: { cnpj: true } }),
  ]);
  const ano = Number(hoje.slice(0, 4));
  const mes = Number(hoje.slice(5, 7));
  const mesAtual = hoje.slice(0, 7);

  return (
    <Secao
      titulo="Empréstimo consignado"
      apoio="Os contratos do Crédito do Trabalhador (eConsignado), cadastrados à mão, importados do arquivo da competência no Emprega Brasil ou consultados na Dataprev. A parcela desconta sozinha na folha de cada mês, até 35% da remuneração disponível; vai no S-1200 com o banco e o contrato, e o valor entra na guia do FGTS Digital. Na rescisão, o saldo desconta até 35% do líquido das verbas."
    >
      {contratos.length === 0 ? (
        <VazioDeSecao>Nenhum contrato cadastrado nesta empresa.</VazioDeSecao>
      ) : (
        <TabelaPadrao>
          <table className="w-full min-w-[820px]">
            <thead>
              <tr>
                <th className={TH}>Colaborador</th>
                <th className={TH}>Instituição</th>
                <th className={TH}>Contrato</th>
                <th className={TH_NUM}>Parcela</th>
                <th className={TH}>Neste mês</th>
                <th className={TH_NUM}>Saldo</th>
                <th className={TH} />
              </tr>
            </thead>
            <tbody>
              {contratos.map((c) => {
                const contrato = { id: c.id, instituicao: c.instituicao, nomeDaInstituicao: c.nomeDaInstituicao, contrato: c.contrato, valorParcela: Number(c.valorParcela), parcelas: c.parcelas, primeira: c.primeira, encerrado: c.encerrado };
                const p = parcelaNoMes(contrato, ano, mes);
                const saldo = saldoDevedor(contrato, ano, mes);
                return (
                  <tr key={c.id} className={TR}>
                    <td className={TD}>{c.person.name}</td>
                    <td className={TD}>
                      {c.instituicao} · {c.nomeDaInstituicao}
                    </td>
                    <td className={TD}>{c.contrato}</td>
                    <td className={TD_NUM}>
                      {brl(Number(c.valorParcela))} × {c.parcelas}
                    </td>
                    <td className={TD}>
                      {c.encerrado ? (
                        <Selo tom="neutro">encerrado</Selo>
                      ) : p ? (
                        `parcela ${p.numero} de ${c.parcelas}`
                      ) : c.primeira > mesAtual ? (
                        `começa em ${mesBr(c.primeira)}`
                      ) : (
                        <Selo tom="sucesso">quitado</Selo>
                      )}
                    </td>
                    <td className={TD_NUM}>{saldo.valor > 0 ? brl(saldo.valor) : "—"}</td>
                    <td className={TD}>
                      {podeAgir && (
                        <div className="flex justify-end gap-1">
                          {!c.encerrado && (
                            <FormularioDoDp2
                              acao={encerrarConsignadoAction}
                              rotulo="Encerrar"
                              rotuloEnviando="Encerrando…"
                              variante="ghost"
                              tamanho="xs"
                              confirmar={{ titulo: "Encerrar este contrato?", texto: "Quitado antes do prazo ou cancelado pela instituição: a parcela deixa de descontar nas próximas folhas.", rotulo: "Encerrar" }}
                            >
                              <input type="hidden" name="consignadoId" value={c.id} />
                            </FormularioDoDp2>
                          )}
                          <FormularioDoDp2
                            acao={encerrarConsignadoAction}
                            rotulo="Excluir"
                            rotuloEnviando="Excluindo…"
                            variante="ghost"
                            tamanho="xs"
                            confirmar={{ titulo: "Excluir este contrato?", texto: "Para o cadastrado por engano. As folhas já calculadas guardam o desconto feito.", rotulo: "Excluir" }}
                          >
                            <input type="hidden" name="consignadoId" value={c.id} />
                            <input type="hidden" name="como" value="excluir" />
                          </FormularioDoDp2>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TabelaPadrao>
      )}

      <div className="mt-5 grid gap-6 lg:grid-cols-[2fr_1fr]">
        {podeAgir && pessoas.length > 0 && (
          <FormularioDoDp2 acao={cadastrarConsignadoAction} rotulo="Cadastrar contrato" rotuloEnviando="Cadastrando…" variante="secondary" tamanho="sm" className="grid gap-3 sm:grid-cols-3 items-end">
            <input type="hidden" name="companyId" value={companyId} />
            <CampoForm label="Colaborador" htmlFor="cons-pessoa" className="sm:col-span-3">
              <Select id="cons-pessoa" name="personId" defaultValue="" required>
                <option value="" disabled>
                  Escolha…
                </option>
                {pessoas.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </CampoForm>
            <CampoForm label="Banco (código)" htmlFor="cons-banco">
              <Input id="cons-banco" name="instituicao" inputMode="numeric" maxLength={3} placeholder="001" required />
            </CampoForm>
            <CampoForm label="Instituição" htmlFor="cons-nome">
              <Input id="cons-nome" name="nomeDaInstituicao" maxLength={80} placeholder="Banco do Brasil" required />
            </CampoForm>
            <CampoForm label="Contrato" htmlFor="cons-contrato">
              <Input id="cons-contrato" name="contrato" maxLength={40} required />
            </CampoForm>
            <CampoForm label="Parcela (R$)" htmlFor="cons-parcela">
              <Input id="cons-parcela" name="valorParcela" inputMode="decimal" placeholder="0,00" required />
            </CampoForm>
            <CampoForm label="Parcelas" htmlFor="cons-parcelas">
              <Input id="cons-parcelas" name="parcelas" inputMode="numeric" placeholder="24" required />
            </CampoForm>
            <CampoForm label="1ª parcela em" htmlFor="cons-primeira">
              <CampoMes id="cons-primeira" name="primeira" defaultValue={mesAtual} />
            </CampoForm>
          </FormularioDoDp2>
        )}
        <FormularioDeDownload action="/api/dp2/consignado" className="flex flex-col gap-3">
          <SubtituloComDica titulo="Relatório do mês por instituição" dica="O que a folha calculada descontou de cada contrato, para conferir com a guia do FGTS Digital." />
          <input type="hidden" name="empresa" value={companyId} />
          <CampoForm label="Competência" htmlFor="cons-relatorio">
            <CampoMes id="cons-relatorio" name="mes" defaultValue={mesAtual} />
          </CampoForm>
          <Button type="submit" variant="secondary" size="sm">
            Baixar (Excel)
          </Button>
        </FormularioDeDownload>
      </div>
      {podeAgir && (
        <div className="mt-6 border-t border-border pt-5">
          <ImportarConsignados companyId={companyId} cnpj={empresa?.cnpj ?? null} mesAtual={mesAtual} />
        </div>
      )}
    </Secao>
  );
}
