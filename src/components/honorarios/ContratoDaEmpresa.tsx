"use client";

import { useId, useState, useTransition } from "react";
import { CalendarClock, FileSignature, History, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { CampoData } from "@/components/ui/CampoData";
import { CampoForm } from "@/components/ui/CampoForm";
import { CampoNumero } from "@/components/ui/CampoNumero";
import { Checkbox } from "@/components/ui/Checkbox";
import { EmptyState } from "@/components/ui/EmptyState";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { FieldGrid } from "@/components/ui/FieldGrid";
import { FormFooter } from "@/components/ui/FormFooter";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Select } from "@/components/ui/Select";
import { Selo } from "@/components/ui/Selo";
import { Textarea } from "@/components/ui/Textarea";
import { Aviso } from "@/components/ui/Aviso";
import { useToast } from "@/components/ui/Toast";
import { useConfirm } from "@/components/ui/useConfirm";
import { dataCurta, dataHora, moeda } from "@/lib/honorarios/rotulos";
import { formatarNumero } from "@/lib/format";
import {
  INDICES,
  MESES,
  MOTIVOS_A_MAO,
  nomeDoMes,
  ROTULO_INDICE,
  ROTULO_MOTIVO,
  ROTULO_SERVICO,
  SERVICOS_DO_CONTRATO,
  type IndiceDoReajuste,
  type MotivoDaVigencia,
  type ServicoDoContrato,
  type Vigencia,
} from "@/lib/honorarios/contrato/regras";
import { lerValor } from "./DialogosDoHonorario";
import { registrarValorDoHonorario, salvarContratoDoHonorario, tirarValorDoHonorario } from "@/app/(app)/honorarios/empresa/actions";

// A tela do contrato do honorário da empresa (06/12/2026, MEL-1149, alternativa A
// do ponto 19): o contrato (valor vigente, data-base, índice, vencimento, 13º e
// serviços) e o histórico do valor, lado a lado. O valor do contrato vence o
// informado à mão e o lido da pasta; o Acessórias recebe pelo "Atualizar" da
// tela Honorários enquanto for usado.

export type ContratoNaTelaDaEmpresa = {
  mesDataBase: number;
  indice: IndiceDoReajuste;
  diaVencimento: number | null;
  decimoTerceiro: boolean;
  servicos: ServicoDoContrato[];
  funcionariosInclusos: number | null;
  adicionalFuncionario: number | null;
  inicioEm: string | null;
  observacao: string | null;
  atualizadoPor: string;
  updatedAt: Date;
  vigencias: Vigencia[];
  atual: Vigencia | null;
  proxima: Vigencia | null;
};

/** O que a auditoria já sabe, para começar o cadastro sem digitar de novo. */
export type SugestaoDoContrato = { valor: number | null; desde: string | null; origem: string | null };

type Props = {
  companyId: string;
  contrato: ContratoNaTelaDaEmpresa | null;
  sugestao: SugestaoDoContrato;
  podeAgir: boolean;
  hoje: string;
  /** A linha da empresa na tela Honorários, onde fica o "Atualizar no Acessórias". */
  hrefDoAcessorias: string;
};

const paraCampo = (v: number | null) => (v === null ? "" : v.toFixed(2).replace(".", ","));
const inteiroOuNull = (s: string) => (s.trim() === "" ? null : Number.parseInt(s, 10));

