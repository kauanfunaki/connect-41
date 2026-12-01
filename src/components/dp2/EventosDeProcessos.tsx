// A seção "Processos, registro preliminar e cessão" da tela do eSocial
// (01/12/2026, funcionalidade-756): S-1070, S-2190, S-2231, S-2500 e S-2501.
// Componente do servidor num arquivo próprio: a tela só o põe no lugar.

import { Secao } from "@/components/dp2/Secao";
import { FormularioDoDp2 } from "@/components/dp2/Formulario";
import { CampoForm } from "@/components/ui/CampoForm";
import { CampoData } from "@/components/ui/CampoData";
import { CampoMes } from "@/components/ui/CampoMes";
import { Checkbox } from "@/components/ui/Checkbox";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import { CR_DO_IRRF, ORIGENS_DO_PROCESSO, REPERCUSSOES, TIPOS_DE_PROCESSO, UFS } from "@/lib/dp2/esocial/processosECessao";
import {
  gerarCessaoAction,
  gerarProcessoS1070Action,
  gerarProcessoTrabalhistaAction,
  gerarRegistroPreliminarAction,
  gerarTributosDoProcessoAction,
} from "@/app/(app)/dp2/acoes/eventosDeProcessos";

const GRADE = "grid gap-3 sm:grid-cols-2 lg:grid-cols-4 items-end";
const TITULO = "text-fs-3 font-semibold text-fg sm:col-span-2 lg:col-span-4";

function Pessoas({ id, pessoas }: { id: string; pessoas: { id: string; name: string }[] }) {
  return (
    <CampoForm label="Colaborador" htmlFor={id}>
      <Select id={id} name="personId" defaultValue="" required>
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
  );
}

function Uf({ id }: { id: string }) {
  return (
    <CampoForm label="UF da vara" htmlFor={id}>
      <Select id={id} name="ufVara" defaultValue="">
        <option value="">—</option>
        {UFS.map((u) => (
          <option key={u} value={u}>
            {u}
          </option>
        ))}
      </Select>
    </CampoForm>
  );
}

