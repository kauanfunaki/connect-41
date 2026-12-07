import Link from "next/link";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageContainer } from "@/components/shared/PageContainer";
import { Selo } from "@/components/ui/Selo";
import { Button } from "@/components/ui/Button";
import { CampoForm } from "@/components/ui/CampoForm";
import { Select } from "@/components/ui/Select";
import { Input } from "@/components/ui/Input";
import { Checkbox } from "@/components/ui/Checkbox";
import { Pencil, Plus } from "lucide-react";
import { FormularioDoDp2 } from "@/components/dp2/Formulario";
import { ModalDoDp2 } from "@/components/dp2/ModalDoDp2";
import { Secao, TD, TH, TR } from "@/components/dp2/Secao";
import { TabelaPadrao } from "@/components/shared/ListaResponsiva";
import { abrirTelaDoModulo } from "@/lib/auth/modulo";
import { canManageSector } from "@/lib/auth/context";
import { listarRubricas } from "@/lib/dp2/servidor";
import { NOME_DO_LANCAMENTO, NOME_DO_TIPO, type LancamentoDaRubrica, type TipoDaRubrica } from "@/lib/dp2/rubricas";
import { contasDaFolha } from "@/lib/dp2/saidas";
import { CAMPOS_DAS_CONTAS } from "@/lib/dp2/contabilizacao";
import { BasesDeCalculo } from "@/components/dp2/BasesDeCalculo";
import { NaturezasDasRubricas } from "@/components/dp2/NaturezasDasRubricas";
import { LeitorDeRubricas } from "@/components/dp2/LeitorDeRubricas";
import { rubricaEsocial } from "@/lib/dp2/esocial/servidor";
import { salvarContasDaFolhaAction, salvarRubricaAction, unificarRubricasAction } from "../actions";

const sim = (v: boolean) => (v ? "sim" : "—");

/** Em quais médias a rubrica entra (17/11/2026, melhoria-742): "Férias, 13º" ou "—". */
const mediasDaRubrica = (r: { mediaFerias: boolean; mediaDecimo: boolean; mediaRescisao: boolean }) =>
  [r.mediaFerias && "Férias", r.mediaDecimo && "13º", r.mediaRescisao && "Rescisão"].filter(Boolean).join(", ") || "—";

/**
 * As rubricas do DP 2 (11/11/2026). As do motor nascem da lista padrão e só
 * mudam no nome, na natureza do eSocial e nas contas contábeis — tipo e
 * incidências são da lei. As livres o escritório cria à vontade.
 */
