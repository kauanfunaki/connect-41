// A seção "Bases de cálculo" da tela de rubricas (01/12/2026,
// funcionalidade-862). Componente do servidor num arquivo próprio: a tela só o
// põe no lugar.

import { Secao, TD, TH, TR } from "@/components/dp2/Secao";
import { TabelaPadrao } from "@/components/shared/ListaResponsiva";
import { FormularioDoDp2 } from "@/components/dp2/Formulario";
import { CampoForm } from "@/components/ui/CampoForm";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import { getPrisma } from "@/lib/prisma";
import { formulaDaBase, termosGravados, TOTAIS } from "@/lib/dp2/basesDeCalculo";
import { excluirBaseDeCalculoAction, ligarRubricaABaseAction, salvarBaseDeCalculoAction } from "@/app/(app)/dp2/acoes/basesDeCalculo";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";

const textoDosTermos = (termos: { codigo: string; sinal: number }[]) => termos.map((t) => `${t.sinal < 0 ? "-" : "+"}${t.codigo}`).join(", ");

export async function BasesDeCalculo({ tenantId, podeGerir }: { tenantId: string; podeGerir: boolean }) {
  const prisma = getPrisma();
  const [bases, rubricas] = await Promise.all([
    prisma.dp2BaseDeCalculo.findMany({ where: { tenantId }, orderBy: { codigo: "asc" } }),
    prisma.dp2Rubrica.findMany({ where: { tenantId }, orderBy: { codigo: "asc" }, select: { id: true, codigo: true, nome: true, papel: true, tipo: true, ativa: true, baseDeCalculoId: true } }),
  ]);
  const nomes = new Map(rubricas.map((r) => [r.codigo, r.nome]));
  const ligaveis = rubricas.filter((r) => r.ativa && r.tipo !== "INFORMATIVA" && (r.papel === null || r.papel === "PENSAO"));

  return (
    <Secao
      className="mt-5"
      titulo="Bases de cálculo"
      apoio={`A soma de rubricas do holerite (com + ou −; ${Object.entries(TOTAIS)
        .map(([k, v]) => `${k} = ${v.toLowerCase()}`)
        .join(", ")}). Ligue a ela uma rubrica livre ou a pensão: o lançamento passa a ser o percentual, e o motor calcula base × %. Ex.: pensão sobre o líquido = +PROVENTOS, -DESCONTOS.`}
    >
      {bases.length === 0 ? (
        <VazioDeSecao>Nenhuma base cadastrada.</VazioDeSecao>
      ) : (
        <TabelaPadrao>
          <table className="w-full min-w-[720px]">
            <thead>
              <tr>
                <th className={TH}>Base</th>
                <th className={TH}>Fórmula</th>
                <th className={TH}>Rubricas em % sobre ela</th>
                <th className={TH} />
              </tr>
            </thead>
            <tbody>
              {bases.map((b) => {
                const termos = termosGravados(b.termos);
                const usam = rubricas.filter((r) => r.baseDeCalculoId === b.id);
                return (
                  <tr key={b.id} className={TR}>
                    <td className={TD}>
                      <span className="font-medium">{b.codigo}</span> · {b.nome}
                    </td>
                    <td className={TD}>{formulaDaBase({ codigo: b.codigo, nome: b.nome, termos }, nomes)}</td>
                    <td className={TD}>{usam.length ? usam.map((r) => `${r.codigo} ${r.nome}`).join(", ") : <span className="text-fg-muted">nenhuma</span>}</td>
                    <td className={TD}>
                      {podeGerir && usam.length === 0 && (
                        <FormularioDoDp2 acao={excluirBaseDeCalculoAction} rotulo="Excluir" rotuloEnviando="Excluindo…" variante="ghost" tamanho="xs">
                          <input type="hidden" name="baseId" value={b.id} />
                        </FormularioDoDp2>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TabelaPadrao>
      )}

      {podeGerir && (
        <div className="mt-5 grid gap-6 lg:grid-cols-2">
          <FormularioDoDp2 acao={salvarBaseDeCalculoAction} rotulo="Salvar base" rotuloEnviando="Salvando…" variante="secondary" tamanho="sm" className="flex flex-col gap-3">
            <h3 className="text-fs-3 font-semibold text-fg">Nova base (ou o mesmo código, para alterar)</h3>
            <div className="grid gap-3 sm:grid-cols-[110px_1fr]">
              <CampoForm label="Código" htmlFor="base-codigo">
                <Input id="base-codigo" name="codigo" maxLength={10} placeholder="B01" required />
              </CampoForm>
              <CampoForm label="Nome" htmlFor="base-nome">
                <Input id="base-nome" name="nome" maxLength={120} placeholder="Base da pensão: líquido" required />
              </CampoForm>
            </div>
            <CampoForm label="Rubricas que somam (+) e subtraem (−)" htmlFor="base-termos" dica="O código de cada rubrica, separado por vírgula: +001, +010, -053, -054. PROVENTOS e DESCONTOS são os totais do holerite.">
              <Textarea id="base-termos" name="termos" rows={2} placeholder="+PROVENTOS, -DESCONTOS" required />
            </CampoForm>
            {bases.length > 0 && (
              <p className="text-fs-2 text-fg-muted">
                Para alterar, use o código da base: {bases.map((b) => `${b.codigo} (${textoDosTermos(termosGravados(b.termos))})`).join("; ")}.
              </p>
            )}
          </FormularioDoDp2>

          {bases.length > 0 && (
            <FormularioDoDp2 acao={ligarRubricaABaseAction} rotulo="Ligar" rotuloEnviando="Ligando…" variante="secondary" tamanho="sm" className="flex flex-col gap-3">
              <h3 className="text-fs-3 font-semibold text-fg">Rubrica em % sobre uma base</h3>
              <CampoForm label="Rubrica" htmlFor="base-rubrica">
                <Select id="base-rubrica" name="rubricaId" defaultValue="" required>
                  <option value="" disabled>
                    Escolha…
                  </option>
                  {ligaveis.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.codigo} · {r.nome}
                    </option>
                  ))}
                </Select>
              </CampoForm>
              <CampoForm label="Base" htmlFor="base-da-rubrica" dica="“Nenhuma”: a rubrica volta a ser lançada por valor.">
                <Select id="base-da-rubrica" name="baseId" defaultValue="">
                  <option value="">Nenhuma (por valor)</option>
                  {bases.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.codigo} · {b.nome}
                    </option>
                  ))}
                </Select>
              </CampoForm>
            </FormularioDoDp2>
          )}
        </div>
      )}
    </Secao>
  );
}