export function EventosDeProcessos({ companyId, pessoas }: { companyId: string; pessoas: { id: string; name: string }[] }) {
  return (
    <Secao
      titulo="Processos, registro preliminar e cessão"
      apoio="Os eventos que saem de fatos fora da folha: o processo administrativo ou judicial da empresa (S-1070), o registro preliminar antes da admissão completa (S-2190), a cessão a outro órgão (S-2231) e o processo trabalhista com os tributos dele (S-2500 e S-2501). Cada um vai para a fila abaixo, com as pendências do leiaute."
      className="mb-5"
    >
      <div className="flex flex-col gap-8">
        {/* S-1070 */}
        <FormularioDoDp2 acao={gerarProcessoS1070Action} rotulo="Gerar S-1070" rotuloEnviando="Gerando…" variante="secondary" tamanho="sm" className={GRADE}>
          <h3 className={TITULO}>Processo administrativo ou judicial da empresa (S-1070)</h3>
          <input type="hidden" name="companyId" value={companyId} />
          <CampoForm label="Operação" htmlFor="p70-op">
            <Select id="p70-op" name="operacao" defaultValue="INCLUSAO">
              <option value="INCLUSAO">Inclusão</option>
              <option value="ALTERACAO">Alteração</option>
              <option value="EXCLUSAO">Exclusão</option>
            </Select>
          </CampoForm>
          <CampoForm label="Tipo" htmlFor="p70-tp">
            <Select id="p70-tp" name="tpProc" defaultValue="2">
              {TIPOS_DE_PROCESSO.map(([c, n]) => (
                <option key={c} value={c}>
                  {c} · {n}
                </option>
              ))}
            </Select>
          </CampoForm>
          <CampoForm label="Número do processo" htmlFor="p70-nr" dica="Judicial: 20 algarismos; administrativo: 17 ou 21; FAP: 16.">
            <Input id="p70-nr" name="nrProc" inputMode="numeric" required />
          </CampoForm>
          <CampoForm label="Matéria" htmlFor="p70-mat">
            <Select id="p70-mat" name="indMatProc" defaultValue="1">
              <option value="1">Tributária (ou tributária e FGTS)</option>
              <option value="7">Só FGTS e/ou contribuição rescisória</option>
            </Select>
          </CampoForm>
          <CampoForm label="Válido desde" htmlFor="p70-ini">
            <CampoMes id="p70-ini" name="iniValid" />
          </CampoForm>
          <CampoForm label="Válido até (opcional)" htmlFor="p70-fim">
            <CampoMes id="p70-fim" name="fimValid" />
          </CampoForm>
          <CampoForm label="Autoria (judicial)" htmlFor="p70-aut">
            <Select id="p70-aut" name="indAutoria" defaultValue="1">
              <option value="1">Próprio contribuinte</option>
              <option value="2">Outra entidade, empresa ou empregado</option>
            </Select>
          </CampoForm>
          <Uf id="p70-uf" />
          <CampoForm label="Município da vara (IBGE)" htmlFor="p70-mun">
            <Input id="p70-mun" name="codMunic" inputMode="numeric" maxLength={7} />
          </CampoForm>
          <CampoForm label="Código da vara" htmlFor="p70-vara">
            <Input id="p70-vara" name="idVara" inputMode="numeric" maxLength={4} />
          </CampoForm>
          <CampoForm label="Observação" htmlFor="p70-obs" className="sm:col-span-2">
            <Input id="p70-obs" name="observacao" maxLength={255} />
          </CampoForm>
          <CampoForm label="Suspensões (uma por linha)" htmlFor="p70-susp" className="sm:col-span-2 lg:col-span-4" dica="código; indicativo (01 a 92); data da decisão; depósito (S/N). Ex.: 1;01;10/03/2027;N">
            <Textarea id="p70-susp" name="suspensoes" rows={2} className="font-mono text-fs-2" placeholder="1;01;10/03/2027;N" />
          </CampoForm>
        </FormularioDoDp2>

        {/* S-2190 */}
        <FormularioDoDp2 acao={gerarRegistroPreliminarAction} rotulo="Gerar S-2190" rotuloEnviando="Gerando…" variante="secondary" tamanho="sm" className={GRADE}>
          <h3 className={TITULO}>Registro preliminar do trabalhador (S-2190)</h3>
          <p className="text-fs-2 text-fg-muted sm:col-span-2 lg:col-span-3">Para registrar a admissão no prazo quando o cadastro completo (S-2200) ainda não está pronto. Sai com CPF, nascimento, admissão, matrícula, categoria e, para empregado, o CBO, o salário e o tipo de contrato.</p>
          <Pessoas id="p90-pessoa" pessoas={pessoas} />
        </FormularioDoDp2>

        {/* S-2231 */}
        <FormularioDoDp2 acao={gerarCessaoAction} rotulo="Gerar S-2231" rotuloEnviando="Gerando…" variante="secondary" tamanho="sm" className={GRADE}>
          <h3 className={TITULO}>Cessão ou exercício em outro órgão (S-2231)</h3>
          <Pessoas id="p31-pessoa" pessoas={pessoas} />
          <CampoForm label="Momento" htmlFor="p31-mom">
            <Select id="p31-mom" name="momento" defaultValue="INICIO">
              <option value="INICIO">Início da cessão</option>
              <option value="FIM">Fim da cessão</option>
            </Select>
          </CampoForm>
          <CampoForm label="Data" htmlFor="p31-data">
            <CampoData id="p31-data" name="data" required />
          </CampoForm>
          <CampoForm label="CNPJ do cessionário (início)" htmlFor="p31-cnpj">
            <Input id="p31-cnpj" name="cnpjCess" inputMode="numeric" />
          </CampoForm>
          <Checkbox id="p31-resp" name="respRemun" label="A empresa continua informando a remuneração (S-1200)" />
        </FormularioDoDp2>

        {/* S-2500 */}
        <FormularioDoDp2 acao={gerarProcessoTrabalhistaAction} rotulo="Gerar S-2500" rotuloEnviando="Gerando…" variante="secondary" tamanho="sm" className={GRADE}>
          <h3 className={TITULO}>Processo trabalhista (S-2500)</h3>
          <p className="text-fs-2 text-fg-muted sm:col-span-2 lg:col-span-4">Para o trabalhador com vínculo no eSocial, sem mudança na admissão nem no desligamento. Reconhecimento de vínculo, mudança de datas, categoria ou unicidade contratual ainda saem pelo eSocial Web.</p>
          <Pessoas id="p500-pessoa" pessoas={pessoas} />
          <CampoForm label="Origem" htmlFor="p500-orig">
            <Select id="p500-orig" name="origem" defaultValue="1">
              {ORIGENS_DO_PROCESSO.map(([c, n]) => (
                <option key={c} value={c}>
                  {n}
                </option>
              ))}
            </Select>
          </CampoForm>
          <CampoForm label="Número do processo ou da ata" htmlFor="p500-nr" dica="Judicial: 20 algarismos; CCP/NINTER: 15.">
            <Input id="p500-nr" name="nrProcTrab" inputMode="numeric" required />
          </CampoForm>
          <CampoForm label="Repercussão" htmlFor="p500-rep">
            <Select id="p500-rep" name="indReperc" defaultValue="1">
              {REPERCUSSOES.map(([c, n]) => (
                <option key={c} value={c}>
                  {n}
                </option>
              ))}
            </Select>
          </CampoForm>
          <CampoForm label="Data da sentença ou do acordo (judicial)" htmlFor="p500-sent">
            <CampoData id="p500-sent" name="dtSent" />
          </CampoForm>
          <Uf id="p500-uf" />
          <CampoForm label="Município da vara (IBGE)" htmlFor="p500-mun">
            <Input id="p500-mun" name="codMunic" inputMode="numeric" maxLength={7} />
          </CampoForm>
          <CampoForm label="Código da vara" htmlFor="p500-vara">
            <Input id="p500-vara" name="idVara" inputMode="numeric" maxLength={4} />
          </CampoForm>
          <CampoForm label="Data do acordo (CCP/NINTER)" htmlFor="p500-ccp">
            <CampoData id="p500-ccp" name="dtCCP" />
          </CampoForm>
          <CampoForm label="Âmbito da CCP" htmlFor="p500-tpccp">
            <Select id="p500-tpccp" name="tpCCP" defaultValue="1">
              <option value="1">CCP da empresa</option>
              <option value="2">CCP do sindicato</option>
              <option value="3">NINTER</option>
            </Select>
          </CampoForm>
          <CampoForm label="CNPJ do sindicato (CCP/NINTER)" htmlFor="p500-cnpj">
            <Input id="p500-cnpj" name="cnpjCCP" inputMode="numeric" />
          </CampoForm>
          <CampoForm label="Competência inicial" htmlFor="p500-ini">
            <CampoMes id="p500-ini" name="compIni" />
          </CampoForm>
          <CampoForm label="Competência final" htmlFor="p500-fim">
            <CampoMes id="p500-fim" name="compFim" />
          </CampoForm>
          <Checkbox id="p500-reint" name="reintegracao" label="Houve reintegração (S-2298)" />
          <CampoForm label="Observação" htmlFor="p500-obs" className="sm:col-span-2 lg:col-span-4">
            <Input id="p500-obs" name="observacao" maxLength={999} />
          </CampoForm>
          <CampoForm label="Bases de cada mês (uma linha por mês)" htmlFor="p500-per" className="sm:col-span-2 lg:col-span-4" dica="AAAA-MM; base do INSS; base do INSS do 13º; base do FGTS ainda não declarada. Ex.: 2026-03;1500,00;0;1500,00">
            <Textarea id="p500-per" name="periodos" rows={3} className="font-mono text-fs-2" placeholder={"2026-03;1500,00;0;1500,00\n2026-04;1500,00;0;1500,00"} />
          </CampoForm>
        </FormularioDoDp2>

        {/* S-2501 */}
        <FormularioDoDp2 acao={gerarTributosDoProcessoAction} rotulo="Gerar S-2501" rotuloEnviando="Gerando…" variante="secondary" tamanho="sm" className={GRADE}>
          <h3 className={TITULO}>Tributos do processo trabalhista (S-2501)</h3>
          <p className="text-fs-2 text-fg-muted sm:col-span-2 lg:col-span-4">No mês do pagamento da parcela do acordo ou da sentença, depois do S-2500 do mesmo processo. Os valores vêm do cálculo do processo (Tabela 29 para as contribuições).</p>
          <Pessoas id="p501-pessoa" pessoas={pessoas} />
          <CampoForm label="Número do processo" htmlFor="p501-nr">
            <Input id="p501-nr" name="nrProcTrab" inputMode="numeric" required />
          </CampoForm>
          <CampoForm label="Mês do pagamento" htmlFor="p501-mes">
            <CampoMes id="p501-mes" name="perApurPgto" />
          </CampoForm>
          <CampoForm label="Observação" htmlFor="p501-obs">
            <Input id="p501-obs" name="observacao" maxLength={999} />
          </CampoForm>
          <CampoForm label="Contribuições por mês (uma linha por mês)" htmlFor="p501-calc" className="sm:col-span-2 lg:col-span-4" dica="AAAA-MM; base do INSS; base do INSS do 13º; CR=valor CR=valor (códigos de 6 dígitos da Tabela 29). Ex.: 2026-03;1500,00;0;113851=165,00 113858=300,00">
            <Textarea id="p501-calc" name="calculos" rows={3} className="font-mono text-fs-2" placeholder="2026-03;1500,00;0;113851=165,00 113858=300,00" />
          </CampoForm>
          <CampoForm label="IRRF: código" htmlFor="p501-cr">
            <Select id="p501-cr" name="irrfCR" defaultValue="">
              <option value="">Sem IRRF</option>
              {CR_DO_IRRF.map(([c, n]) => (
                <option key={c} value={c}>
                  {c} · {n}
                </option>
              ))}
            </Select>
          </CampoForm>
          <CampoForm label="IRRF mensal (R$)" htmlFor="p501-vr">
            <Input id="p501-vr" name="irrfValor" inputMode="decimal" placeholder="0,00" />
          </CampoForm>
          <CampoForm label="IRRF do 13º (R$)" htmlFor="p501-vr13">
            <Input id="p501-vr13" name="irrfValor13" inputMode="decimal" placeholder="0,00" />
          </CampoForm>
        </FormularioDoDp2>
      </div>
    </Secao>
  );
}
