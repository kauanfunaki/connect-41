// Os campos dos eventos de processos, registro preliminar e cessão do eSocial
// (01/12/2026, funcionalidade-756): S-1070, S-2190, S-2231, S-2500 e S-2501.
//
// Desde 09/12/2026 (MEL-1280, escolhas E2, X10 e X15) são os campos das
// janelas dos não periódicos da aba Gerar, e não mais cinco formulários seguidos na
// tela. As caixas "uma linha por …" com ponto e vírgula viraram a grade
// editável (`GradeEditavel`), que envia o mesmo texto que as ações já leem; o
// raro (vara, CCP, IRRF) fica num recolhível fechado com o resumo.

import { CampoForm } from "@/components/ui/CampoForm";
import { CampoData } from "@/components/ui/CampoData";
import { CampoMes } from "@/components/ui/CampoMes";
import { Checkbox } from "@/components/ui/Checkbox";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { GradeEditavel } from "@/components/ui/GradeEditavel";
import { CampoDoColaborador, type PessoaDoEvento } from "@/app/(app)/dp/esocial/CampoDoColaborador";
import { CR_DO_IRRF, ORIGENS_DO_PROCESSO, REPERCUSSOES, TIPOS_DE_PROCESSO, UFS } from "@/lib/dp2/esocial/processosECessao";
import { CampoComMascara } from "@/components/dp2/CampoComMascara";

const GRADE = "grid gap-4 sm:grid-cols-2";

function DaVara({ prefixo }: { prefixo: string }) {
  return (
    <>
      <CampoForm label="UF da vara" htmlFor={`${prefixo}-uf`}>
        <Select id={`${prefixo}-uf`} name="ufVara" defaultValue="">
          <option value="">—</option>
          {UFS.map((u) => (
            <option key={u} value={u}>
              {u}
            </option>
          ))}
        </Select>
      </CampoForm>
      <CampoForm label="Município da vara (IBGE)" htmlFor={`${prefixo}-mun`} dica="O código de 7 dígitos do IBGE.">
        <CampoComMascara id={`${prefixo}-mun`} name="codMunic" mascara="digitos" maxDigitos={7} />
      </CampoForm>
      <CampoForm label="Código da vara" htmlFor={`${prefixo}-vara`}>
        <CampoComMascara id={`${prefixo}-vara`} name="idVara" mascara="digitos" maxDigitos={4} />
      </CampoForm>
    </>
  );
}

/** Processo administrativo ou judicial da empresa (S-1070). */
export function CamposDoS1070({ companyId }: { companyId: string }) {
  return (
    <div className="flex flex-col gap-4">
      <input type="hidden" name="companyId" value={companyId} />
      <div className={GRADE}>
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
                {n}
              </option>
            ))}
          </Select>
        </CampoForm>
        <CampoForm label="Número do processo" htmlFor="p70-nr" required dica="Judicial: 20 algarismos; administrativo: 17 ou 21; FAP: 16.">
          <CampoComMascara id="p70-nr" name="nrProc" mascara="digitos" required />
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
        <CampoForm label="Observação" htmlFor="p70-obs" className="sm:col-span-2">
          <Input id="p70-obs" name="observacao" maxLength={255} />
        </CampoForm>
      </div>
      <div>
        <p className="c41-rotulo mb-2">Suspensões</p>
        <GradeEditavel
          name="suspensoes"
          rotulo="Suspensões do processo"
          rotuloDoMais="Suspensão"
          linhasDeInicio={1}
          colunas={[
            { rotulo: "Código", exemplo: "1" },
            { rotulo: "Indicativo (01 a 92)", exemplo: "01" },
            { rotulo: "Data da decisão", exemplo: "10/03/2027" },
            { rotulo: "Depósito (S/N)", exemplo: "N" },
          ]}
        />
      </div>
      <BlocoRecolhivel titulo="Processo judicial" resumo="Autoria e vara">
        <div className={GRADE}>
          <CampoForm label="Autoria" htmlFor="p70-aut">
            <Select id="p70-aut" name="indAutoria" defaultValue="1">
              <option value="1">Próprio contribuinte</option>
              <option value="2">Outra entidade, empresa ou empregado</option>
            </Select>
          </CampoForm>
          <DaVara prefixo="p70" />
        </div>
      </BlocoRecolhivel>
    </div>
  );
}

