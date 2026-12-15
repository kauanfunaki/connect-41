"use client";

import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/Modal";
import { FormFooter } from "@/components/ui/FormFooter";
import { Stepper, type StepStatus } from "@/components/ui/Stepper";
import { CampoForm } from "@/components/ui/CampoForm";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import { Checkbox } from "@/components/ui/Checkbox";
import { CampoData } from "@/components/ui/CampoData";
import { RadioGroup } from "@/components/ui/RadioGroup";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { ValorComTrocar } from "@/components/ui/ValorComTrocar";
import { Button } from "@/components/ui/Button";
import { useToastSeHouver } from "@/components/ui/Toast";
import { RubricasFixasDoContrato, type RubricaParaFixar } from "@/components/dp2/RubricasFixasDoContrato";
import type { AcaoDoDp2, EstadoDoDp2 } from "@/components/dp2/Formulario";
import type { LinhaDaRubricaFixa } from "@/lib/dp2/rubricasFixas";
import { CATEGORIAS } from "@/lib/dp2/categorias";
import { GRAUS_DE_EXPOSICAO } from "@/lib/dp2/licencaPremio";
import { NATUREZAS_DE_ESTAGIO, NIVEIS_DE_ESTAGIO, TIPOS_DE_CONTRATO, TIPOS_DE_JORNADA } from "@/lib/dp2/esocial/cadastro";
import {
  DEPARTAMENTO_MANTIDO,
  NOME_DA_CATEGORIA,
  geraMatricula,
  pedeTermino,
  resumoDasFixas,
  resumoDosDependentes,
  rotuloDoSalario,
  temTipoDeSalario,
  tipoDeContratoDaCategoria,
} from "@/components/dp2/regrasDoContrato";
import { CampoComMascara } from "@/components/dp2/CampoComMascara";

export type OpcaoDoContrato = { id: string; rotulo: string };
export type HorarioDoContrato = { id: string; nome: string; mensais: number; tipoJornada: string; descricao: string };

export type DadosDaJanelaDoContrato = {
  personId: string;
  temContrato: boolean;
  hrefDaFicha: string;
  hrefDosDependentes: string;
  valores: {
    categoria: string;
    tipoSalario: string;
    salario: string;
    nivelId: string;
    aulasSemanais: string;
    horaAtividade: string;
    horarioId: string;
    horasMensais: string;
    cargoId: string;
    /** O departamento do cadastro (o da ficha), ou o texto antigo do contrato que não casa com nenhum. */
    departmentId: string;
    departamentoAntigo: string | null;
    costCenterId: string;
    matricula: string;
    insalubridade: string;
    periculosidade: boolean;
    contribuicaoSindical: boolean;
    ambienteId: string;
    grauExposicao: string;
    valeTransporte: boolean;
    vtCustoDiario: string;
    dependentesIrrf: number;
    filhosSalarioFamilia: number;
    tipoContrato: string;
    dataTermino: string;
    codigoMunicipio: string;
    remuneracaoVariavel: string;
    cbo: string;
    funcaoId: string;
    previdenciaComplementar: string;
    previdenciaCnpj: string;
    tipoJornada: string;
    descricaoJornada: string;
    observacoes: string;
    estagio: Record<"Natureza" | "Nivel" | "Area" | "PrevisaoTermino" | "CnpjInstituicao" | "CnpjAgente" | "CpfSupervisor" | "Apolice", string>;
  };
  opcoes: {
    horarios: HorarioDoContrato[];
    niveis: { id: string; nome: string; horaAula: boolean }[];
    centros: OpcaoDoContrato[];
    ambientes: OpcaoDoContrato[];
    cargos: OpcaoDoContrato[];
    funcoes: OpcaoDoContrato[];
    departamentos: OpcaoDoContrato[];
  };
  deduzidos: {
    /** A próxima matrícula da empresa, gerada em sequência. */
    matricula: string;
    /** Os dependentes em dia da lista do DP (D1): o contrato conta sozinho. */
    dependentes: { dependentesIrrf: number; filhosSalarioFamilia: number };
    /** O CEP da ficha, para o município. */
    cep: string | null;
  };
  leitura: {
    /** A conta do pagamento em uma linha (X1), ou null. */
    conta: string | null;
    /** Sexo, raça/cor, estado civil e grau de instrução (X1), do que está gravado. */
    pessoais: { rotulo: string; valor: string }[];
  };
  fixas: { rubricas: RubricaParaFixar[]; mesPadrao: string; iniciais: LinhaDaRubricaFixa[]; nomes: string[] };
};

