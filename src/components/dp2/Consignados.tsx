// O bloco "Empréstimo consignado" da aba Dependentes e benefícios (01/12/2026,
// funcionalidade-750; desde 09/12/2026, MEL-1280, escolhas D2, X10 e X12 da
// página de opções do DP): os contratos do Crédito do Trabalhador, o "+
// Cadastrar contrato" numa janela, o Encerrar e o Excluir no "⋯" da linha, o
// relatório do mês por instituição e a importação num recolhível fechado.
// Componente do servidor num arquivo próprio.

import { Plus } from "lucide-react";
import { Secao } from "@/components/dp2/Secao";
import { TabelaPadrao, CabecalhoDeAcoes, COLUNA_PELO_CONTEUDO } from "@/components/shared/ListaResponsiva";
import { EscolhaComBusca } from "@/components/shared/EscolhaComBusca";
import { FormularioDeDownload } from "@/components/dp2/FormularioDeDownload";
import { JanelaDeAcaoDoDp2 } from "@/components/dp2/JanelaDeAcaoDoDp2";
import { MenuDeAcoesDaLinha, type ItemDaLinha } from "@/components/dp2/MenuDeAcoesDaLinha";
import { Button } from "@/components/ui/Button";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { CampoForm } from "@/components/ui/CampoForm";
import { CampoMes } from "@/components/ui/CampoMes";
import { Input } from "@/components/ui/Input";
import { Selo } from "@/components/ui/Selo";
import { getPrisma } from "@/lib/prisma";
import { brl } from "@/lib/dp2/tela";
import { parcelaNoMes, saldoDevedor } from "@/lib/dp2/consignado";
import { cadastrarConsignadoAction, encerrarConsignadoAction } from "@/app/(app)/dp/acoes/consignado";
import { ImportarConsignados } from "@/components/dp2/ImportarConsignados";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";
import { CampoComMascara } from "@/components/dp2/CampoComMascara";

const mesBr = (m: string) => m.split("-").reverse().join("/");