/** Registro preliminar do trabalhador (S-2190). */
export function CamposDoS2190({ pessoas, escolhida }: { pessoas: PessoaDoEvento[]; escolhida?: string | null }) {
  return (
    <div className={GRADE}>
      <CampoDoColaborador id="p90-pessoa" pessoas={pessoas} escolhida={escolhida} className="sm:col-span-2" />
    </div>
  );
}

/** Cessão ou exercício em outro órgão (S-2231). */
export function CamposDoS2231({ pessoas, escolhida }: { pessoas: PessoaDoEvento[]; escolhida?: string | null }) {
  return (
    <div className={GRADE}>
      <CampoDoColaborador id="p31-pessoa" pessoas={pessoas} escolhida={escolhida} className="sm:col-span-2" />
      <CampoForm label="Momento" htmlFor="p31-mom">
        <Select id="p31-mom" name="momento" defaultValue="INICIO">
          <option value="INICIO">Início da cessão</option>
          <option value="FIM">Fim da cessão</option>
        </Select>
      </CampoForm>
      <CampoForm label="Data" htmlFor="p31-data" required>
        <CampoData id="p31-data" name="data" required />
      </CampoForm>
      <CampoForm label="CNPJ do cessionário (início)" htmlFor="p31-cnpj">
        <CampoComMascara id="p31-cnpj" name="cnpjCess" mascara="cnpj" />
      </CampoForm>
      <div className="sm:col-span-2">
        <Checkbox id="p31-resp" name="respRemun" label="A empresa continua informando a remuneração (S-1200)" />
      </div>
    </div>
  );
}

/** Processo trabalhista (S-2500). */
export function CamposDoS2500({ pessoas, escolhida }: { pessoas: PessoaDoEvento[]; escolhida?: string | null }) {
  return (
    <div className="flex flex-col gap-4">
      <div className={GRADE}>
        <CampoDoColaborador id="p500-pessoa" pessoas={pessoas} escolhida={escolhida} className="sm:col-span-2" />
        <CampoForm label="Origem" htmlFor="p500-orig">
          <Select id="p500-orig" name="origem" defaultValue="1">
            {ORIGENS_DO_PROCESSO.map(([c, n]) => (
              <option key={c} value={c}>
                {n}
              </option>
            ))}
          </Select>
        </CampoForm>
        <CampoForm label="Número do processo ou da ata" htmlFor="p500-nr" required dica="Judicial: 20 algarismos; CCP/NINTER: 15.">
          <CampoComMascara id="p500-nr" name="nrProcTrab" mascara="digitos" required />
        </CampoForm>
        <CampoForm label="Repercussão" htmlFor="p500-rep" className="sm:col-span-2">
          <Select id="p500-rep" name="indReperc" defaultValue="1">
            {REPERCUSSOES.map(([c, n]) => (
              <option key={c} value={c}>
                {n}
              </option>
            ))}
          </Select>
        </CampoForm>
        <CampoForm label="Competência inicial" htmlFor="p500-ini">
          <CampoMes id="p500-ini" name="compIni" />
        </CampoForm>
        <CampoForm label="Competência final" htmlFor="p500-fim">
          <CampoMes id="p500-fim" name="compFim" />
        </CampoForm>
        <div className="sm:col-span-2">
          <Checkbox id="p500-reint" name="reintegracao" label="Houve reintegração (S-2298)" />
        </div>
        <CampoForm label="Observação" htmlFor="p500-obs" className="sm:col-span-2">
          <Input id="p500-obs" name="observacao" maxLength={999} />
        </CampoForm>
      </div>
      <div>
        <p className="c41-rotulo mb-2">Bases de cada mês</p>
        <GradeEditavel
          name="periodos"
          rotulo="Bases de cada mês do processo"
          rotuloDoMais="Mês"
          linhasDeInicio={1}
          colunas={[
            { rotulo: "Mês (AAAA-MM)", exemplo: "2026-03" },
            { rotulo: "Base do INSS", modo: "decimal", prefixo: "R$", exemplo: "1500,00" },
            { rotulo: "Base do INSS do 13º", modo: "decimal", prefixo: "R$", exemplo: "0" },
            { rotulo: "Base do FGTS não declarada", modo: "decimal", prefixo: "R$", exemplo: "1500,00" },
          ]}
        />
      </div>
      <BlocoRecolhivel titulo="Sentença ou acordo" resumo="Vara, data, CCP ou NINTER">
        <div className={GRADE}>
          <CampoForm label="Data da sentença ou do acordo (judicial)" htmlFor="p500-sent">
            <CampoData id="p500-sent" name="dtSent" />
          </CampoForm>
          <DaVara prefixo="p500" />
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
            <CampoComMascara id="p500-cnpj" name="cnpjCCP" mascara="cnpj" />
          </CampoForm>
        </div>
      </BlocoRecolhivel>
    </div>
  );
}