const ETAPAS = ["Categoria e salário", "Jornada e lotação", "Adicionais e saúde", "Dependentes e pagamento", "eSocial e observações"];
const GRADE = "grid gap-x-5 gap-y-4 sm:grid-cols-2";
const TIPOS_DE_SALARIO = [
  { key: "MENSAL", label: "Mensalista" },
  { key: "HORISTA", label: "Horista" },
  { key: "HORA_AULA", label: "Professor (hora-aula)" },
] as const;
type TipoDeSalario = (typeof TIPOS_DE_SALARIO)[number]["key"];

/**
 * A janela do contrato do colaborador em etapas (09/12/2026, MEL-1280, escolha
 * K1 = B da página de opções do DP): um bloco por etapa, e o rodapé salva tudo
 * de qualquer etapa. É a janela de completar o contrato da pessoa que nasceu na
 * ficha (K3 = C). Os campos seguem o K2 campo a campo: a categoria primeiro,
 * em cartões; o tipo some no sócio e no autônomo; o que o Connect sabe vem
 * escrito com o "trocar" (matrícula, município, dependentes, tipo de contrato,
 * horas e jornada do horário); o que é da pessoa (sexo, raça, estado civil,
 * grau de instrução, a conta) aparece só em leitura, com "Editar na ficha"
 * (X1); o raro fica no Avançado, fechado.
 *
 * Todas as etapas ficam no formulário (as escondidas com `hidden`): o salvar
 * envia tudo, e o campo obrigatório de outra etapa leva até ela.
 */
export function JanelaDoContrato({
  titulo,
  apoio,
  acao,
  rotulo,
  fecharHref,
  semEdicao,
  dados,
}: {
  titulo: string;
  apoio?: React.ReactNode;
  acao?: AcaoDoDp2;
  rotulo: string;
  fecharHref: string;
  /** Sem poder editar: o motivo, no lugar dos campos. */
  semEdicao?: string;
  /** Só com a edição: restrito ou só de consulta, nenhum valor do contrato vem para a tela. */
  dados?: DadosDaJanelaDoContrato;
}) {
  const router = useRouter();
  const fechar = () => router.push(fecharHref, { scroll: false });
  return (
    <Modal open onClose={fechar} title={titulo} maxWidth="max-w-3xl">
      {apoio && <div className="-mt-1 mb-2 text-helper text-fg-muted">{apoio}</div>}
      {semEdicao || !acao || !dados ? (
        <p className="pb-1 text-body text-fg-muted">{semEdicao ?? "Você pode ver, mas não alterar contratos no DP."}</p>
      ) : (
        <FormularioDoContrato acao={acao} rotulo={rotulo} fecharHref={fecharHref} fechar={fechar} dados={dados} />
      )}
    </Modal>
  );
}