export async function Consignados({
  tenantId,
  companyId,
  podeAgir,
  pessoas,
  hoje,
  colaborador,
}: {
  tenantId: string;
  companyId: string;
  podeAgir: boolean;
  pessoas: { id: string; name: string }[];
  hoje: string;
  /** Quem já vem escolhido no cadastro, quando se chega pela linha (X14). */
  colaborador?: string;
}) {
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
      contagem={contratos.length}
      apoio="Os contratos do Crédito do Trabalhador (eConsignado), cadastrados à mão, importados do arquivo da competência no Emprega Brasil ou consultados na Dataprev. A parcela desconta sozinha na folha de cada mês, até 35% da remuneração disponível; vai no S-1200 com o banco e o contrato, e o valor entra na guia do FGTS Digital. Na rescisão, o saldo desconta até 35% do líquido das verbas."
      acao={
        podeAgir && pessoas.length > 0 ? (
          <JanelaDeAcaoDoDp2
            acao={cadastrarConsignadoAction}
            titulo="Cadastrar contrato de consignado"
            rotulo="Cadastrar o contrato"
            botao={{ rotulo: "Cadastrar contrato", variante: "secondary", tamanho: "sm", icone: <Plus size={14} aria-hidden="true" /> }}
            ocultos={{ companyId }}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <CampoForm label="Colaborador" htmlFor="cons-pessoa" required className="sm:col-span-2">
                <EscolhaComBusca
                  id="cons-pessoa"
                  name="personId"
                  required
                  defaultValue={colaborador && pessoas.some((p) => p.id === colaborador) ? colaborador : ""}
                  placeholder="Digite o nome…"
                  opcoes={pessoas.map((p) => ({ value: p.id, label: p.name }))}
                />
              </CampoForm>
              <CampoForm label="Banco (código)" htmlFor="cons-banco" required>
                <CampoComMascara id="cons-banco" name="instituicao" mascara="digitos" maxDigitos={3} placeholder="001" required />
              </CampoForm>
              <CampoForm label="Instituição" htmlFor="cons-nome" required>
                <Input id="cons-nome" name="nomeDaInstituicao" maxLength={80} placeholder="Banco do Brasil" required />
              </CampoForm>
              <CampoForm label="Contrato" htmlFor="cons-contrato" required>
                <Input id="cons-contrato" name="contrato" maxLength={40} required />
              </CampoForm>
              <CampoForm label="Parcela" htmlFor="cons-parcela" required>
                <CampoComMascara id="cons-parcela" name="valorParcela" mascara="dinheiro" placeholder="0,00" required />
              </CampoForm>
              <CampoForm label="Parcelas" htmlFor="cons-parcelas" required>
                <CampoComMascara id="cons-parcelas" name="parcelas" mascara="inteiro" maxDigitos={3} placeholder="24" required />
              </CampoForm>
              <CampoForm label="1ª parcela em" htmlFor="cons-primeira">
                <CampoMes id="cons-primeira" name="primeira" defaultValue={mesAtual} />
              </CampoForm>
            </div>
          </JanelaDeAcaoDoDp2>
        ) : undefined
      }
    >
      {contratos.length === 0 ? (
        <VazioDeSecao>Nenhum contrato cadastrado nesta empresa.</VazioDeSecao>
      ) : (
        <TabelaPadrao>
          <table className="w-full min-w-3xl">
            <thead>
              <tr>
                <th>Colaborador</th>
                <th>Instituição</th>
                <th className={COLUNA_PELO_CONTEUDO}>Contrato</th>
                <th className={COLUNA_PELO_CONTEUDO}>Parcela</th>
                <th className={COLUNA_PELO_CONTEUDO}>Neste mês</th>
                <th className={COLUNA_PELO_CONTEUDO}>Saldo</th>
                <CabecalhoDeAcoes />
              </tr>
            </thead>
            <tbody>
              {contratos.map((c) => {
                const contrato = { id: c.id, instituicao: c.instituicao, nomeDaInstituicao: c.nomeDaInstituicao, contrato: c.contrato, valorParcela: Number(c.valorParcela), parcelas: c.parcelas, primeira: c.primeira, encerrado: c.encerrado };
                const p = parcelaNoMes(contrato, ano, mes);
                const saldo = saldoDevedor(contrato, ano, mes);
                const itens: ItemDaLinha[] = !podeAgir
                  ? []
                  : [
                      ...(!c.encerrado
                        ? [
                            {
                              tipo: "acao" as const,
                              rotulo: "Encerrar",
                              acao: encerrarConsignadoAction,
                              campos: { consignadoId: c.id },
                              confirmar: { titulo: "Encerrar este contrato?", texto: "Quitado antes do prazo ou cancelado pela instituição: a parcela deixa de descontar nas próximas folhas.", rotulo: "Encerrar" },
                            },
                          ]
                        : []),
                      {
                        tipo: "acao" as const,
                        rotulo: "Excluir",
                        perigo: true,
                        acao: encerrarConsignadoAction,
                        campos: { consignadoId: c.id, como: "excluir" },
                        confirmar: { titulo: "Excluir este contrato?", texto: "Para o cadastrado por engano. As folhas já calculadas guardam o desconto feito.", rotulo: "Excluir" },
                      },
                    ];
                return (
                  <tr key={c.id}>
                    <td>{c.person.name}</td>
                    <td>
                      {c.instituicao} · {c.nomeDaInstituicao}
                    </td>
                    <td className={COLUNA_PELO_CONTEUDO}>{c.contrato}</td>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>
                      {brl(Number(c.valorParcela))} × {c.parcelas}
                    </td>
                    <td className={COLUNA_PELO_CONTEUDO}>
                      {c.encerrado ? (
                        <span className="text-fg-muted">Encerrado</span>
                      ) : p ? (
                        `parcela ${p.numero} de ${c.parcelas}`
                      ) : c.primeira > mesAtual ? (
                        `começa em ${mesBr(c.primeira)}`
                      ) : (
                        <Selo tom="sucesso">Quitado</Selo>
                      )}
                    </td>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{saldo.valor > 0 ? brl(saldo.valor) : "—"}</td>
                    <td className={`${COLUNA_PELO_CONTEUDO} text-right`}>
                      <MenuDeAcoesDaLinha itens={itens} rotulo={`Mais ações do contrato de ${c.person.name}`} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TabelaPadrao>
      )}

      <FormularioDeDownload action="/api/dp2/consignado" className="mt-4 flex flex-wrap items-end gap-3">
        <input type="hidden" name="empresa" value={companyId} />
        <CampoForm label="Relatório do mês por instituição" htmlFor="cons-relatorio" dica="O que a folha calculada descontou de cada contrato, para conferir com a guia do FGTS Digital.">
          <CampoMes id="cons-relatorio" name="mes" defaultValue={mesAtual} />
        </CampoForm>
        <Button type="submit" variant="secondary" size="sm">
          Baixar (Excel)
        </Button>
      </FormularioDeDownload>
      {podeAgir && (
        <BlocoRecolhivel titulo="Importar do Emprega Brasil ou consultar a Dataprev" className="mt-4">
          <ImportarConsignados companyId={companyId} cnpj={empresa?.cnpj ?? null} mesAtual={mesAtual} />
        </BlocoRecolhivel>
      )}
    </Secao>
  );
}
