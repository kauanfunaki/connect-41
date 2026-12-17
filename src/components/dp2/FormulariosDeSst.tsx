// Os campos dos eventos de saúde e segurança do eSocial no DP (12/11/2026,
// fase 3c): ASO (S-2220), condições ambientais (S-2240) e CAT (S-2210). Os
// códigos das tabelas do eSocial vêm do PCMSO, do LTCAT ou do atestado; o
// Connect confere o formato e aponta o que faltar.
//
// Desde 09/12/2026 (MEL-1280, escolhas E2 e X10) são os campos das janelas da
// aba Gerar da tela do eSocial (não periódicos), e não mais três formulários
// abertos na tela. O raro de cada um (o médico digitado, o endereço e o
// atendimento da CAT) fica num recolhível fechado, com o resumo na linha.

import { CampoForm } from "@/components/ui/CampoForm";
import { CampoData } from "@/components/ui/CampoData";
import { Select } from "@/components/ui/Select";
import { Input } from "@/components/ui/Input";
import { Textarea } from "@/components/ui/Textarea";
import { Checkbox } from "@/components/ui/Checkbox";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { CampoDoColaborador, type PessoaDoEvento } from "@/app/(app)/dp/esocial/CampoDoColaborador";
import { LATERALIDADES, SEM_AGENTE_NOCIVO, TIPOS_DE_ACIDENTE, TIPOS_DE_EXAME } from "@/lib/dp2/esocial/sst";
import { CampoComMascara } from "@/components/dp2/CampoComMascara";

const EPC_EPI: [string, string][] = [
  ["0", "Não se aplica"],
  ["1", "Não utiliza"],
  ["2", "Utiliza"],
];

const GRADE = "grid gap-4 sm:grid-cols-2";
const CAMINHO_DA_CONFIGURACAO = "DP › Configuração da empresa";

type Ambiente = { id: string; nome: string; agentes: string };
type Medico = { id: string; nome: string; crm: string; uf: string };

/** ASO (S-2220). */
export function CamposDoAso({ pessoas, escolhida, medicos = [] }: { pessoas: PessoaDoEvento[]; escolhida?: string | null; medicos?: Medico[] }) {
  return (
    <div className="flex flex-col gap-4">
      <div className={GRADE}>
        <CampoDoColaborador id="aso_personId" pessoas={pessoas} escolhida={escolhida} className="sm:col-span-2" />
        <CampoForm label="Tipo do exame" htmlFor="tipoExame">
          <Select id="tipoExame" name="tipoExame" defaultValue="0">
            {TIPOS_DE_EXAME.map(([k, r]) => (
              <option key={k} value={k}>
                {r}
              </option>
            ))}
          </Select>
        </CampoForm>
        <CampoForm label="Data do ASO" htmlFor="dataAso" required>
          <CampoData id="dataAso" name="dataAso" required />
        </CampoForm>
        <CampoForm label="Resultado" htmlFor="resultado">
          <Select id="resultado" name="resultado" defaultValue="1">
            <option value="1">Apto</option>
            <option value="2">Inapto</option>
          </Select>
        </CampoForm>
        <CampoForm label="Procedimentos (Tabela 27)" htmlFor="procedimentos" dica="Os códigos que estão no ASO, separados por vírgula. O exame clínico é 0295.">
          <Input id="procedimentos" name="procedimentos" placeholder="0295" defaultValue="0295" />
        </CampoForm>
        {/* O que depende de cadastro aparece sempre (X5): sem médico cadastrado, desabilitado com o caminho. */}
        <CampoForm
          label="Médico cadastrado"
          htmlFor="medicoId"
          className="sm:col-span-2"
          dica="Nome e CRM vêm do cadastro, a não ser que você digite em “Outro médico”."
          helper={medicos.length === 0 ? `Cadastre os médicos em ${CAMINHO_DA_CONFIGURACAO}.` : undefined}
        >
          <Select id="medicoId" name="medicoId" defaultValue="" disabled={medicos.length === 0}>
            <option value="">{medicos.length === 0 ? "Nenhum médico cadastrado" : "Outro médico (digitar abaixo)"}</option>
            {medicos.map((m) => (
              <option key={m.id} value={m.id}>
                {`${m.nome} · CRM ${m.crm}/${m.uf}`}
              </option>
            ))}
          </Select>
        </CampoForm>
      </div>
      <BlocoRecolhivel titulo="Outro médico" resumo="Quem assinou, se não está no cadastro">
        <div className={GRADE}>
          <CampoForm label="Médico que assinou" htmlFor="aso_medicoNome" className="sm:col-span-2">
            <Input id="aso_medicoNome" name="medicoNome" maxLength={70} />
          </CampoForm>
          <CampoForm label="CRM" htmlFor="aso_medicoCrm">
            <CampoComMascara id="aso_medicoCrm" name="medicoCrm" mascara="digitos" maxDigitos={10} />
          </CampoForm>
          <CampoForm label="UF do CRM" htmlFor="aso_medicoUf">
            <Input id="aso_medicoUf" name="medicoUf" maxLength={2} />
          </CampoForm>
        </div>
      </BlocoRecolhivel>
    </div>
  );
}