function FormularioDoContrato({ acao, rotulo, fecharHref, fechar, dados }: { acao: AcaoDoDp2; rotulo: string; fecharHref: string; fechar: () => void; dados: DadosDaJanelaDoContrato }) {
  const router = useRouter();
  const avisos = useToastSeHouver();
  const { valores: v, opcoes, deduzidos, leitura } = dados;
  const formulario = useRef<HTMLFormElement>(null);
  const [etapa, setEtapa] = useState(0);
  const [estado, enviar, enviando] = useActionState<EstadoDoDp2, FormData>(acao, null);
  const [categoria, setCategoria] = useState(v.categoria);
  const [tipo, setTipo] = useState<TipoDeSalario>((["MENSAL", "HORISTA", "HORA_AULA"].includes(v.tipoSalario) ? v.tipoSalario : "MENSAL") as TipoDeSalario);
  const [salario, setSalario] = useState(v.salario);
  const [horarioId, setHorarioId] = useState(v.horarioId);
  const [vale, setVale] = useState(v.valeTransporte);
  const [previdencia, setPrevidencia] = useState(v.previdenciaComplementar);
  const [tipoContratoEscolhido, setTipoContratoEscolhido] = useState(v.tipoContrato || "1");
  const [tipoContratoTrocado, setTipoContratoTrocado] = useState(!!v.tipoContrato && v.tipoContrato !== tipoDeContratoDaCategoria(v.categoria));

  // Um aviso e um fechar por resposta do servidor (BUG-1350), mesmo que o efeito rode de novo.
  const respondido = useRef<EstadoDoDp2>(null);
  useEffect(() => {
    if (estado?.ok && respondido.current !== estado) {
      respondido.current = estado;
      avisos?.success(estado.texto);
      router.push(fecharHref, { scroll: false });
    }
  }, [estado, avisos, fecharHref, router]);

  const comTipo = temTipoDeSalario(categoria);
  const tipoEfetivo: TipoDeSalario = comTipo ? tipo : "MENSAL";
  const professor = tipoEfetivo === "HORA_AULA";
  const horario = opcoes.horarios.find((h) => h.id === horarioId) ?? null;
  const salarioMudou = dados.temContrato && salario.trim() !== v.salario.trim();
  const tipoContrato = tipoContratoTrocado ? tipoContratoEscolhido : tipoDeContratoDaCategoria(categoria);

  function salvar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = e.currentTarget;
    // O campo obrigatório de outra etapa: vai até ela e mostra o balão.
    const invalido = f.querySelector<HTMLInputElement>("input:invalid, select:invalid, textarea:invalid");
    if (invalido) {
      const i = Number(invalido.closest<HTMLElement>("[data-etapa]")?.dataset.etapa ?? etapa);
      setEtapa(i);
      requestAnimationFrame(() => invalido.reportValidity());
      return;
    }
    const dadosDoForm = new FormData(f);
    startTransition(() => enviar(dadosDoForm));
  }

  const ultima = etapa === ETAPAS.length - 1;
  return (
    <form ref={formulario} noValidate onSubmit={salvar}>
      <input type="hidden" name="personId" value={dados.personId} />
      <div className="-mx-5 mb-2">
        <Stepper compacto steps={ETAPAS.map((label, i) => ({ label, status: (i === etapa ? "current" : i < etapa ? "done" : "upcoming") as StepStatus, disabled: false }))} onStepClick={setEtapa} />
      </div>

      {/* 1. Categoria e salário */}
      <section data-etapa={0} hidden={etapa !== 0} className="flex flex-col gap-5 pt-3">
        <RadioGroup
          name="categoria"
          legenda="Categoria"
          valor={categoria}
          onChange={setCategoria}
          colunas="sm:grid-cols-2 lg:grid-cols-3"
          opcoes={CATEGORIAS.map(([k]) => ({ valor: k, rotulo: NOME_DA_CATEGORIA[k] ?? k, descricao: `Código ${k} do eSocial` }))}
        />
        <div className={GRADE}>
          {/* MEL-1349 (15/12/2026): o tipo numa lista de escolha, ao lado do
              salário que ele muda (era um segmentado na largura da janela).
              Envia o mesmo `tipoSalario`. */}
          {comTipo && (
            <CampoForm label="Tipo" htmlFor="tipoSalario">
              <Select id="tipoSalario" name="tipoSalario" value={tipo} onChange={(e) => setTipo(e.target.value as TipoDeSalario)}>
                {TIPOS_DE_SALARIO.map((t) => (
                  <option key={t.key} value={t.key}>
                    {t.label}
                  </option>
                ))}
              </Select>
            </CampoForm>
          )}
          <CampoForm label={rotuloDoSalario(categoria, tipoEfetivo)} htmlFor="salarioBase" required={categoria !== "701"} dica={categoria === "701" ? "Autônomo por RPA: o valor fixo do mês, ou 0 e o serviço lançado no mês." : undefined}>
            <CampoComMascara id="salarioBase" name="salarioBase" mascara="dinheiro" required={categoria !== "701"} value={salario} onChange={setSalario} />
          </CampoForm>
          <CampoForm
            label="Nível salarial"
            htmlFor="nivelId"
            helper={opcoes.niveis.length === 0 ? "Cadastre os níveis em DP › Configuração da empresa." : undefined}
            dica="Os níveis da Configuração da empresa. Aplicar nível leva o salário para a faixa do tempo de casa."
          >
            <Select id="nivelId" name="nivelId" defaultValue={v.nivelId} disabled={opcoes.niveis.length === 0}>
              <option value="">Sem nível</option>
              {opcoes.niveis.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.nome}
                  {n.horaAula ? " (grade de professor)" : ""}
                </option>
              ))}
            </Select>
          </CampoForm>
          {salarioMudou && (
            <>
              <CampoForm label="Salário vale desde" htmlFor="salarioDesde" dica="A data e o motivo vão para o histórico salarial.">
                <CampoData id="salarioDesde" name="salarioDesde" />
              </CampoForm>
              <CampoForm label="Motivo da mudança" htmlFor="motivoSalario">
                <Input id="motivoSalario" name="motivoSalario" maxLength={120} placeholder="Promoção, mérito, acordo…" />
              </CampoForm>
            </>
          )}
          {professor && (
            <>
              <CampoForm label="Aulas por semana" htmlFor="aulasSemanais" required dica="O mês é aulas × 4,5 semanas × valor da hora-aula + 1/6 de DSR.">
                <CampoComMascara id="aulasSemanais" name="aulasSemanais" mascara="inteiro" maxDigitos={2} required defaultValue={v.aulasSemanais} />
              </CampoForm>
              <CampoForm label="Hora-atividade" htmlFor="horaAtividade" dica="Conforme a convenção (ex.: 5%): sobre o mês das aulas.">
                <CampoComMascara id="horaAtividade" name="horaAtividade" mascara="percentual" maxDigitos={3} placeholder="Não tem" defaultValue={v.horaAtividade} />
              </CampoForm>
            </>
          )}
        </div>
      </section>

      {/* 2. Jornada e lotação */}
      <section data-etapa={1} hidden={etapa !== 1} className={`${GRADE} pt-3`}>
        <CampoForm label="Horário de trabalho" htmlFor="horarioId" dica="Os horários da Configuração da empresa. Com um horário, as horas por mês e a jornada do eSocial saem dele.">
          <Select id="horarioId" name="horarioId" value={horarioId} onChange={(e) => setHorarioId(e.target.value)}>
            <option value="">Sem horário (informar as horas)</option>
            {opcoes.horarios.map((h) => (
              <option key={h.id} value={h.id}>
                {h.nome} · {h.mensais} h/mês
              </option>
            ))}
          </Select>
        </CampoForm>
        {horario ? (
          <CampoForm label="Horas por mês" htmlFor="horas-do-horario">
            <p id="horas-do-horario" className="flex min-h-9 items-center text-input text-fg">
              {horario.mensais} h/mês<span className="ml-2 text-helper text-fg-muted">do horário {horario.nome}</span>
            </p>
          </CampoForm>
        ) : (
          <CampoForm label="Horas por mês" htmlFor="horasMensais" dica="220 na jornada de 44 h semanais.">
            <CampoComMascara id="horasMensais" name="horasMensais" mascara="inteiro" maxDigitos={3} defaultValue={v.horasMensais} />
          </CampoForm>
        )}
        <CampoForm label="Cargo" htmlFor="cargoId" dica="Os cargos com CBO ficam em DP › Configuração da empresa.">
          <Select id="cargoId" name="cargoId" defaultValue={v.cargoId}>
            <option value="">Mantém o do cadastro</option>
            {opcoes.cargos.map((c) => (
              <option key={c.id} value={c.id}>
                {c.rotulo}
              </option>
            ))}
          </Select>
        </CampoForm>
        <CampoForm label="Departamento" htmlFor="departmentId" helper={opcoes.departamentos.length === 0 && !v.departamentoAntigo ? "A empresa ainda não tem departamentos cadastrados." : undefined}>
          <Select id="departmentId" name="departmentId" defaultValue={v.departmentId} disabled={opcoes.departamentos.length === 0 && !v.departamentoAntigo}>
            <option value="">Sem departamento</option>
            {v.departamentoAntigo && <option value={DEPARTAMENTO_MANTIDO}>{v.departamentoAntigo} (digitado antes)</option>}
            {opcoes.departamentos.map((d) => (
              <option key={d.id} value={d.id}>
                {d.rotulo}
              </option>
            ))}
          </Select>
        </CampoForm>
        <CampoForm
          label="Centro de custo"
          htmlFor="costCenterId"
          helper={opcoes.centros.length === 0 ? "Cadastre no BPO os centros de custo da empresa." : undefined}
          dica="Os centros de custo do BPO da empresa. A contabilização e o resumo da folha saem por centro."
        >
          <Select id="costCenterId" name="costCenterId" defaultValue={v.costCenterId} disabled={opcoes.centros.length === 0}>
            <option value="">Sem centro de custo</option>
            {opcoes.centros.map((c) => (
              <option key={c.id} value={c.id}>
                {c.rotulo}
              </option>
            ))}
          </Select>
        </CampoForm>
        {(v.matricula || geraMatricula(categoria)) && (
          <ValorComTrocar
            rotulo="Matrícula no eSocial"
            name="matricula"
            valor={v.matricula || deduzidos.matricula}
            origem={v.matricula ? "do contrato" : "gerada em sequência"}
            dica="A mesma do evento de início (S-2200 ou S-2300)."
          >
            <CampoForm label="Matrícula no eSocial" htmlFor="matricula">
              <Input id="matricula" name="matricula" maxLength={30} defaultValue={v.matricula || deduzidos.matricula} />
            </CampoForm>
          </ValorComTrocar>
        )}
      </section>

      {/* 3. Adicionais e saúde */}
      <section data-etapa={2} hidden={etapa !== 2} className="flex flex-col gap-6 pt-3">
        <div className="flex flex-col gap-3">
          <span className="c41-rotulo">Adicionais</span>
          <div className={GRADE}>
            <CampoForm label="Insalubridade" htmlFor="insalubridade">
              <Select id="insalubridade" name="insalubridade" defaultValue={v.insalubridade}>
                <option value="NENHUM">Não tem</option>
                <option value="MINIMO">Grau mínimo (10%)</option>
                <option value="MEDIO">Grau médio (20%)</option>
                <option value="MAXIMO">Grau máximo (40%)</option>
              </Select>
            </CampoForm>
            <div className="flex flex-col justify-end gap-2">
              <Checkbox id="periculosidade" name="periculosidade" label="Periculosidade (30% do salário)" defaultChecked={v.periculosidade} />
              <Checkbox id="contribuicaoSindical" name="contribuicaoSindical" label="Autorizou a contribuição sindical" helper="Desconta um dia no mês da convenção." defaultChecked={v.contribuicaoSindical} />
            </div>
          </div>
        </div>
        <div className="flex flex-col gap-3">
          <span className="c41-rotulo">Saúde e segurança</span>
          <div className={GRADE}>
            <CampoForm
              label="Ambiente de trabalho"
              htmlFor="ambienteId"
              helper={opcoes.ambientes.length === 0 ? "Cadastre os ambientes do LTCAT em DP › Configuração da empresa." : undefined}
              dica="O S-2240 do colaborador sai deste ambiente."
            >
              <Select id="ambienteId" name="ambienteId" defaultValue={v.ambienteId} disabled={opcoes.ambientes.length === 0}>
                <option value="">Sem ambiente</option>
                {opcoes.ambientes.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.rotulo}
                  </option>
                ))}
              </Select>
            </CampoForm>
            <CampoForm label="Exposição a agente nocivo" htmlFor="grauExposicao" dica="Conforme o LTCAT do ambiente. Com exposição, a empresa paga o adicional da aposentadoria especial e o grau vai no S-1200.">
              <Select id="grauExposicao" name="grauExposicao" defaultValue={v.grauExposicao}>
                {Object.entries(GRAUS_DE_EXPOSICAO).map(([k, t]) => (
                  <option key={k} value={k}>
                    {t}
                  </option>
                ))}
              </Select>
            </CampoForm>
          </div>
        </div>
        <div className="flex flex-col gap-3">
          <span className="c41-rotulo">Vale-transporte</span>
          <div className={GRADE}>
            <Checkbox id="valeTransporte" name="valeTransporte" label="Vale-transporte (desconta 6% do salário)" checked={vale} onChange={(e) => setVale(e.target.checked)} />
            {vale && (
              <CampoForm label="Custo diário do vale-transporte" htmlFor="vtCustoDiario" dica="As tarifas de ida e volta somadas. O desconto de 6% fica limitado a este custo × os dias úteis trabalhados.">
                <CampoComMascara id="vtCustoDiario" name="vtCustoDiario" mascara="dinheiro" placeholder="0,00" defaultValue={v.vtCustoDiario} />
              </CampoForm>
            )}
          </div>
        </div>
      </section>

      {/* 4. Dependentes e pagamento */}
      <section data-etapa={3} hidden={etapa !== 3} className="flex flex-col gap-6 pt-3">
        <DependentesDoContrato salvos={{ dependentesIrrf: v.dependentesIrrf, filhosSalarioFamilia: v.filhosSalarioFamilia }} lista={deduzidos.dependentes} temContrato={dados.temContrato} href={dados.hrefDosDependentes} />
        <div className="flex flex-col gap-2">
          <span className="c41-rotulo">Conta para o pagamento</span>
          <p className="text-body text-fg">
            {leitura.conta ?? <span className="text-fg-muted">Sem conta na ficha</span>}
            <Link href={dados.hrefDaFicha} className="ml-2 text-helper font-medium text-brand hover:underline">
              Editar na ficha
            </Link>
          </p>
        </div>
        <div className="flex flex-col gap-2">
          <span className="c41-rotulo">Dados da pessoa para o eSocial</span>
          <dl className="grid gap-x-5 gap-y-2 sm:grid-cols-2">
            {leitura.pessoais.map((d) => (
              <div key={d.rotulo} className="flex flex-col">
                <dt className="text-helper text-fg-muted">{d.rotulo}</dt>
                <dd className="text-body text-fg">{d.valor}</dd>
              </div>
            ))}
          </dl>
          <Link href={dados.hrefDaFicha} className="text-helper font-medium text-brand hover:underline">
            Editar na ficha
          </Link>
        </div>
        <BlocoRecolhivel titulo="Rubricas fixas" resumo={resumoDasFixas(dados.fixas.nomes)}>
          <RubricasFixasDoContrato rubricas={dados.fixas.rubricas} mesPadrao={dados.fixas.mesPadrao} iniciais={dados.fixas.iniciais} />
        </BlocoRecolhivel>
      </section>

      {/* 5. eSocial e observações */}
      <section data-etapa={4} hidden={etapa !== 4} className="flex flex-col gap-6 pt-3">
        <div className={GRADE}>
          {tipoContratoTrocado ? (
            <CampoForm label="Tipo de contrato" htmlFor="esocial_tipoContrato">
              <Select id="esocial_tipoContrato" name="esocial_tipoContrato" value={tipoContratoEscolhido} onChange={(e) => setTipoContratoEscolhido(e.target.value)}>
                {TIPOS_DE_CONTRATO.map(([k, r]) => (
                  <option key={k} value={k}>
                    {r}
                  </option>
                ))}
              </Select>
              <Button type="button" variant="linkMuted" className="mt-1 text-helper" onClick={() => setTipoContratoTrocado(false)}>
                Usar o da categoria
              </Button>
            </CampoForm>
          ) : (
            <CampoForm label="Tipo de contrato" htmlFor="tipo-de-contrato">
              <div id="tipo-de-contrato" className="flex min-h-9 flex-wrap items-center gap-x-2">
                <input type="hidden" name="esocial_tipoContrato" value={tipoContrato} />
                <span className="text-input text-fg">{TIPOS_DE_CONTRATO.find(([k]) => k === tipoContrato)?.[1]}</span>
                <span className="text-helper text-fg-muted">pela categoria</span>
                <Button
                  type="button"
                  variant="link"
                  className="text-helper"
                  onClick={() => {
                    setTipoContratoEscolhido(tipoContrato);
                    setTipoContratoTrocado(true);
                  }}
                >
                  trocar
                </Button>
              </div>
            </CampoForm>
          )}
          {pedeTermino(tipoContrato) && (
            <CampoForm label="Término do contrato" htmlFor="esocial_dataTermino" dica="O contrato de experiência sai daqui, com o termo de prorrogação.">
              <CampoData id="esocial_dataTermino" name="esocial_dataTermino" defaultValue={v.dataTermino} />
            </CampoForm>
          )}
          <MunicipioPeloCep cep={deduzidos.cep} salvo={v.codigoMunicipio} />
        </div>

        {categoria === "901" && (
          <div className="flex flex-col gap-3">
            <span className="c41-rotulo">Estágio</span>
            <div className={GRADE}>
              <CampoForm label="Natureza" htmlFor="esocial_estagioNatureza">
                <Select id="esocial_estagioNatureza" name="esocial_estagioNatureza" defaultValue={v.estagio.Natureza}>
                  <option value="">Não informada</option>
                  {NATUREZAS_DE_ESTAGIO.map(([k, r]) => (
                    <option key={k} value={k}>
                      {r}
                    </option>
                  ))}
                </Select>
              </CampoForm>
              <CampoForm label="Nível" htmlFor="esocial_estagioNivel">
                <Select id="esocial_estagioNivel" name="esocial_estagioNivel" defaultValue={v.estagio.Nivel}>
                  <option value="">Não informado</option>
                  {NIVEIS_DE_ESTAGIO.map(([k, r]) => (
                    <option key={k} value={k}>
                      {r}
                    </option>
                  ))}
                </Select>
              </CampoForm>
              <CampoForm label="Área de atuação" htmlFor="esocial_estagioArea">
                <Input id="esocial_estagioArea" name="esocial_estagioArea" maxLength={100} defaultValue={v.estagio.Area} />
              </CampoForm>
              <CampoForm label="Previsão de término" htmlFor="esocial_estagioPrevisaoTermino">
                <CampoData id="esocial_estagioPrevisaoTermino" name="esocial_estagioPrevisaoTermino" defaultValue={v.estagio.PrevisaoTermino} />
              </CampoForm>
              <CampoForm label="CNPJ da instituição de ensino" htmlFor="esocial_estagioCnpjInstituicao">
                <CampoComMascara id="esocial_estagioCnpjInstituicao" name="esocial_estagioCnpjInstituicao" mascara="cnpj" defaultValue={v.estagio.CnpjInstituicao} />
              </CampoForm>
              <CampoForm label="CNPJ do agente de integração" htmlFor="esocial_estagioCnpjAgente" dica="CIEE, IEL…, quando houver.">
                <CampoComMascara id="esocial_estagioCnpjAgente" name="esocial_estagioCnpjAgente" mascara="cnpj" defaultValue={v.estagio.CnpjAgente} />
              </CampoForm>
              <CampoForm label="CPF do supervisor" htmlFor="esocial_estagioCpfSupervisor">
                <CampoComMascara id="esocial_estagioCpfSupervisor" name="esocial_estagioCpfSupervisor" mascara="cpf" defaultValue={v.estagio.CpfSupervisor} />
              </CampoForm>
              <CampoForm label="Apólice do seguro" htmlFor="esocial_estagioApolice">
                <Input id="esocial_estagioApolice" name="esocial_estagioApolice" maxLength={30} defaultValue={v.estagio.Apolice} />
              </CampoForm>
            </div>
          </div>
        )}

        <BlocoRecolhivel titulo="Avançado" resumo={[v.cbo ? `CBO ${v.cbo}` : "CBO do cargo", previdencia ? "com previdência" : "sem previdência"].join(" · ")}>
          <div className={`${GRADE} pt-1`}>
            <CampoForm label="Remuneração variável" htmlFor="esocial_remuneracaoVariavel" dica="Comissão, prêmio, produtividade… Vai na descrição do salário variável do S-2200/S-2206.">
              <Input id="esocial_remuneracaoVariavel" name="esocial_remuneracaoVariavel" maxLength={999} placeholder="Comissão de 3% sobre as vendas" defaultValue={v.remuneracaoVariavel} />
            </CampoForm>
            <CampoForm label="CBO" htmlFor="esocial_cbo" dica="Em branco, vale o CBO do cargo escolhido.">
              <CampoComMascara id="esocial_cbo" name="esocial_cbo" mascara="cbo" defaultValue={v.cbo} />
            </CampoForm>
            <CampoForm label="Função" htmlFor="funcaoId" dica="Vai no S-2200 com o CBO da função.">
              <Select id="funcaoId" name="funcaoId" defaultValue={v.funcaoId}>
                <option value="">Sem função</option>
                {opcoes.funcoes.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.rotulo}
                  </option>
                ))}
              </Select>
            </CampoForm>
            <CampoForm label="Previdência complementar (por mês)" htmlFor="previdenciaComplementar" dica="A contribuição do empregado ao PGBL ou fundo de pensão: desconta na folha e deduz da base do IRRF.">
              <CampoComMascara id="previdenciaComplementar" name="previdenciaComplementar" mascara="dinheiro" placeholder="0,00" value={previdencia} onChange={setPrevidencia} />
            </CampoForm>
            {(previdencia.trim() !== "" || v.previdenciaCnpj !== "") && (
              <CampoForm label="CNPJ da entidade de previdência" htmlFor="previdenciaCnpj" dica="Vai no S-1210 com o valor deduzido do IRRF.">
                <CampoComMascara id="previdenciaCnpj" name="previdenciaCnpj" mascara="cnpj" defaultValue={v.previdenciaCnpj} />
              </CampoForm>
            )}
            {horario ? (
              <CampoForm label="Jornada do eSocial" htmlFor="jornada-do-horario" className="sm:col-span-2">
                <p id="jornada-do-horario" className="flex min-h-9 flex-wrap items-center gap-x-2 text-input text-fg">
                  {TIPOS_DE_JORNADA.find(([k]) => k === horario.tipoJornada)?.[1] ?? horario.tipoJornada} · {horario.descricao}
                  <span className="text-helper text-fg-muted">do horário {horario.nome}</span>
                </p>
              </CampoForm>
            ) : (
              <>
                <CampoForm label="Tipo de jornada" htmlFor="esocial_tipoJornada">
                  <Select id="esocial_tipoJornada" name="esocial_tipoJornada" defaultValue={v.tipoJornada}>
                    <option value="">Não informado</option>
                    {TIPOS_DE_JORNADA.map(([k, r]) => (
                      <option key={k} value={k}>
                        {r}
                      </option>
                    ))}
                  </Select>
                </CampoForm>
                <CampoForm label="Jornada por extenso" htmlFor="esocial_descricaoJornada">
                  <Input id="esocial_descricaoJornada" name="esocial_descricaoJornada" maxLength={999} placeholder="Segunda a sexta, 08:00 às 17:48" defaultValue={v.descricaoJornada} />
                </CampoForm>
              </>
            )}
          </div>
        </BlocoRecolhivel>

        <CampoForm label="Observações" htmlFor="observacoes">
          <Textarea id="observacoes" name="observacoes" rows={2} defaultValue={v.observacoes} />
        </CampoForm>
      </section>

      <FormFooter
        fixo="modal"
        pending={enviando}
        submitLabel={rotulo}
        onCancel={fechar}
        secundaria={ultima ? undefined : { rotulo: `Próxima: ${ETAPAS[etapa + 1]}`, onClick: () => setEtapa(etapa + 1) }}
        erro={estado && !estado.ok ? estado.texto : undefined}
      />
    </form>
  );
}

