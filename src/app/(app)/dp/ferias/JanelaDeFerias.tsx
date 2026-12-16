"use client";

import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { unstable_rethrow } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { FormFooter } from "@/components/ui/FormFooter";
import { CampoForm } from "@/components/ui/CampoForm";
import { CampoData } from "@/components/ui/CampoData";
import { Checkbox } from "@/components/ui/Checkbox";
import { CampoNumero } from "@/components/ui/CampoNumero";
import { Select } from "@/components/ui/Select";
import { Button } from "@/components/ui/Button";
import { ValorComTrocar } from "@/components/ui/ValorComTrocar";
import { EscolhaComBusca } from "@/components/shared/EscolhaComBusca";
import { useNavegarSemRecarregar } from "@/components/shared/NavegacaoSemRecarregar";
import { useToastSeHouver } from "@/components/ui/Toast";
import { SubtituloComDica } from "@/components/dp2/Secao";
import { chamarComSessao } from "@/lib/auth/sessaoNaAcao";
import type { AcaoDoDp2, EstadoDoDp2 } from "@/components/dp2/Formulario";
import type { Opcao } from "@/components/shared/SearchableSelect";

/** Um valor que o Connect deduz: o automático, o que vale agora (o trocado, se houver) e como se lê. */
export type Deduzido = { automatico: string; valor: string; texto: string };

export type DeduzidosDasFerias = {
  dias: Deduzido & { maximo: number };
  faltas: Deduzido;
  periodo: Deduzido & { opcoes: { value: string; label: string }[] };
  pagamento: Deduzido;
  /** A data do aviso (CLT art. 135): hoje, ou 30 dias antes do início se hoje for antes disso. */
  aviso: Deduzido;
};

const ESPERA_MS = 450;

/**
 * "+ Programar férias" (09/12/2026, MEL-1280, escolhas FER1, FER2 e X16 da
 * página de opções do DP): a janela com quem e quando em cima e o recibo
 * embaixo, que se refaz enquanto se preenche, e "Gravar férias" no rodapé
 * padrão. Era o simulador no alto da tela (um formulário de filtro) e o Gravar
 * dentro do resultado, com a lista das gravadas no fim da página.
 *
 * O recibo é calculado no servidor, como antes: mudar a pessoa, o início, o
 * abono ou um valor trocado leva os campos para o endereço da tela, e o
 * servidor devolve o recibo novo. A janela não remonta, então o que foi
 * digitado fica. O DP escolhe a pessoa, o início e o abono; dias, faltas,
 * período aquisitivo e data do pagamento vêm deduzidos, com o "trocar".
 */