/** Condições ambientais (S-2240). */
export function CamposDaCondicaoAmbiental({ pessoas, escolhida, ambientes = [] }: { pessoas: PessoaDoEvento[]; escolhida?: string | null; ambientes?: Ambiente[] }) {
  const comAmbiente = ambientes.length > 0;
  return (
    <div className={GRADE}>
      <CampoDoColaborador id="amb_personId" pessoas={pessoas} escolhida={escolhida} className="sm:col-span-2" />
      <CampoForm
        label="Ambiente cadastrado"
        htmlFor="ambienteId"
        className="sm:col-span-2"
        dica="O que ficar em branco abaixo vem do ambiente. Sem escolha, vale o ambiente do contrato."
        helper={comAmbiente ? undefined : `Cadastre os ambientes em ${CAMINHO_DA_CONFIGURACAO}.`}
      >
        <Select id="ambienteId" name="ambienteId" defaultValue="" disabled={!comAmbiente}>
          <option value="">{comAmbiente ? "O do contrato, ou digitar abaixo" : "Nenhum ambiente cadastrado"}</option>
          {ambientes.map((a) => (
            <option key={a.id} value={a.id}>
              {a.agentes ? `${a.nome} · ${a.agentes}` : a.nome}
            </option>
          ))}
        </Select>
      </CampoForm>
      <CampoForm label="Vale a partir de" htmlFor="inicioCondicao" required>
        <CampoData id="inicioCondicao" name="inicioCondicao" required />
      </CampoForm>
      <CampoForm label="Setor" htmlFor="setor">
        <Input id="setor" name="setor" maxLength={100} placeholder="Produção" />
      </CampoForm>
      <CampoForm
        label="Agentes nocivos (Tabela 24)"
        htmlFor="agentes"
        className="sm:col-span-2"
        dica={`Separados por vírgula. Os códigos "outros" (como 01.18.001) pedem a descrição depois de ":", como em 01.18.001: poeira de farinha. Sem agente nocivo, deixe vazio: o evento sai com ${SEM_AGENTE_NOCIVO} (ausência de agente).`}
      >
        <Input id="agentes" name="agentes" placeholder="01.18.001: poeira de farinha, 02.01.006" />
      </CampoForm>
      <CampoForm label="Atividade" htmlFor="atividade" className="sm:col-span-2">
        <Textarea id="atividade" name="atividade" rows={2} maxLength={999} />
      </CampoForm>
      <CampoForm label="EPC" htmlFor="usaEpc">
        <Select id="usaEpc" name="usaEpc" defaultValue={comAmbiente ? "" : "0"}>
          {comAmbiente && <option value="">Do ambiente</option>}
          {EPC_EPI.map(([k, r]) => (
            <option key={k} value={k}>
              {r}
            </option>
          ))}
        </Select>
      </CampoForm>
      <CampoForm label="EPI" htmlFor="usaEpi">
        <Select id="usaEpi" name="usaEpi" defaultValue={comAmbiente ? "" : "0"}>
          {comAmbiente && <option value="">Do ambiente</option>}
          {EPC_EPI.map(([k, r]) => (
            <option key={k} value={k}>
              {r}
            </option>
          ))}
        </Select>
      </CampoForm>
    </div>
  );
}