/**
 * Os dependentes do contrato contam sozinhos pela lista do DP (K2, D1): "2 no
 * IRRF · 1 no salário-família · Ver dependentes". O contrato antigo com outro
 * número digitado abre com o campo, para não mudar a folha sem querer; "Usar a
 * contagem da lista" volta ao automático.
 */
function DependentesDoContrato({
  salvos,
  lista,
  temContrato,
  href,
}: {
  salvos: { dependentesIrrf: number; filhosSalarioFamilia: number };
  lista: { dependentesIrrf: number; filhosSalarioFamilia: number };
  temContrato: boolean;
  href: string;
}) {
  const diferente = temContrato && (salvos.dependentesIrrf !== lista.dependentesIrrf || salvos.filhosSalarioFamilia !== lista.filhosSalarioFamilia);
  const [trocando, setTrocando] = useState(diferente);
  if (trocando) {
    return (
      <div className="flex flex-col gap-2">
        <span className="c41-rotulo">Dependentes</span>
        <div className={GRADE}>
          <CampoForm label="Dependentes para o IRRF" htmlFor="dependentesIrrf">
            <CampoComMascara id="dependentesIrrf" name="dependentesIrrf" mascara="inteiro" maxDigitos={2} defaultValue={String(temContrato ? salvos.dependentesIrrf : lista.dependentesIrrf)} />
          </CampoForm>
          <CampoForm label="Filhos para o salário-família" htmlFor="filhosSalarioFamilia" dica="Até 14 anos, ou inválidos.">
            <CampoComMascara id="filhosSalarioFamilia" name="filhosSalarioFamilia" mascara="inteiro" maxDigitos={2} defaultValue={String(temContrato ? salvos.filhosSalarioFamilia : lista.filhosSalarioFamilia)} />
          </CampoForm>
        </div>
        <p className="text-helper text-fg-muted">
          Na lista de dependentes em dia: {resumoDosDependentes(lista)}.{" "}
          <Button type="button" variant="link" className="text-helper" onClick={() => setTrocando(false)}>
            Usar a contagem da lista
          </Button>
        </p>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <span className="c41-rotulo">Dependentes</span>
      <p className="flex flex-wrap items-center gap-x-2 text-body text-fg">
        <input type="hidden" name="dependentesIrrf" value={lista.dependentesIrrf} />
        <input type="hidden" name="filhosSalarioFamilia" value={lista.filhosSalarioFamilia} />
        {resumoDosDependentes(lista)}
        <span className="text-helper text-fg-muted">da lista de dependentes em dia</span>
        <Link href={href} className="text-helper font-medium text-brand hover:underline">
          Ver dependentes
        </Link>
        <Button type="button" variant="link" className="text-helper" onClick={() => setTrocando(true)}>
          trocar
        </Button>
      </p>
    </div>
  );
}

/**
 * O município do eSocial pelo CEP da ficha (K2, X6): o código do IBGE vem do
 * ViaCEP, a mesma fonte do cadastro da pessoa, com o "trocar". O código gravado
 * que não bate com o CEP abre o campo, para a pessoa conferir.
 */
function MunicipioPeloCep({ cep, salvo }: { cep: string | null; salvo: string }) {
  const digitos = (cep ?? "").replace(/\D/g, "");
  const [achado, setAchado] = useState<{ codigo: string; nome: string } | null>(null);
  const [buscando, setBuscando] = useState(digitos.length === 8);
  useEffect(() => {
    if (digitos.length !== 8) return;
    let cancelado = false;
    fetch(`https://viacep.com.br/ws/${digitos}/json/`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { ibge?: string; localidade?: string; uf?: string; erro?: boolean } | null) => {
        if (cancelado) return;
        if (d && !d.erro && d.ibge) setAchado({ codigo: d.ibge, nome: `${d.localidade ?? ""}/${d.uf ?? ""}` });
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelado) setBuscando(false);
      });
    return () => {
      cancelado = true;
    };
  }, [digitos]);

  const campo = (
    <CampoForm label="Município (código do IBGE)" htmlFor="esocial_codigoMunicipio" dica="7 dígitos (4106902 é Curitiba).">
      <CampoComMascara id="esocial_codigoMunicipio" name="esocial_codigoMunicipio" mascara="digitos" maxDigitos={7} defaultValue={salvo || achado?.codigo || ""} />
    </CampoForm>
  );
  if (buscando) {
    return (
      <ValorComTrocar key="buscando" rotulo="Município" name="esocial_codigoMunicipio" valor={salvo} vazio="Buscando pelo CEP da ficha…">
        {campo}
      </ValorComTrocar>
    );
  }
  if (achado) {
    return (
      <ValorComTrocar
        key={`cep-${achado.codigo}`}
        rotulo="Município"
        name="esocial_codigoMunicipio"
        valor={achado.codigo}
        texto={`${achado.nome} (${achado.codigo})`}
        origem="pelo CEP da ficha"
        trocadoDeInicio={!!salvo && salvo !== achado.codigo}
      >
        {campo}
      </ValorComTrocar>
    );
  }
  return (
    <ValorComTrocar key="sem-cep" rotulo="Município" name="esocial_codigoMunicipio" valor={salvo} origem={salvo ? "do contrato" : undefined} dica={digitos ? undefined : "Sem CEP na ficha da pessoa: informe o código."}>
      {campo}
    </ValorComTrocar>
  );
}
