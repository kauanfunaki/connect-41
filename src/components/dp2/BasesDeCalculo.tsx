// A aba "Bases de cálculo" da tela de rubricas (01/12/2026,
// funcionalidade-862). Componente do servidor num arquivo próprio: a tela só o
// põe no lugar.
//
// Desde 09/12/2026 (MEL-1280, escolhas RUB1, X10 e X12 da página de opções do
// DP) é uma aba própria (`?aba=bases`): a lista no bloco, "+ Nova base" e
// "Ligar uma rubrica" abrem a janela com o rodapé padrão (eram dois formulários
// sempre abertos embaixo da lista), a linha abre a base para alterar, o Excluir
// foi para o "⋯", e a fórmula se monta escolhendo as rubricas que somam e as
// que subtraem, no lugar do "+001, -053" digitado.

import Link from "next/link";
import { Link2, Plus } from "lucide-react";
import { Secao, TD, TH, TR } from "@/components/dp2/Secao";
import { CabecalhoDeAcoes, TabelaPadrao } from "@/components/shared/ListaResponsiva";
import { ModalDoDp2 } from "@/components/dp2/ModalDoDp2";
import { MaisAcoesDaLinha } from "@/components/dp2/MaisAcoesDaLinha";
import { Button } from "@/components/ui/Button";
import { CampoForm } from "@/components/ui/CampoForm";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { EscolhaComBusca } from "@/components/shared/EscolhaComBusca";
import { getPrisma } from "@/lib/prisma";
import { formulaDaBase, termosGravados, TOTAIS } from "@/lib/dp2/basesDeCalculo";
import { excluirBaseDeCalculoAction, ligarRubricaABaseAction, salvarBaseDeCalculoAction } from "@/app/(app)/dp2/acoes/basesDeCalculo";
import { FormulaDaBase } from "@/app/(app)/dp2/rubricas/FormulaDaBase";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";

const APOIO = `A soma de rubricas do holerite (com + ou −; ${Object.entries(TOTAIS)
  .map(([k, v]) => `${k} = ${v.toLowerCase()}`)
  .join(", ")}). Ligue a ela uma rubrica livre ou a pensão: o lançamento passa a ser o percentual, e o motor calcula base × %. Ex.: pensão sobre o líquido = +PROVENTOS, -DESCONTOS.`;