export default async function RubricasDoDp2({ searchParams }: { searchParams: Promise<{ rubrica?: string; nova?: string }> }) {
  const params = await searchParams;
  const { ctx, setor } = await abrirTelaDoModulo("dp2_rubricas");
  const [rubricas, contas] = await Promise.all([listarRubricas(ctx.tenantId), contasDaFolha(ctx.tenantId)]);
  const podeGerir = canManageSector(ctx, setor);
  const aberta = params.rubrica ? rubricas.find((r) => r.id === params.rubrica) : undefined;
  const nova = params.nova === "1" && !aberta;
  const livre = nova || aberta?.papel === null;

  return (
    <PageContainer>
      <PageHeader
        title="Rubricas"
        action={
          podeGerir ? (
            <Button href="/dp2/rubricas?nova=1" scroll={false}>
              <Plus size={14} aria-hidden="true" />
              Nova rubrica
            </Button>
          ) : undefined
        }
      />
        {/* O que é "do motor" e o que é livre foi para o artigo do DP 2 (17/11/2026, melhoria-707). */}
        <Secao titulo="Rubricas" contagem={rubricas.length}>
          <NaturezasDasRubricas rubricas={rubricas} podeGerir={podeGerir} />
          <TabelaPadrao>
            <table className="w-full min-w-[720px]">
              <thead>
                <tr>
                  <th className={TH}>Cód.</th>
                  <th className={TH}>Nome</th>
                  <th className={TH}>Tipo</th>
                  <th className={TH}>Lança em</th>
                  <th className={TH}>INSS</th>
                  <th className={TH}>FGTS</th>
                  <th className={TH}>IRRF</th>
                  <th className={TH}>Média</th>
                  <th className={TH} />
                  {podeGerir && (
                    <th className={TH}>
                      <span className="sr-only">Ações</span>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {rubricas.map((r) => (
                  <tr key={r.id} className={`${TR} ${r.id === params.rubrica ? "bg-surface-hover" : ""} ${r.ativa ? "" : "opacity-60"}`}>
                    <td className={`${TD} tabular-nums text-fg-muted`}>{r.codigo}</td>
                    <td className={TD}>
                      {podeGerir ? (
                        <Link href={`/dp2/rubricas?rubrica=${r.id}`} scroll={false} className="text-brand hover:underline">
                          {r.nome}
                        </Link>
                      ) : (
                        r.nome
                      )}
                      {!r.ativa && <span className="text-fg-muted"> · inativa</span>}
                    </td>
                    <td className={TD}>{NOME_DO_TIPO[r.tipo as TipoDaRubrica] ?? r.tipo}</td>
                    <td className={TD}>{NOME_DO_LANCAMENTO[r.lancamento as LancamentoDaRubrica] ?? r.lancamento}</td>
                    <td className={TD}>{sim(r.incideInss)}</td>
                    <td className={TD}>{sim(r.incideFgts)}</td>
                    <td className={TD}>{sim(r.incideIrrf)}</td>
                    <td className={TD}>{mediasDaRubrica(r)}</td>
                    <td className={TD}>{r.papel ? <Selo tom="neutro">do motor</Selo> : <Selo tom="marca">livre</Selo>}</td>
                    {podeGerir && (
                      <td className={TD}>
                        <Button href={`/dp2/rubricas?rubrica=${r.id}`} scroll={false} variant="secondary" size="sm" aria-label={`Editar a rubrica ${r.nome}`}>
                          <Pencil size={14} aria-hidden="true" />
                          Editar
                        </Button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </TabelaPadrao>
        </Secao>

        {podeGerir && (aberta || nova) && (
          <ModalDoDp2
            key={aberta?.id ?? "nova"}
            titulo={nova ? "Nova rubrica" : `${aberta!.codigo} · ${aberta!.nome}`}
            apoio={livre ? "Rubrica livre: o DP informa o valor no mês." : "Do motor: tipo e incidências seguem a lei e não mudam aqui."}
            acao={salvarRubricaAction}
            rotulo={nova ? "Criar rubrica" : "Salvar rubrica"}
            fecharHref="/dp2/rubricas"
          >
            <>
              {aberta && <input type="hidden" name="id" value={aberta.id} />}
              <div className="grid gap-4 sm:grid-cols-[110px_1fr]">
                <CampoForm label="Código" htmlFor="codigo">
                  <Input id="codigo" name="codigo" maxLength={10} defaultValue={aberta?.codigo ?? ""} disabled={!nova} required={nova} />
                </CampoForm>
                <CampoForm label="Nome" htmlFor="nome" required>
                  <Input id="nome" name="nome" maxLength={120} defaultValue={aberta?.nome ?? ""} required />
                </CampoForm>
              </div>
              {livre && (
                <>
                  <CampoForm label="Tipo" htmlFor="tipo" className="mt-4">
                    <Select id="tipo" name="tipo" defaultValue={aberta?.tipo ?? "PROVENTO"}>
                      <option value="PROVENTO">Provento</option>
                      <option value="DESCONTO">Desconto</option>
                    </Select>
                  </CampoForm>
                  <div className="flex flex-col gap-2 mt-4">
                    <Checkbox id="incideInss" name="incideInss" label="Incide INSS" defaultChecked={aberta?.incideInss ?? true} />
                    <Checkbox id="incideFgts" name="incideFgts" label="Incide FGTS" defaultChecked={aberta?.incideFgts ?? true} />
                    <Checkbox id="incideIrrf" name="incideIrrf" label="Incide IRRF" defaultChecked={aberta?.incideIrrf ?? true} />
                    <fieldset className="flex flex-col gap-2">
                      <legend className="mb-1 text-label font-medium text-fg">Entra na média de</legend>
                      <Checkbox id="mediaFerias" name="mediaFerias" label="Férias" defaultChecked={aberta?.mediaFerias ?? false} />
                      <Checkbox id="mediaDecimo" name="mediaDecimo" label="13º salário" defaultChecked={aberta?.mediaDecimo ?? false} />
                      <Checkbox id="mediaRescisao" name="mediaRescisao" label="Rescisão (aviso prévio e verbas)" defaultChecked={aberta?.mediaRescisao ?? false} />
                    </fieldset>
                    {aberta && <Checkbox id="ativa" name="ativa" label="Ativa (aparece para lançar)" defaultChecked={aberta.ativa} />}
                  </div>
                </>
              )}
              <div className="grid gap-4 sm:grid-cols-3 mt-4">
                <CampoForm label="Incidência INSS (eSocial)" htmlFor="codIncCP" dica="Tabela 21. Vazio: o Connect sugere.">
                  <Input id="codIncCP" name="codIncCP" inputMode="numeric" maxLength={2} defaultValue={aberta?.codIncCP ?? ""} />
                </CampoForm>
                <CampoForm label="Incidência IRRF (eSocial)" htmlFor="codIncIRRF" dica="Tabela 22. Vazio: o Connect sugere.">
                  <Input id="codIncIRRF" name="codIncIRRF" inputMode="numeric" maxLength={2} defaultValue={aberta?.codIncIRRF ?? ""} />
                </CampoForm>
                <CampoForm label="Incidência FGTS (eSocial)" htmlFor="codIncFGTS" dica="Tabela 23. Vazio: o Connect sugere.">
                  <Input id="codIncFGTS" name="codIncFGTS" inputMode="numeric" maxLength={2} defaultValue={aberta?.codIncFGTS ?? ""} />
                </CampoForm>
              </div>
              <div className="grid gap-4 sm:grid-cols-3 mt-4">
                <CampoForm label="Natureza eSocial" htmlFor="naturezaEsocial" dica="Tabela 3, 4 dígitos.">
                  <Input id="naturezaEsocial" name="naturezaEsocial" maxLength={4} defaultValue={aberta?.naturezaEsocial ?? ""} />
                </CampoForm>
                <CampoForm label="Conta débito" htmlFor="contaDebito">
                  <Input id="contaDebito" name="contaDebito" maxLength={40} defaultValue={aberta?.contaDebito ?? ""} />
                </CampoForm>
                <CampoForm label="Conta crédito" htmlFor="contaCredito">
                  <Input id="contaCredito" name="contaCredito" maxLength={40} defaultValue={aberta?.contaCredito ?? ""} />
                </CampoForm>
              </div>
            </>
          </ModalDoDp2>
        )}
      {podeGerir && rubricas.length > 1 && (
        <Secao
          className="mt-5"
          titulo="Unificar rubricas duplicadas"
          apoio="Os lançamentos do mês, as rubricas fixas dos contratos e o saldo inicial das médias da rubrica que sai passam para a que fica, e a que sai é apagada. As do motor (com papel no cálculo) só podem ficar. Os cálculos já gravados guardam o código antigo (funcionalidade-765)."
        >
          <FormularioDoDp2
            acao={unificarRubricasAction}
            rotulo="Unificar"
            rotuloEnviando="Unificando…"
            variante="secondary"
            confirmar={{ titulo: "Unificar as rubricas?", texto: "A rubrica que sai é apagada, e o que estava lançado nela passa para a que fica. Não dá para desfazer.", rotulo: "Unificar" }}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <CampoForm label="Fica" htmlFor="uni-rub-fica">
                <Select id="uni-rub-fica" name="ficaId" required defaultValue="">
                  <option value="" disabled>
                    Escolha a rubrica que fica
                  </option>
                  {rubricas.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.codigo} · {r.nome} ({NOME_DO_TIPO[r.tipo as TipoDaRubrica] ?? r.tipo})
                    </option>
                  ))}
                </Select>
              </CampoForm>
              <CampoForm label="Sai (duplicada)" htmlFor="uni-rub-sai">
                <Select id="uni-rub-sai" name="saiId" required defaultValue="">
                  <option value="" disabled>
                    Escolha a duplicada
                  </option>
                  {rubricas
                    .filter((r) => !r.papel)
                    .map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.codigo} · {r.nome} ({NOME_DO_TIPO[r.tipo as TipoDaRubrica] ?? r.tipo})
                      </option>
                    ))}
                </Select>
              </CampoForm>
            </div>
          </FormularioDoDp2>
        </Secao>
      )}
      <BasesDeCalculo tenantId={ctx.tenantId} podeGerir={podeGerir} />
      {podeGerir && (
        <Secao className="mt-5" titulo="Contas da folha">
          <FormularioDoDp2 acao={salvarContasDaFolhaAction} rotulo="Salvar contas">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {CAMPOS_DAS_CONTAS.map((c) => (
                <CampoForm key={c.chave} label={c.rotulo} htmlFor={c.chave} dica={c.ajuda}>
                  <Input id={c.chave} name={c.chave} maxLength={40} defaultValue={contas[c.chave]} />
                </CampoForm>
              ))}
            </div>
          </FormularioDoDp2>
        </Secao>
      )}
      <div className="mt-5">
        <LeitorDeRubricas rubricas={rubricas.filter((r) => r.ativa).map((r) => ({ id: r.id, ...rubricaEsocial(r) }))} />
      </div>
    </PageContainer>
  );
}
