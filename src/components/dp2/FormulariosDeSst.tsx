// Os formulários dos eventos de saúde e segurança do eSocial no DP 2
// (12/11/2026, fase 3c): ASO (S-2220), condições ambientais (S-2240) e CAT
// (S-2210). Os códigos das tabelas do eSocial vêm do PCMSO, do LTCAT ou do
// atestado; o Connect confere o formato e aponta o que faltar.

import { CampoForm } from "@/components/ui/CampoForm";
import { CampoData } from "@/components/ui/CampoData";
import { Select } from "@/components/ui/Select";
import { Input } from "@/components/ui/Input";
import { Textarea } from "@/components/ui/Textarea";
import { Checkbox } from "@/components/ui/Checkbox";
import { FormularioDoDp2 } from "@/components/dp2/Formulario";
import { LATERALIDADES, SEM_AGENTE_NOCIVO, TIPOS_DE_ACIDENTE, TIPOS_DE_EXAME } from "@/lib/dp2/esocial/sst";
import { gerarAsoAction, gerarCatAction, gerarCondicaoAmbientalAction } from "@/app/(app)/dp2/actions";

type Pessoa = { id: string; name: string };

function Colaborador({ id, pessoas }: { id: string; pessoas: Pessoa[] }) {
  return (
    <CampoForm label="Colaborador" htmlFor={id}>
      <Select id={id} name="personId" required defaultValue="">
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

const EPC_EPI: [string, string][] = [
  ["0", "Não se aplica"],
  ["1", "Não utiliza"],
  ["2", "Utiliza"],
];

type Ambiente = { id: string; nome: string; agentes: string };

type Medico = { id: string; nome: string; crm: string; uf: string };

export function FormulariosDeSst({ pessoas, ambientes = [], medicos = [] }: { pessoas: Pessoa[]; ambientes?: Ambiente[]; medicos?: Medico[] }) {
  return (
    <div className="grid gap-6">
      <div className="grid gap-5 lg:grid-cols-2">
        <div>
          {/* As linhas de apoio de cada formulário viraram o "?" dos campos e o
              artigo do DP 2 (17/11/2026, melhoria-707). */}
          <h3 className="text-fs-3 font-semibold text-fg mb-2">ASO (S-2220)</h3>
          <FormularioDoDp2 acao={gerarAsoAction} rotulo="Gerar S-2220" rotuloEnviando="Gerando…" variante="secondary">
            <div className="grid gap-4 sm:grid-cols-2">
              <Colaborador id="aso_personId" pessoas={pessoas} />
              <CampoForm label="Tipo do exame" htmlFor="tipoExame">
                <Select id="tipoExame" name="tipoExame" defaultValue="0">
                  {TIPOS_DE_EXAME.map(([k, r]) => (
                    <option key={k} value={k}>
                      {r}
                    </option>
                  ))}
                </Select>
              </CampoForm>
              <CampoForm label="Data do ASO" htmlFor="dataAso">
                <CampoData id="dataAso" name="dataAso" required />
              </CampoForm>
              <CampoForm label="Resultado" htmlFor="resultado">
                <Select id="resultado" name="resultado" defaultValue="1">
                  <option value="1">Apto</option>
                  <option value="2">Inapto</option>
                </Select>
              </CampoForm>
              <CampoForm label="Procedimentos (Tabela 27)" htmlFor="procedimentos" className="sm:col-span-2" dica="Os códigos que estão no ASO, separados por vírgula. O exame clínico é 0295.">
                <Input id="procedimentos" name="procedimentos" placeholder="0295" defaultValue="0295" />
              </CampoForm>
              {medicos.length > 0 && (
                <CampoForm label="Médico cadastrado" htmlFor="medicoId" className="sm:col-span-2" dica="Nome e CRM vêm do cadastro (DP › Configuração da empresa), a não ser que você digite abaixo.">
                  <Select id="medicoId" name="medicoId" defaultValue="">
                    <option value="">Digitar abaixo</option>
                    {medicos.map((m) => (
                      <option key={m.id} value={m.id}>
                        {`${m.nome} · CRM ${m.crm}/${m.uf}`}
                      </option>
                    ))}
                  </Select>
                </CampoForm>
              )}
              <CampoForm label="Médico que assinou" htmlFor="aso_medicoNome" className="sm:col-span-2">
                <Input id="aso_medicoNome" name="medicoNome" maxLength={70} />
              </CampoForm>
              <CampoForm label="CRM" htmlFor="aso_medicoCrm">
                <Input id="aso_medicoCrm" name="medicoCrm" inputMode="numeric" maxLength={10} />
              </CampoForm>
              <CampoForm label="UF do CRM" htmlFor="aso_medicoUf">
                <Input id="aso_medicoUf" name="medicoUf" maxLength={2} />
              </CampoForm>
            </div>
          </FormularioDoDp2>
        </div>

        <div>
          <h3 className="text-fs-3 font-semibold text-fg mb-2">Condições ambientais (S-2240)</h3>
          <FormularioDoDp2 acao={gerarCondicaoAmbientalAction} rotulo="Gerar S-2240" rotuloEnviando="Gerando…" variante="secondary">
            <div className="grid gap-4 sm:grid-cols-2">
              <Colaborador id="amb_personId" pessoas={pessoas} />
              {ambientes.length > 0 && (
                <CampoForm label="Ambiente cadastrado" htmlFor="ambienteId" className="sm:col-span-2" dica="O que ficar em branco abaixo vem do ambiente (DP › Configuração da empresa). Sem escolha, vale o ambiente do contrato.">
                  <Select id="ambienteId" name="ambienteId" defaultValue="">
                    <option value="">O do contrato, ou digitar abaixo</option>
                    {ambientes.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.agentes ? `${a.nome} · ${a.agentes}` : a.nome}
                      </option>
                    ))}
                  </Select>
                </CampoForm>
              )}
              <CampoForm label="Vale a partir de" htmlFor="inicioCondicao">
                <CampoData id="inicioCondicao" name="inicioCondicao" required />
              </CampoForm>
              <CampoForm label="Setor" htmlFor="setor">
                <Input id="setor" name="setor" maxLength={100} placeholder="Produção" />
              </CampoForm>
              <CampoForm label="Agentes nocivos (Tabela 24)" htmlFor="agentes" dica={`Separados por vírgula. Os códigos "outros" (como 01.18.001) pedem a descrição depois de ":", como em 01.18.001: poeira de farinha. Sem agente nocivo, deixe vazio: o evento sai com ${SEM_AGENTE_NOCIVO} (ausência de agente).`}>
                <Input id="agentes" name="agentes" placeholder="01.18.001: poeira de farinha, 02.01.006" />
              </CampoForm>
              <CampoForm label="Atividade" htmlFor="atividade" className="sm:col-span-2">
                <Textarea id="atividade" name="atividade" rows={2} maxLength={999} />
              </CampoForm>
              <CampoForm label="EPC" htmlFor="usaEpc">
                <Select id="usaEpc" name="usaEpc" defaultValue={ambientes.length > 0 ? "" : "0"}>
                  {ambientes.length > 0 && <option value="">Do ambiente</option>}
                  {EPC_EPI.map(([k, r]) => (
                    <option key={k} value={k}>
                      {r}
                    </option>
                  ))}
                </Select>
              </CampoForm>
              <CampoForm label="EPI" htmlFor="usaEpi">
                <Select id="usaEpi" name="usaEpi" defaultValue={ambientes.length > 0 ? "" : "0"}>
                  {ambientes.length > 0 && <option value="">Do ambiente</option>}
                  {EPC_EPI.map(([k, r]) => (
                    <option key={k} value={k}>
                      {r}
                    </option>
                  ))}
                </Select>
              </CampoForm>
            </div>
          </FormularioDoDp2>
        </div>
      </div>

      <div>
        <h3 className="text-fs-3 font-semibold text-fg mb-2">Acidente de trabalho (CAT, S-2210)</h3>
        <FormularioDoDp2 acao={gerarCatAction} rotulo="Gerar S-2210" rotuloEnviando="Gerando…" variante="secondary">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Colaborador id="cat_personId" pessoas={pessoas} />
            <CampoForm label="Tipo" htmlFor="tipoAcidente">
              <Select id="tipoAcidente" name="tipoAcidente" defaultValue="1">
                {TIPOS_DE_ACIDENTE.map(([k, r]) => (
                  <option key={k} value={k}>
                    {r}
                  </option>
                ))}
              </Select>
            </CampoForm>
            <CampoForm label="Data do acidente" htmlFor="dataAcidente" dica="Prazo da CAT: até o 1º dia útil seguinte ao acidente (de imediato, em caso de óbito).">
              <CampoData id="dataAcidente" name="dataAcidente" required />
            </CampoForm>
            <CampoForm label="Hora" htmlFor="horaAcidente">
              <Input id="horaAcidente" name="horaAcidente" inputMode="numeric" maxLength={5} placeholder="09:30" />
            </CampoForm>
            <CampoForm label="Horas trabalhadas antes" htmlFor="horasTrabalhadasAntes">
              <Input id="horasTrabalhadasAntes" name="horasTrabalhadasAntes" inputMode="numeric" maxLength={5} placeholder="HH:MM" />
            </CampoForm>
            <CampoForm label="Último dia trabalhado" htmlFor="ultimoDiaTrabalhado" dica="Vazio: o dia do acidente.">
              <CampoData id="ultimoDiaTrabalhado" name="ultimoDiaTrabalhado" />
            </CampoForm>
            <CampoForm label="Situação geradora (Tabela 15)" htmlFor="situacaoGeradora">
              <Input id="situacaoGeradora" name="situacaoGeradora" inputMode="numeric" maxLength={9} />
            </CampoForm>
            <CampoForm label="Agente causador (Tabela 14/15)" htmlFor="agenteCausador">
              <Input id="agenteCausador" name="agenteCausador" inputMode="numeric" maxLength={9} />
            </CampoForm>
            <CampoForm label="Parte atingida (Tabela 13)" htmlFor="parteAtingida">
              <Input id="parteAtingida" name="parteAtingida" inputMode="numeric" maxLength={9} />
            </CampoForm>
            <CampoForm label="Lado" htmlFor="lateralidade">
              <Select id="lateralidade" name="lateralidade" defaultValue="0">
                {LATERALIDADES.map(([k, r]) => (
                  <option key={k} value={k}>
                    {r}
                  </option>
                ))}
              </Select>
            </CampoForm>
            <CampoForm label="Local do acidente" htmlFor="localDescricao" className="sm:col-span-2">
              <Input id="localDescricao" name="localDescricao" maxLength={255} placeholder="Cozinha da loja" />
            </CampoForm>
            <CampoForm label="Logradouro" htmlFor="localLogradouro" className="sm:col-span-2">
              <Input id="localLogradouro" name="localLogradouro" maxLength={100} />
            </CampoForm>
            <CampoForm label="Número" htmlFor="localNumero">
              <Input id="localNumero" name="localNumero" maxLength={10} />
            </CampoForm>
            <CampoForm label="CEP" htmlFor="localCep">
              <Input id="localCep" name="localCep" inputMode="numeric" maxLength={9} />
            </CampoForm>
            <CampoForm label="Município (IBGE)" htmlFor="localMunicipio">
              <Input id="localMunicipio" name="localMunicipio" inputMode="numeric" maxLength={7} />
            </CampoForm>
            <CampoForm label="UF" htmlFor="localUf">
              <Input id="localUf" name="localUf" maxLength={2} />
            </CampoForm>
            <CampoForm label="Data do atendimento" htmlFor="dataAtendimento">
              <CampoData id="dataAtendimento" name="dataAtendimento" />
            </CampoForm>
            <CampoForm label="Hora do atendimento" htmlFor="horaAtendimento">
              <Input id="horaAtendimento" name="horaAtendimento" inputMode="numeric" maxLength={5} placeholder="HH:MM" />
            </CampoForm>
            <CampoForm label="Natureza da lesão (Tabela 17)" htmlFor="naturezaDaLesao">
              <Input id="naturezaDaLesao" name="naturezaDaLesao" inputMode="numeric" maxLength={9} />
            </CampoForm>
            <CampoForm label="CID" htmlFor="cid">
              <Input id="cid" name="cid" maxLength={6} placeholder="S61.0" />
            </CampoForm>
            <CampoForm label="Dias de tratamento" htmlFor="diasDeTratamento">
              <Input id="diasDeTratamento" name="diasDeTratamento" inputMode="numeric" maxLength={4} />
            </CampoForm>
            <CampoForm label="Médico do atendimento" htmlFor="emitenteNome">
              <Input id="emitenteNome" name="emitenteNome" maxLength={70} />
            </CampoForm>
            <CampoForm label="CRM" htmlFor="emitenteCrm">
              <Input id="emitenteCrm" name="emitenteCrm" inputMode="numeric" maxLength={10} />
            </CampoForm>
            <CampoForm label="UF do CRM" htmlFor="emitenteUf">
              <Input id="emitenteUf" name="emitenteUf" maxLength={2} />
            </CampoForm>
            <CampoForm label="Observação" htmlFor="observacaoCat" className="sm:col-span-2 lg:col-span-4">
              <Textarea id="observacaoCat" name="observacaoCat" rows={2} maxLength={999} />
            </CampoForm>
          </div>
          <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2">
            <Checkbox id="houveAfastamento" name="houveAfastamento" label="Houve afastamento" />
            <Checkbox id="internacao" name="internacao" label="Houve internação" />
            <Checkbox id="comunicouPolicia" name="comunicouPolicia" label="Comunicado à polícia" />
            <Checkbox id="obito" name="obito" label="Óbito" />
          </div>
        </FormularioDoDp2>
      </div>
    </div>
  );
}