/** Tributos do processo trabalhista (S-2501). */
export function CamposDoS2501({ pessoas, escolhida }: { pessoas: PessoaDoEvento[]; escolhida?: string | null }) {
  return (
    <div className="flex flex-col gap-4">
      <div className={GRADE}>
        <CampoDoColaborador id="p501-pessoa" pessoas={pessoas} escolhida={escolhida} className="sm:col-span-2" />
        <CampoForm label="Número do processo" htmlFor="p501-nr" required>
          <CampoComMascara id="p501-nr" name="nrProcTrab" mascara="digitos" required />
        </CampoForm>
        <CampoForm label="Mês do pagamento" htmlFor="p501-mes">
          <CampoMes id="p501-mes" name="perApurPgto" />
        </CampoForm>
        <CampoForm label="Observação" htmlFor="p501-obs" className="sm:col-span-2">
          <Input id="p501-obs" name="observacao" maxLength={999} />
        </CampoForm>
      </div>
      <div>
        <p className="c41-rotulo mb-2">Contribuições por mês</p>
        <GradeEditavel
          name="calculos"
          rotulo="Contribuições por mês do processo"
          rotuloDoMais="Mês"
          linhasDeInicio={1}
          colunas={[
            { rotulo: "Mês (AAAA-MM)", exemplo: "2026-03" },
            { rotulo: "Base do INSS", modo: "decimal", prefixo: "R$", exemplo: "1500,00" },
            { rotulo: "Base do INSS do 13º", modo: "decimal", prefixo: "R$", exemplo: "0" },
            { rotulo: "Contribuições (Tabela 29: CR=valor)", exemplo: "113851=165,00 113858=300,00", larga: true },
          ]}
        />
      </div>
      <BlocoRecolhivel titulo="IRRF" resumo="Código e valores, quando houver">
        <div className={GRADE}>
          <CampoForm label="Código do IRRF" htmlFor="p501-cr">
            <Select id="p501-cr" name="irrfCR" defaultValue="">
              <option value="">Sem IRRF</option>
              {CR_DO_IRRF.map(([c, n]) => (
                <option key={c} value={c}>
                  {`${n} (${c})`}
                </option>
              ))}
            </Select>
          </CampoForm>
          <CampoForm label="IRRF mensal" htmlFor="p501-vr">
            <CampoComMascara id="p501-vr" name="irrfValor" mascara="dinheiro" placeholder="0,00" />
          </CampoForm>
          <CampoForm label="IRRF do 13º" htmlFor="p501-vr13">
            <CampoComMascara id="p501-vr13" name="irrfValor13" mascara="dinheiro" placeholder="0,00" />
          </CampoForm>
        </div>
      </BlocoRecolhivel>
    </div>
  );
}