export function ContratoDaEmpresa({ companyId, contrato, sugestao, podeAgir, hoje, hrefDoAcessorias }: Props) {
  const [editando, setEditando] = useState(false);
  const [registrando, setRegistrando] = useState(false);

  if (!contrato) {
    return (
      <>
        <Card>
          <EmptyState
            icon={<FileSignature />}
            title="Sem contrato do honorário"
            description={
              sugestao.valor !== null
                ? `Hoje vale o valor da auditoria (${moeda(sugestao.valor)}). Cadastre o contrato para o honorário passar a ser do Connect, com data-base, índice e histórico.`
                : "Cadastre o contrato para o honorário passar a ser do Connect, com data-base, índice e histórico."
            }
            action={
              podeAgir ? (
                <Button onClick={() => setEditando(true)}>
                  <Plus size={16} aria-hidden />
                  Cadastrar contrato
                </Button>
              ) : undefined
            }
          />
        </Card>
        {editando && <JanelaDoContrato companyId={companyId} contrato={null} sugestao={sugestao} hoje={hoje} aoFechar={() => setEditando(false)} />}
      </>
    );
  }

  const servicos = contrato.servicos.map((s) => ROTULO_SERVICO[s]);
  const detalhes: [string, string][] = [
    ["Vencimento", contrato.diaVencimento ? `dia ${contrato.diaVencimento}` : "não informado"],
    ["13º honorário", contrato.decimoTerceiro ? "sim" : "não"],
    ["Serviços inclusos", servicos.length ? servicos.join(", ") : "não informados"],
    [
      "Pessoas na folha",
      contrato.funcionariosInclusos === null
        ? "não informado"
        : `até ${contrato.funcionariosInclusos}${contrato.adicionalFuncionario ? ` · acima disso, ${moeda(contrato.adicionalFuncionario)} por pessoa` : ""}`,
    ],
    ["Início da prestação", contrato.inicioEm ? dataCurta(contrato.inicioEm) : "não informado"],
  ];

  return (
    <>
      {contrato.proxima && (
        <Aviso tom="info">
          A partir de {dataCurta(contrato.proxima.desde)} o honorário passa a {moeda(contrato.proxima.valor)} ({ROTULO_MOTIVO[contrato.proxima.motivo].toLowerCase()}).
        </Aviso>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card as="section" aria-labelledby={`${companyId}-contrato`} className="space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id={`${companyId}-contrato`} className="text-section font-semibold text-fg">
              Contrato do honorário
            </h2>
            {podeAgir && (
              <Button variant="secondary" size="sm" onClick={() => setEditando(true)}>
                Editar contrato
              </Button>
            )}
          </div>
          <FaixaDeTotais
            compacta
            itens={[
              {
                rotulo: "Valor vigente",
                valor: moeda(contrato.atual?.valor ?? null),
                detalhe: contrato.atual ? `desde ${dataCurta(contrato.atual.desde)}` : "nenhum valor começou ainda",
              },
              { rotulo: "Data-base", valor: nomeDoMes(contrato.mesDataBase), icone: <CalendarClock /> },
              { rotulo: "Índice", valor: ROTULO_INDICE[contrato.indice] },
            ]}
          />
          <dl className="grid gap-x-4 gap-y-2 text-label sm:grid-cols-[auto_1fr]">
            {detalhes.map(([rotulo, valor]) => (
              <div key={rotulo} className="contents">
                <dt className="text-fg-muted">{rotulo}</dt>
                <dd className="text-fg">{valor}</dd>
              </div>
            ))}
          </dl>
          {contrato.observacao && <p className="text-label text-fg-secondary">{contrato.observacao}</p>}
          <p className="text-micro text-fg-muted">
            Gravado por {contrato.atualizadoPor} em {dataHora(contrato.updatedAt)}
          </p>
        </Card>

        <Card as="section" aria-labelledby={`${companyId}-historico`} className="space-y-3 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id={`${companyId}-historico`} className="text-section font-semibold text-fg">
              Histórico do valor
            </h2>
            {podeAgir && (
              <Button variant="secondary" size="sm" onClick={() => setRegistrando(true)}>
                <Plus size={14} aria-hidden />
                Registrar valor
              </Button>
            )}
          </div>
          <HistoricoDoValor contrato={contrato} podeAgir={podeAgir} />
        </Card>
      </div>

      {/* As duas saídas do desenho da alternativa A: o reajuste do ano (o da
          data-base desta empresa) e o envio ao Acessórias, que continua na
          tela Honorários enquanto ele for usado. */}
      <div className="flex flex-wrap items-center gap-2">
        <Button href={`/honorarios/reajuste?mes=${contrato.mesDataBase}`}>Reajuste do ano…</Button>
        <Button href={hrefDoAcessorias} variant="secondary">
          Atualizar no Acessórias
        </Button>
      </div>

      {editando && <JanelaDoContrato companyId={companyId} contrato={contrato} sugestao={sugestao} hoje={hoje} aoFechar={() => setEditando(false)} />}
      {registrando && <JanelaDoValor companyId={companyId} atual={contrato.atual} hoje={hoje} aoFechar={() => setRegistrando(false)} />}
    </>
  );
}

function HistoricoDoValor({ contrato, podeAgir }: { contrato: ContratoNaTelaDaEmpresa; podeAgir: boolean }) {
  const toast = useToast();
  const { dialog, requestConfirm } = useConfirm();
  const podeTirar = podeAgir && contrato.vigencias.length > 1;

  if (contrato.vigencias.length === 0) {
    return <EmptyState icon={<History />} title="Nenhum valor registrado" description="Registre o valor do contrato para ele passar a valer." />;
  }

  return (
    <>
      <ul className="divide-y divide-border-soft">
        {contrato.vigencias.map((v) => {
          const vigente = contrato.atual?.id === v.id;
          // Tudo o que começa depois do valor vigente ainda não começou.
          const futura = !vigente && v.desde > (contrato.atual?.desde ?? "");
          const reajuste = v.motivo === "reajuste" && v.percentual !== null ? ` de ${formatarNumero(v.percentual, 2)}%${v.indice ? ` (${ROTULO_INDICE[v.indice]})` : ""}` : "";
          return (
            <li key={v.id} className="flex items-start gap-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2">
                  <span className="text-ui font-semibold text-fg tabular-nums">{moeda(v.valor)}</span>
                  {vigente && <Selo tom="sucesso">vigente</Selo>}
                  {futura && <Selo tom="marca">a partir de {dataCurta(v.desde)}</Selo>}
                </p>
                <p className="text-micro text-fg-muted">
                  {dataCurta(v.desde)} · {ROTULO_MOTIVO[v.motivo]}
                  {reajuste} · {v.registradoPor}
                </p>
                {v.documento && (
                  <p className="truncate text-micro text-fg-muted" title={v.documento}>
                    {v.documento}
                  </p>
                )}
                {v.observacao && <p className="text-micro text-fg-secondary">{v.observacao}</p>}
              </div>
              {podeTirar && (
                <IconButton
                  size="sm"
                  title={`Tirar o valor de ${dataCurta(v.desde)}`}
                  onClick={() =>
                    requestConfirm(
                      {
                        title: "Tirar este valor do histórico?",
                        description: `${moeda(v.valor)} desde ${dataCurta(v.desde)}. Use quando foi registrado por engano; para corrigir, registre o valor certo na mesma data.`,
                        confirmLabel: "Tirar",
                        destructive: true,
                      },
                      async () => {
                        const r = await tirarValorDoHonorario(v.id);
                        if (!r.ok) return { error: r.erro };
                        toast.success(r.mensagem ?? "Valor tirado.");
                      },
                    )
                  }
                >
                  <Trash2 size={14} aria-hidden />
                </IconButton>
              )}
            </li>
          );
        })}
      </ul>
      {dialog}
    </>
  );
}

/** Cadastrar ou editar o contrato. No cadastro, o primeiro valor vem junto. */
function JanelaDoContrato({
  companyId,
  contrato,
  sugestao,
  hoje,
  aoFechar,
}: {
  companyId: string;
  contrato: ContratoNaTelaDaEmpresa | null;
  sugestao: SugestaoDoContrato;
  hoje: string;
  aoFechar: () => void;
}) {
  const toast = useToast();
  const id = useId();
  const novo = !contrato;
  const [mes, setMes] = useState(String(contrato?.mesDataBase ?? Number((sugestao.desde ?? hoje).slice(5, 7))));
  const [indice, setIndice] = useState<IndiceDoReajuste>(contrato?.indice ?? "IPCA");
  const [dia, setDia] = useState(contrato?.diaVencimento ? String(contrato.diaVencimento) : "");
  const [decimo, setDecimo] = useState(contrato?.decimoTerceiro ?? false);
  const [servicos, setServicos] = useState<ServicoDoContrato[]>(contrato?.servicos ?? []);
  const [inclusos, setInclusos] = useState(contrato?.funcionariosInclusos === null || contrato?.funcionariosInclusos === undefined ? "" : String(contrato.funcionariosInclusos));
  const [adicional, setAdicional] = useState(paraCampo(contrato?.adicionalFuncionario ?? null));
  const [inicio, setInicio] = useState(contrato?.inicioEm ?? "");
  const [observacao, setObservacao] = useState(contrato?.observacao ?? "");
  const [valorTexto, setValorTexto] = useState(paraCampo(sugestao.valor));
  const [desde, setDesde] = useState(sugestao.desde ?? hoje);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, iniciar] = useTransition();

  const valor = lerValor(valorTexto);
  const adicionalLido = adicional.trim() === "" ? null : lerValor(adicional);
  const invalido = (novo && (valor === null || !desde)) || (adicional.trim() !== "" && adicionalLido === null);

  function alternarServico(s: ServicoDoContrato) {
    setServicos((l) => (l.includes(s) ? l.filter((x) => x !== s) : [...l, s]));
  }

  function salvar(ev: React.FormEvent) {
    ev.preventDefault();
    if (invalido) return;
    setErro(null);
    iniciar(async () => {
      const r = await salvarContratoDoHonorario({
        companyId,
        mesDataBase: Number(mes),
        indice,
        diaVencimento: inteiroOuNull(dia),
        decimoTerceiro: decimo,
        servicos,
        funcionariosInclusos: inteiroOuNull(inclusos),
        adicionalFuncionario: adicionalLido,
        inicioEm: inicio || null,
        observacao: observacao.trim() || null,
        valorInicial: novo && valor !== null ? { valor, desde } : null,
      });
      if (!r.ok) return setErro(r.erro);
      toast.success(r.mensagem ?? "Contrato gravado.");
      aoFechar();
    });
  }

  return (
    <Modal open onClose={aoFechar} title={novo ? "Cadastrar contrato do honorário" : "Editar contrato do honorário"} maxWidth="max-w-2xl">
      <form onSubmit={salvar} className="space-y-4">
        {novo && (
          <FieldGrid>
            <CampoForm label="Honorário mensal (R$)" htmlFor={`${id}-valor`} required helper={sugestao.origem ? `Sugestão: ${sugestao.origem}.` : "Sem o adicional por pessoa."}>
              <Input
                id={`${id}-valor`}
                inputMode="decimal"
                placeholder="1.412,00"
                value={valorTexto}
                onChange={(ev) => setValorTexto(ev.target.value)}
                error={valorTexto.trim() !== "" && valor === null}
                autoFocus
              />
            </CampoForm>
            <CampoForm label="Vale desde" htmlFor={`${id}-desde`} required>
              <CampoData id={`${id}-desde`} value={desde} onChange={setDesde} required />
            </CampoForm>
          </FieldGrid>
        )}
        <FieldGrid>
          <CampoForm label="Data-base (mês do reajuste)" htmlFor={`${id}-mes`} required>
            <Select id={`${id}-mes`} value={mes} onChange={(ev) => setMes(ev.target.value)}>
              {MESES.map((m, i) => (
                <option key={m} value={String(i + 1)}>
                  {m}
                </option>
              ))}
            </Select>
          </CampoForm>
          <CampoForm label="Índice do reajuste" htmlFor={`${id}-indice`} required>
            <Select id={`${id}-indice`} value={indice} onChange={(ev) => setIndice(ev.target.value as IndiceDoReajuste)}>
              {INDICES.map((i) => (
                <option key={i} value={i}>
                  {ROTULO_INDICE[i]}
                </option>
              ))}
            </Select>
          </CampoForm>
        </FieldGrid>
        <FieldGrid>
          <CampoForm label="Dia do vencimento" htmlFor={`${id}-dia`}>
            <CampoNumero id={`${id}-dia`} min={1} max={31} value={dia} onChange={(ev) => setDia(ev.target.value)} />
          </CampoForm>
          <CampoForm label="Início da prestação" htmlFor={`${id}-inicio`}>
            <CampoData id={`${id}-inicio`} value={inicio} onChange={setInicio} />
          </CampoForm>
        </FieldGrid>
        <Checkbox id={`${id}-decimo`} checked={decimo} onChange={(ev) => setDecimo(ev.target.checked)} label="Cobra o 13º honorário" />
        <fieldset className="space-y-2">
          <legend className="c41-rotulo">Serviços inclusos</legend>
          <div className="grid gap-2 sm:grid-cols-3">
            {SERVICOS_DO_CONTRATO.map((s) => (
              <Checkbox key={s} id={`${id}-servico-${s}`} checked={servicos.includes(s)} onChange={() => alternarServico(s)} label={ROTULO_SERVICO[s]} />
            ))}
          </div>
        </fieldset>
        <FieldGrid>
          <CampoForm label="Pessoas na folha inclusas" htmlFor={`${id}-inclusos`}>
            <CampoNumero id={`${id}-inclusos`} min={0} max={10000} value={inclusos} onChange={(ev) => setInclusos(ev.target.value)} />
          </CampoForm>
          <CampoForm label="Adicional por pessoa acima disso (R$)" htmlFor={`${id}-adicional`}>
            <Input
              id={`${id}-adicional`}
              inputMode="decimal"
              value={adicional}
              onChange={(ev) => setAdicional(ev.target.value)}
              error={adicional.trim() !== "" && adicionalLido === null}
            />
          </CampoForm>
        </FieldGrid>
        <CampoForm label="Observação" htmlFor={`${id}-obs`}>
          <Textarea id={`${id}-obs`} rows={2} maxLength={500} value={observacao} onChange={(ev) => setObservacao(ev.target.value)} />
        </CampoForm>
        <FormFooter
          fixo="modal"
          pending={salvando}
          submitLabel={novo ? "Cadastrar contrato" : "Salvar contrato"}
          onCancel={aoFechar}
          erro={erro}
          submitDisabled={invalido}
        />
      </form>
    </Modal>
  );
}

/** Registrar um valor a partir de uma data: contrato, aditivo ou correção. */
function JanelaDoValor({ companyId, atual, hoje, aoFechar }: { companyId: string; atual: Vigencia | null; hoje: string; aoFechar: () => void }) {
  const toast = useToast();
  const id = useId();
  const [valorTexto, setValorTexto] = useState("");
  const [desde, setDesde] = useState(hoje);
  const [motivo, setMotivo] = useState<MotivoDaVigencia>("aditivo");
  const [documento, setDocumento] = useState("");
  const [observacao, setObservacao] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, iniciar] = useTransition();
  const valor = lerValor(valorTexto);

  function salvar(ev: React.FormEvent) {
    ev.preventDefault();
    if (valor === null || !desde) return;
    setErro(null);
    iniciar(async () => {
      const r = await registrarValorDoHonorario({ companyId, valor, desde, motivo, documento: documento.trim() || null, observacao: observacao.trim() || null });
      if (!r.ok) return setErro(r.erro);
      toast.success(r.mensagem ?? "Valor registrado.");
      aoFechar();
    });
  }

  return (
    <Modal open onClose={aoFechar} title="Registrar valor do honorário" maxWidth="max-w-lg">
      <form onSubmit={salvar} className="space-y-4">
        <FieldGrid>
          <CampoForm
            label="Honorário mensal (R$)"
            htmlFor={`${id}-valor`}
            required
            helper={atual ? `Hoje: ${moeda(atual.valor)}.` : undefined}
          >
            <Input
              id={`${id}-valor`}
              inputMode="decimal"
              placeholder="1.412,00"
              value={valorTexto}
              onChange={(ev) => setValorTexto(ev.target.value)}
              error={valorTexto.trim() !== "" && valor === null}
              autoFocus
            />
          </CampoForm>
          <CampoForm label="Vale desde" htmlFor={`${id}-desde`} required helper="Na mesma data de um valor já registrado, corrige esse valor.">
            <CampoData id={`${id}-desde`} value={desde} onChange={setDesde} required />
          </CampoForm>
        </FieldGrid>
        <CampoForm label="Motivo" htmlFor={`${id}-motivo`} required>
          <Select id={`${id}-motivo`} value={motivo} onChange={(ev) => setMotivo(ev.target.value as MotivoDaVigencia)}>
            {MOTIVOS_A_MAO.map((m) => (
              <option key={m} value={m}>
                {ROTULO_MOTIVO[m]}
              </option>
            ))}
          </Select>
        </CampoForm>
        <CampoForm label="Documento" htmlFor={`${id}-doc`} helper="Onde está o contrato ou o aditivo (opcional).">
          <Input id={`${id}-doc`} maxLength={1000} value={documento} onChange={(ev) => setDocumento(ev.target.value)} />
        </CampoForm>
        <CampoForm label="Observação" htmlFor={`${id}-obs`}>
          <Textarea id={`${id}-obs`} rows={2} maxLength={300} value={observacao} onChange={(ev) => setObservacao(ev.target.value)} />
        </CampoForm>
        <FormFooter fixo="modal" pending={salvando} submitLabel="Registrar valor" onCancel={aoFechar} erro={erro} submitDisabled={valor === null || !desde} />
      </form>
    </Modal>
  );
}