export function JanelaDeFerias({
  acao,
  companyId,
  endereco,
  fecharHref,
  gravadaHref,
  pessoas,
  pessoaId,
  inicio,
  abono,
  maximoDoAbono,
  comDecimo,
  deduzidos,
  podeGravar,
  recibo,
}: {
  acao: AcaoDoDp2;
  companyId: string;
  /** O endereço da janela aberta, sem os campos (`/dp/ferias?empresa=…&programar=1`). */
  endereco: string;
  fecharHref: string;
  /** Para onde ir depois de gravar (a aba das programadas). */
  gravadaHref: string;
  pessoas: Opcao[];
  pessoaId: string;
  inicio: string;
  abono: number;
  maximoDoAbono: number;
  /** Paga a 1ª parcela do 13º junto (Lei 4.749/1965, art. 2º, § 2º; FUN-1276). */
  comDecimo: boolean;
  /** Nulo enquanto falta a pessoa ou o início. */
  deduzidos: DeduzidosDasFerias | null;
  podeGravar: boolean;
  /** O recibo do servidor, ou o aviso do que falta para ele sair. */
  recibo: React.ReactNode;
}) {
  const { ir, pendente } = useNavegarSemRecarregar();
  const formulario = useRef<HTMLFormElement>(null);
  const espera = useRef<ReturnType<typeof setTimeout> | null>(null);
  const avisos = useToastSeHouver();
  const [pessoa, setPessoa] = useState(pessoaId);
  const [dataDeInicio, setDataDeInicio] = useState(inicio);
  const [diasDeAbono, setDiasDeAbono] = useState(String(abono));
  const [decimo, setDecimo] = useState(comDecimo);
  const [estado, enviar, enviando] = useActionState<EstadoDoDp2, FormData>(
    (anterior, dados) =>
      chamarComSessao(() => acao(anterior, dados), {
        renovar: () => fetch("/api/auth/refresh", { method: "POST" }).then((r) => r.ok),
        falha: (texto) => ({ ok: false, texto }),
        repassar: unstable_rethrow,
      }),
    null,
  );

  useEffect(() => {
    if (!estado?.ok) return;
    avisos?.success(estado.texto);
    ir(gravadaHref);
    // Só quando a gravação termina.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [estado]);
  useEffect(() => () => {
    if (espera.current) clearTimeout(espera.current);
  }, []);

  /**
   * Leva os campos para o endereço: o servidor refaz o recibo. `trocados`
   * diz o que vai junto além da pessoa, do início e do abono — trocar a
   * pessoa ou o início deduz tudo de novo; trocar o abono, os dias.
   */
  function atualizar(campos: { pessoa: string; inicio: string; abono: string }, trocados: "todos" | "menos-dias" | "nenhum", adiantar: boolean = decimo) {
    const q = new URLSearchParams(endereco.split("?")[1] ?? "");
    if (campos.pessoa) q.set("pessoa", campos.pessoa);
    if (campos.inicio) q.set("inicio", campos.inicio);
    if (campos.abono && campos.abono !== "0") q.set("abono", campos.abono);
    if (adiantar) q.set("decimo", "1");
    if (trocados !== "nenhum" && formulario.current && deduzidos) {
      const fd = new FormData(formulario.current);
      const pares: [string, string, Deduzido][] = [
        ["faltas", "faltas", deduzidos.faltas],
        ["aquisitivoInicio", "aquisitivo", deduzidos.periodo],
        ["dataPagamento", "pagamento", deduzidos.pagamento],
        ...(trocados === "todos" ? ([["dias", "dias", deduzidos.dias]] as [string, string, Deduzido][]) : []),
      ];
      for (const [campo, param, d] of pares) {
        const v = String(fd.get(campo) ?? "").trim();
        if (v && v !== d.automatico) q.set(param, v);
      }
    }
    if (espera.current) clearTimeout(espera.current);
    espera.current = setTimeout(() => ir(`${endereco.split("?")[0]}?${q.toString()}`, undefined, { substituir: true }), ESPERA_MS);
  }

  const chave = `${pessoaId}|${inicio}`;
  return (
    <Modal open onClose={() => ir(fecharHref)} title="Programar férias" maxWidth="max-w-4xl">
      <form
        ref={formulario}
        onSubmit={(e) => {
          e.preventDefault();
          const dados = new FormData(e.currentTarget);
          startTransition(() => enviar(dados));
        }}
        onChange={(e) => {
          // Um valor trocado (dias, faltas, período) refaz o recibo. A data do
          // pagamento só muda a conta do 13º adiantado, e o campo de data não
          // avisa aqui: o "Atualizar o recibo" a leva.
          const nome = (e.target as unknown as HTMLInputElement).name;
          if (nome === "dias" || nome === "faltas" || nome === "aquisitivoInicio") atualizar({ pessoa, inicio: dataDeInicio, abono: diasDeAbono }, "todos");
        }}
      >
        <input type="hidden" name="companyId" value={companyId} />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <CampoForm label="Colaborador" htmlFor="ferias-pessoa" required className="sm:col-span-2" dica="Só aparece quem tem contrato no DP, em Colaboradores.">
            <EscolhaComBusca
              id="ferias-pessoa"
              name="personId"
              opcoes={pessoas}
              value={pessoa}
              required
              placeholder="Digite o nome…"
              onChange={(v) => {
                setPessoa(v);
                atualizar({ pessoa: v, inicio: dataDeInicio, abono: diasDeAbono }, "nenhum");
              }}
            />
          </CampoForm>
          <CampoForm label="Início do gozo" htmlFor="ferias-inicio" required>
            <CampoData
              id="ferias-inicio"
              name="inicio"
              value={dataDeInicio}
              required
              onChange={(v) => {
                setDataDeInicio(v);
                if (v === "" || v.length === 10) atualizar({ pessoa, inicio: v, abono: diasDeAbono }, "nenhum");
              }}
            />
          </CampoForm>
          <CampoForm label="Abono" htmlFor="ferias-abono" dica={`Vender até 1/3 dos dias de direito (${maximoDoAbono} dias). 0 é sem abono.`}>
            <CampoNumero
              id="ferias-abono"
              name="abono"
              min={0}
              max={maximoDoAbono}
              suffix="dias"
              value={diasDeAbono}
              onChange={(e) => {
                setDiasDeAbono(e.target.value);
                atualizar({ pessoa, inicio: dataDeInicio, abono: e.target.value }, "menos-dias");
              }}
            />
          </CampoForm>
        </div>

        {deduzidos && (
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <ValorComTrocar
              key={`dias|${chave}|${abono}`}
              rotulo="Dias de gozo"
              name="dias"
              valor={deduzidos.dias.automatico}
              texto={deduzidos.dias.texto}
              origem="o saldo do período"
              trocadoDeInicio={deduzidos.dias.valor !== deduzidos.dias.automatico}
            >
              <CampoForm label="Dias de gozo" htmlFor="ferias-dias" dica="O saldo do período menos o abono.">
                <CampoNumero id="ferias-dias" name="dias" min={1} max={deduzidos.dias.maximo} suffix="dias" defaultValue={deduzidos.dias.valor} />
              </CampoForm>
            </ValorComTrocar>
            <ValorComTrocar
              key={`faltas|${chave}`}
              rotulo="Faltas"
              name="faltas"
              valor={deduzidos.faltas.automatico}
              texto={deduzidos.faltas.texto}
              origem="de Atestados e faltas"
              dica="Faltas injustificadas no período aquisitivo reduzem o direito (CLT art. 130)."
              trocadoDeInicio={deduzidos.faltas.valor !== deduzidos.faltas.automatico}
            >
              <CampoForm label="Faltas" htmlFor="ferias-faltas" dica="Faltas injustificadas no período aquisitivo.">
                <CampoNumero id="ferias-faltas" name="faltas" min={0} defaultValue={deduzidos.faltas.valor} />
              </CampoForm>
            </ValorComTrocar>
            <ValorComTrocar
              key={`periodo|${chave}`}
              rotulo="Período aquisitivo"
              name="aquisitivoInicio"
              valor={deduzidos.periodo.automatico}
              texto={deduzidos.periodo.texto}
              origem="o mais antigo com saldo"
              vazio="Nenhum período com saldo"
              trocadoDeInicio={deduzidos.periodo.valor !== deduzidos.periodo.automatico}
            >
              <CampoForm label="Período aquisitivo" htmlFor="ferias-periodo">
                <Select id="ferias-periodo" name="aquisitivoInicio" defaultValue={deduzidos.periodo.valor}>
                  {deduzidos.periodo.opcoes.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </Select>
              </CampoForm>
            </ValorComTrocar>
            <ValorComTrocar
              key={`pagamento|${chave}`}
              rotulo="Data do pagamento"
              name="dataPagamento"
              valor={deduzidos.pagamento.automatico}
              texto={deduzidos.pagamento.texto}
              origem="2 dias antes do início"
              dica="Até 2 dias antes do início do gozo (CLT art. 145)."
              trocadoDeInicio={deduzidos.pagamento.valor !== deduzidos.pagamento.automatico}
            >
              <CampoForm label="Data do pagamento" htmlFor="ferias-pagamento">
                <CampoData id="ferias-pagamento" name="dataPagamento" defaultValue={deduzidos.pagamento.valor} required />
              </CampoForm>
            </ValorComTrocar>
            <ValorComTrocar
              key={`aviso|${chave}`}
              rotulo="Data do aviso"
              name="dataAviso"
              valor={deduzidos.aviso.automatico}
              texto={deduzidos.aviso.texto}
              origem="hoje"
              vazio="Sem data: sai em branco no aviso"
              dica="O aviso é por escrito, com 30 dias de antecedência no mínimo (CLT art. 135)."
            >
              <CampoForm label="Data do aviso" htmlFor="ferias-aviso">
                <CampoData id="ferias-aviso" name="dataAviso" defaultValue={deduzidos.aviso.valor} />
              </CampoForm>
            </ValorComTrocar>
            <div className="sm:col-span-2 lg:col-span-3">
              <Checkbox
                id="ferias-decimo"
                name="comDecimo"
                checked={decimo}
                onChange={(e) => {
                  setDecimo(e.target.checked);
                  atualizar({ pessoa, inicio: dataDeInicio, abono: diasDeAbono }, "todos", e.target.checked);
                }}
                label="Pagar a 1ª parcela do 13º junto"
                helper="Quando o colaborador pediu em janeiro (Lei 4.749/1965, art. 2º, § 2º). A 2ª parcela abate o valor."
              />
            </div>
          </div>
        )}

        <div className="mt-6 flex flex-wrap items-center justify-between gap-2">
          <SubtituloComDica titulo="Recibo" dica="A simulação não grava nada: confira o recibo e grave pelo rodapé." />
          {deduzidos && (
            <Button type="button" variant="ghost" size="sm" loading={pendente} loadingLabel="Atualizando…" onClick={() => atualizar({ pessoa, inicio: dataDeInicio, abono: diasDeAbono }, "todos")}>
              <RefreshCw size={14} aria-hidden="true" />
              Atualizar o recibo
            </Button>
          )}
        </div>
        <div className={`mt-3 transition-opacity ${pendente ? "opacity-60" : ""}`} aria-busy={pendente}>
          {recibo}
        </div>

        <FormFooter
          fixo="modal"
          pending={enviando}
          submitLabel="Gravar férias"
          pendingLabel="Gravando…"
          submitDisabled={!podeGravar || pendente}
          onCancel={() => ir(fecharHref)}
          erro={estado && !estado.ok ? estado.texto : undefined}
        />
      </form>
    </Modal>
  );
}