/** Acidente de trabalho (CAT, S-2210). */
export function CamposDaCat({ pessoas, escolhida }: { pessoas: PessoaDoEvento[]; escolhida?: string | null }) {
  return (
    <div className="flex flex-col gap-4">
      <div className={GRADE}>
        <CampoDoColaborador id="cat_personId" pessoas={pessoas} escolhida={escolhida} className="sm:col-span-2" />
        <CampoForm label="Tipo" htmlFor="tipoAcidente">
          <Select id="tipoAcidente" name="tipoAcidente" defaultValue="1">
            {TIPOS_DE_ACIDENTE.map(([k, r]) => (
              <option key={k} value={k}>
                {r}
              </option>
            ))}
          </Select>
        </CampoForm>
        <CampoForm label="Data do acidente" htmlFor="dataAcidente" required dica="Prazo da CAT: até o 1º dia útil seguinte ao acidente (de imediato, em caso de óbito).">
          <CampoData id="dataAcidente" name="dataAcidente" required />
        </CampoForm>
        <CampoForm label="Hora" htmlFor="horaAcidente">
          <Input id="horaAcidente" name="horaAcidente" inputMode="numeric" maxLength={5} placeholder="09:30" />
        </CampoForm>
        <CampoForm label="Local do acidente" htmlFor="localDescricao">
          <Input id="localDescricao" name="localDescricao" maxLength={255} placeholder="Cozinha da loja" />
        </CampoForm>
        <CampoForm label="Situação geradora (Tabela 15)" htmlFor="situacaoGeradora">
          <CampoComMascara id="situacaoGeradora" name="situacaoGeradora" mascara="digitos" maxDigitos={9} />
        </CampoForm>
        <CampoForm label="Agente causador (Tabela 14/15)" htmlFor="agenteCausador">
          <CampoComMascara id="agenteCausador" name="agenteCausador" mascara="digitos" maxDigitos={9} />
        </CampoForm>
        <CampoForm label="Parte atingida (Tabela 13)" htmlFor="parteAtingida">
          <CampoComMascara id="parteAtingida" name="parteAtingida" mascara="digitos" maxDigitos={9} />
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
        <CampoForm label="Natureza da lesão (Tabela 17)" htmlFor="naturezaDaLesao">
          <CampoComMascara id="naturezaDaLesao" name="naturezaDaLesao" mascara="digitos" maxDigitos={9} />
        </CampoForm>
        <CampoForm label="CID" htmlFor="cid">
          <Input id="cid" name="cid" maxLength={6} placeholder="S61.0" />
        </CampoForm>
        <CampoForm label="Dias de tratamento" htmlFor="diasDeTratamento">
          <CampoComMascara id="diasDeTratamento" name="diasDeTratamento" mascara="inteiro" maxDigitos={4} />
        </CampoForm>
      </div>
      <div className="flex flex-wrap gap-x-6 gap-y-2">
        <Checkbox id="houveAfastamento" name="houveAfastamento" label="Houve afastamento" />
        <Checkbox id="internacao" name="internacao" label="Houve internação" />
        <Checkbox id="comunicouPolicia" name="comunicouPolicia" label="Comunicado à polícia" />
        <Checkbox id="obito" name="obito" label="Óbito" />
      </div>
      <BlocoRecolhivel titulo="Endereço do local" resumo="Logradouro, CEP, município">
        <div className={GRADE}>
          <CampoForm label="Logradouro" htmlFor="localLogradouro" className="sm:col-span-2">
            <Input id="localLogradouro" name="localLogradouro" maxLength={100} />
          </CampoForm>
          <CampoForm label="Número" htmlFor="localNumero">
            <Input id="localNumero" name="localNumero" maxLength={10} />
          </CampoForm>
          <CampoForm label="CEP" htmlFor="localCep">
            <CampoComMascara id="localCep" name="localCep" mascara="cep" />
          </CampoForm>
          <CampoForm label="Município (IBGE)" htmlFor="localMunicipio" dica="O código de 7 dígitos do IBGE.">
            <CampoComMascara id="localMunicipio" name="localMunicipio" mascara="digitos" maxDigitos={7} />
          </CampoForm>
          <CampoForm label="UF" htmlFor="localUf">
            <Input id="localUf" name="localUf" maxLength={2} />
          </CampoForm>
        </div>
      </BlocoRecolhivel>
      <BlocoRecolhivel titulo="Atendimento" resumo="Data, hora e médico">
        <div className={GRADE}>
          <CampoForm label="Data do atendimento" htmlFor="dataAtendimento">
            <CampoData id="dataAtendimento" name="dataAtendimento" />
          </CampoForm>
          <CampoForm label="Hora do atendimento" htmlFor="horaAtendimento">
            <Input id="horaAtendimento" name="horaAtendimento" inputMode="numeric" maxLength={5} placeholder="HH:MM" />
          </CampoForm>
          <CampoForm label="Médico do atendimento" htmlFor="emitenteNome" className="sm:col-span-2">
            <Input id="emitenteNome" name="emitenteNome" maxLength={70} />
          </CampoForm>
          <CampoForm label="CRM" htmlFor="emitenteCrm">
            <CampoComMascara id="emitenteCrm" name="emitenteCrm" mascara="digitos" maxDigitos={10} />
          </CampoForm>
          <CampoForm label="UF do CRM" htmlFor="emitenteUf">
            <Input id="emitenteUf" name="emitenteUf" maxLength={2} />
          </CampoForm>
        </div>
      </BlocoRecolhivel>
      <BlocoRecolhivel titulo="Jornada e observação" resumo="Horas trabalhadas antes, último dia">
        <div className={GRADE}>
          <CampoForm label="Horas trabalhadas antes" htmlFor="horasTrabalhadasAntes">
            <Input id="horasTrabalhadasAntes" name="horasTrabalhadasAntes" inputMode="numeric" maxLength={5} placeholder="HH:MM" />
          </CampoForm>
          <CampoForm label="Último dia trabalhado" htmlFor="ultimoDiaTrabalhado" dica="Vazio: o dia do acidente.">
            <CampoData id="ultimoDiaTrabalhado" name="ultimoDiaTrabalhado" />
          </CampoForm>
          <CampoForm label="Observação" htmlFor="observacaoCat" className="sm:col-span-2">
            <Textarea id="observacaoCat" name="observacaoCat" rows={2} maxLength={999} />
          </CampoForm>
        </div>
      </BlocoRecolhivel>
    </div>
  );
}