export async function BasesDeCalculo({
  tenantId,
  podeGerir,
  endereco,
  aberta,
  nova,
  ligar,
}: {
  tenantId: string;
  podeGerir: boolean;
  /** O endereço da aba (`/dp2/rubricas?aba=bases`): fechar a janela volta para ele. */
  endereco: string;
  /** O id da base aberta para alterar (`?base=`). */
  aberta?: string;
  nova: boolean;
  ligar: boolean;
}) {
  const prisma = getPrisma();
  const [bases, rubricas] = await Promise.all([
    prisma.dp2BaseDeCalculo.findMany({ where: { tenantId }, orderBy: { codigo: "asc" } }),
    prisma.dp2Rubrica.findMany({ where: { tenantId }, orderBy: { codigo: "asc" }, select: { id: true, codigo: true, nome: true, papel: true, tipo: true, ativa: true, baseDeCalculoId: true } }),
  ]);
  const nomes = new Map(rubricas.map((r) => [r.codigo, r.nome]));
  const ligaveis = rubricas.filter((r) => r.ativa && r.tipo !== "INFORMATIVA" && (r.papel === null || r.papel === "PENSAO"));
  const base = aberta ? bases.find((b) => b.id === aberta) : undefined;
  const opcoesDaFormula = [
    ...Object.entries(TOTAIS).map(([codigo, nome]) => ({ value: codigo, label: nome })),
    ...rubricas.filter((r) => r.ativa).map((r) => ({ value: r.codigo, label: `${r.codigo} · ${r.nome}` })),
  ];
  const termosDaBase = base ? termosGravados(base.termos) : [];

  return (
    <>
      <Secao
        titulo="Bases de cálculo"
        contagem={bases.length}
        apoio={APOIO}
        semRespiro={bases.length > 0}
        acao={
          podeGerir ? (
            <div className="flex flex-wrap items-center gap-2">
              {bases.length > 0 && (
                <Button href={`${endereco}&ligar=1`} scroll={false} variant="secondary" size="sm">
                  <Link2 size={14} aria-hidden="true" />
                  Ligar uma rubrica
                </Button>
              )}
              <Button href={`${endereco}&nova=1`} scroll={false} size="sm">
                <Plus size={14} aria-hidden="true" />
                Nova base
              </Button>
            </div>
          ) : undefined
        }
      >
        {bases.length === 0 ? (
          <VazioDeSecao>Nenhuma base cadastrada.</VazioDeSecao>
        ) : (
          <TabelaPadrao>
            <table className="w-full">
              <thead>
                <tr>
                  <th className={TH}>Base</th>
                  <th className={TH}>Fórmula</th>
                  <th className={TH}>Rubricas em % sobre ela</th>
                  {podeGerir && <CabecalhoDeAcoes />}
                </tr>
              </thead>
              <tbody>
                {bases.map((b) => {
                  const termos = termosGravados(b.termos);
                  const usam = rubricas.filter((r) => r.baseDeCalculoId === b.id);
                  return (
                    <tr key={b.id} className={`${TR} relative`}>
                      <td className={TD}>
                        {podeGerir ? (
                          <Link href={`${endereco}&base=${b.id}`} scroll={false} aria-label={`Abrir a base ${b.codigo}`} className="font-medium text-fg hover:underline after:absolute after:inset-0 after:content-['']">
                            {b.codigo}
                          </Link>
                        ) : (
                          <span className="font-medium">{b.codigo}</span>
                        )}{" "}
                        · {b.nome}
                      </td>
                      <td className={TD}>{formulaDaBase({ codigo: b.codigo, nome: b.nome, termos }, nomes)}</td>
                      <td className={TD}>{usam.length ? usam.map((r) => `${r.codigo} ${r.nome}`).join(", ") : <span className="text-fg-muted">nenhuma</span>}</td>
                      {podeGerir && (
                        <td className={TD}>
                          {usam.length === 0 && (
                            <MaisAcoesDaLinha
                              rotulo={`Mais ações da base ${b.codigo}`}
                              itens={[
                                {
                                  rotulo: "Excluir",
                                  acao: excluirBaseDeCalculoAction,
                                  campos: { baseId: b.id },
                                  icone: "excluir",
                                  perigo: true,
                                  confirmar: { titulo: `Excluir a base ${b.codigo}?`, texto: "Nenhuma rubrica se calcula sobre ela. A base sai da lista.", rotulo: "Excluir" },
                                },
                              ]}
                            />
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TabelaPadrao>
        )}
      </Secao>

      {podeGerir && (nova || base) && (
        <ModalDoDp2
          key={base?.id ?? "nova-base"}
          titulo={base ? `Base ${base.codigo}` : "Nova base de cálculo"}
          acao={salvarBaseDeCalculoAction}
          rotulo={base ? "Salvar base" : "Criar base"}
          fecharHref={endereco}
        >
          <div className="grid gap-4 sm:grid-cols-4">
            <CampoForm label="Código" htmlFor="base-codigo" required dica={base ? "O código identifica a base: para outra, crie uma nova." : "Até 10 letras ou números."}>
              <Input id="base-codigo" name="codigo" maxLength={10} placeholder="B01" defaultValue={base?.codigo ?? ""} readOnly={!!base} required />
            </CampoForm>
            <CampoForm label="Nome" htmlFor="base-nome" required className="sm:col-span-3">
              <Input id="base-nome" name="nome" maxLength={120} placeholder="Base da pensão: líquido" defaultValue={base?.nome ?? ""} required />
            </CampoForm>
          </div>
          <div className="mt-4">
            <FormulaDaBase opcoes={opcoesDaFormula} soma={termosDaBase.filter((t) => t.sinal > 0).map((t) => t.codigo)} subtrai={termosDaBase.filter((t) => t.sinal < 0).map((t) => t.codigo)} />
          </div>
        </ModalDoDp2>
      )}

      {podeGerir && ligar && bases.length > 0 && (
        <ModalDoDp2 titulo="Ligar uma rubrica a uma base" apoio="A rubrica passa a se lançar em % sobre a base. Só rubrica livre ou a pensão alimentícia." acao={ligarRubricaABaseAction} rotulo="Ligar" fecharHref={endereco}>
          <div className="grid gap-4 sm:grid-cols-2">
            <CampoForm label="Rubrica" htmlFor="base-rubrica" required>
              <EscolhaComBusca id="base-rubrica" name="rubricaId" opcoes={ligaveis.map((r) => ({ value: r.id, label: `${r.codigo} · ${r.nome}` }))} required placeholder="Digite o nome ou o código…" />
            </CampoForm>
            <CampoForm label="Base" htmlFor="base-da-rubrica" dica="“Nenhuma”: a rubrica volta a ser lançada por valor.">
              <Select id="base-da-rubrica" name="baseId" defaultValue={base?.id ?? ""}>
                <option value="">Nenhuma (por valor)</option>
                {bases.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.codigo} · {b.nome}
                  </option>
                ))}
              </Select>
            </CampoForm>
          </div>
        </ModalDoDp2>
      )}
    </>
  );
}
