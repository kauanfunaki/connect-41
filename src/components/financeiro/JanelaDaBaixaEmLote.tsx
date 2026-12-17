"use client";

import { useEffect, useId, useState, useTransition } from "react";
import { CloudUpload, Lock } from "lucide-react";
import { PreviaNoOmie } from "@/components/omie/PreviaNoOmie";
import { confirmarLoteNoOmie, previaDoLoteNoOmie } from "@/lib/financeiro/acoesNoOmie";
import type { PreviaParaATela } from "@/lib/integracoes/omie/contasNoOmieFluxo";
import { Modal } from "@/components/ui/Modal";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { CampoData } from "@/components/ui/CampoData";
import { CampoForm } from "@/components/ui/CampoForm";
import { FieldGrid } from "@/components/ui/FieldGrid";
import { FormFooter } from "@/components/ui/FormFooter";
import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { COLUNA_PELO_CONTEUDO, TabelaPadrao, TextoDaCelula } from "@/components/shared/ListaResponsiva";
import { formatarReaisDeCentavos } from "@/lib/format";
import { dadosDaBaixaEmLote, registrarPagamentosEmLote, type DadosDoLote, type ResultadoDoLote } from "@/lib/financeiro/acoes";
import { algumaTemRegra, encargosDoLote } from "@/lib/financeiro/baixa/lote";
// A lista de quem fica de fora é a da janela de alteração (auditoria de UX,
// 30/10/2026): esta mostrava uma linha por conta, sem agrupar nem altura
// máxima — com 200 contas marcadas, a janela ficava enorme.
import { ListaDeFora } from "./JanelaDaAlteracaoEmLote";
import { contaSugeridaNaBaixa } from "@/lib/financeiro/contaPrevista";
import { RodapeDaJanela } from "@/components/ui/RodapeDaJanela";

const reais = (c: number) => formatarReaisDeCentavos(c);
const dataBr = (k: string) => k.split("-").reverse().join("/");

/**
 * A baixa em lote (fila do BPO, 19/10): as contas marcadas na tabela, cada uma
 * pelo saldo, num dia só. Parcial e juros digitados à mão são da janela de
 * uma conta (o botão Pagar da linha). Desde 22/10/2026, "Calcular juros e
 * multa pelo atraso" aplica a regra de cada conta (a do fornecedor ou cliente,
 * senão a da empresa) pelo vencimento dela e pelo dia do lote; nasce ligada
 * quando alguma conta marcada tem regra.
 *
 * Abre com "Carregando…" e pergunta ao servidor o que entra: a tabela não sabe
 * do saldo de quem pagou em parte nem da aprovação relida agora, e a conta
 * bancária é da empresa de cada conta — a lista mistura empresas.
 */
export function JanelaDaBaixaEmLote({
  ids,
  hojeISO,
  aPagar,
  onFechar,
  onBaixadas,
}: {
  ids: string[];
  hojeISO: string;
  aPagar: boolean;
  onFechar: () => void;
  onBaixadas: (resumo: string) => void;
}) {
  const [dados, setDados] = useState<DadosDoLote | null>(null);
  const [resultado, setResultado] = useState<Extract<ResultadoDoLote, { ok: true }> | null>(null);
  const [pendente, setPendente] = useState(false);

  useEffect(() => {
    let vivo = true;
    dadosDaBaixaEmLote(ids).then((d) => vivo && setDados(d));
    return () => {
      vivo = false;
    };
  }, [ids]);

  const titulo = aPagar ? "Pagar contas marcadas" : "Receber contas marcadas";
  return (
    <Modal open onClose={() => !pendente && onFechar()} title={titulo} maxWidth="max-w-2xl">
      {resultado ? (
        <Resultado resultado={resultado} aPagar={aPagar} onFechar={onFechar} />
      ) : dados === null ? (
        <p className="py-6 text-center text-fs-2 text-fg-muted">Carregando…</p>
      ) : !dados.ok ? (
        <div className="flex flex-col gap-4">
          <Aviso tom="atencao" icone={<Lock />}>
            {dados.erro}
          </Aviso>
          <RodapeDaJanela>
            <Button variant="secondary" onClick={onFechar}>
              Fechar
            </Button>
          </RodapeDaJanela>
        </div>
      ) : (
        <Formulario
          dados={dados}
          hojeISO={hojeISO}
          aoMudarPendente={setPendente}
          onCancelar={onFechar}
          onGravado={(r) => {
            if (r.recusadas.length === 0) onBaixadas(resumo(r, aPagar));
            else setResultado(r);
          }}
        />
      )}
    </Modal>
  );
}

function resumo(r: { baixadas: number; totalCentavos: number }, aPagar: boolean) {
  const contas = r.baixadas === 1 ? "1 conta" : `${r.baixadas} contas`;
  return `${contas} ${aPagar ? (r.baixadas === 1 ? "paga" : "pagas") : r.baixadas === 1 ? "recebida" : "recebidas"} · ${reais(r.totalCentavos)}.`;
}

function Formulario({
  dados,
  hojeISO,
  aoMudarPendente,
  onCancelar,
  onGravado,
}: {
  dados: Extract<DadosDoLote, { ok: true }>;
  hojeISO: string;
  aoMudarPendente: (p: boolean) => void;
  onCancelar: () => void;
  onGravado: (r: Extract<ResultadoDoLote, { ok: true }>) => void;
}) {
  const id = useId();
  const aPagar = dados.kind === "PAGAR";
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, startTransition] = useTransition();
  const [dataKey, setDataKey] = useState(hojeISO);
  const temRegra = algumaTemRegra(dados.entram.map((c) => ({ regra: c.regraDeEncargos })));
  const [comEncargos, setComEncargos] = useState(temRegra);
  // A prévia dos encargos: o servidor refaz conta a conta pela regra do banco.
  const encargos = comEncargos && dataKey ? encargosDoLote(dados.entram.map((c) => ({ ...c, regra: c.regraDeEncargos })), dataKey) : null;
  const principal = dados.entram.reduce((s, c) => s + c.saldoCentavos, 0);
  const total = principal + (encargos ? encargos.jurosCentavos + encargos.multaCentavos - encargos.descontoCentavos : 0);
  const variasEmpresas = dados.empresas.length > 1;
  // As contas que vêm do Omie (08/12/2026, MEL-1150 fase 2) vão pelo Omie, com
  // prévia; as outras, pelo caminho de sempre. As duas metades no mesmo envio.
  const doOmie = dados.entram.filter((c) => c.peloOmie);
  const doConnect = dados.entram.filter((c) => !c.peloOmie);
  const empresaComOmie = (empresaId: string) => doOmie.some((c) => c.empresaId === empresaId);
  const [previa, setPrevia] = useState<{ form: FormData; resposta: Extract<PreviaParaATela, { ok: true }> } | null>(null);
  const [erroDaPrevia, setErroDaPrevia] = useState<string | null>(null);

  function confirmarNoOmie() {
    if (!previa) return;
    const form = previa.form;
    form.set("versao", previa.resposta.versao);
    setErroDaPrevia(null);
    aoMudarPendente(true);
    startTransition(async () => {
      const noOmie = await confirmarLoteNoOmie(form);
      if (!noOmie.ok) {
        aoMudarPendente(false);
        setErroDaPrevia(noOmie.erro);
        return;
      }
      const noConnect = doConnect.length > 0 ? await registrarPagamentosEmLote(form) : null;
      aoMudarPendente(false);
      if (noConnect && "error" in noConnect) {
        // O Omie já gravou: o resultado mostra as do Omie e diz que as outras não foram.
        onGravado({ ...noOmie, recusadas: [...noOmie.recusadas, ...doConnect.map((c) => ({ id: c.id, contraparteNome: c.contraparteNome, motivo: noConnect.error }))] });
        return;
      }
      onGravado({
        ok: true,
        baixadas: noOmie.baixadas + (noConnect?.baixadas ?? 0),
        totalCentavos: noOmie.totalCentavos + (noConnect?.totalCentavos ?? 0),
        recusadas: [...noOmie.recusadas, ...(noConnect?.recusadas ?? [])],
      });
    });
  }

  if (dados.entram.length === 0) {
    return (
      <div className="flex flex-col gap-4">
        <Aviso tom="atencao">Nenhuma das contas marcadas pode ser {aPagar ? "paga" : "recebida"} em lote.</Aviso>
        <ListaDeFora ficam={dados.ficam} titulo="Por quê" />
        <RodapeDaJanela>
          <Button variant="secondary" onClick={onCancelar}>
            Fechar
          </Button>
        </RodapeDaJanela>
      </div>
    );
  }

  return (
    <>
    {previa && (
      <PreviaNoOmie
        empresa={previa.resposta.empresa}
        previas={previa.resposta.previas}
        pendente={pendente}
        erro={erroDaPrevia}
        rotuloDoConfirmar={`${aPagar ? "Pagar" : "Receber"} ${dados.entram.length === 1 ? "1 conta" : `${dados.entram.length} contas`}`}
        onConfirmar={confirmarNoOmie}
        onVoltar={() => {
          setPrevia(null);
          setErroDaPrevia(null);
        }}
      />
    )}
    {previa && doConnect.length > 0 && (
      <p className="text-helper text-fg-muted">
        E mais {doConnect.length === 1 ? "1 conta do Connect" : `${doConnect.length} contas do Connect`}, pelo caminho de sempre.
      </p>
    )}
    <form
      className={`flex flex-col gap-4 ${previa ? "hidden" : ""}`}
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        setErro(null);
        aoMudarPendente(true);
        startTransition(async () => {
          if (doOmie.length > 0) {
            const r = await previaDoLoteNoOmie(form);
            aoMudarPendente(false);
            if (!r.ok) setErro(r.erro);
            else setPrevia({ form, resposta: r });
            return;
          }
          const r = await registrarPagamentosEmLote(form);
          aoMudarPendente(false);
          if ("error" in r) setErro(r.error);
          else onGravado(r);
        });
      }}
    >
      {doConnect.map((c) => (
        <input key={c.id} type="hidden" name="entryIds" value={c.id} />
      ))}
      {doOmie.map((c) => (
        <input key={c.id} type="hidden" name="entryIdsDoOmie" value={c.id} />
      ))}
      {comEncargos && <input type="hidden" name="encargos" value="1" />}
      {doOmie.length > 0 && (
        <Aviso tom="marca" icone={<CloudUpload />}>
          {doOmie.length === dados.entram.length ? "Estas contas vêm" : `${doOmie.length === 1 ? "1 conta vem" : `${doOmie.length} contas vêm`}`} do Omie: vão
          para o Omie pelo saldo, sem juros e multa pela regra. Antes de gravar, o Connect mostra o que muda lá.
        </Aviso>
      )}

      {/* A lista da janela no casco das tabelas (05/12/2026, MEL-1067; decisão
          tomada sem o Kauan, recomendada): continua tabela — conta e valor lado
          a lado —, com o cabeçalho do app parado no alto ao rolar. */}
      <TabelaPadrao className="max-h-[260px]">
        <table className="w-full">
          <thead className="sticky top-0">
            <tr>
              <th className="px-3">Conta</th>
              <th className={`px-3 ${COLUNA_PELO_CONTEUDO}`}>Valor</th>
            </tr>
          </thead>
          <tbody>
            {dados.entram.map((c) => {
              const e = encargos?.porConta.get(c.id);
              const acrescimo = e ? e.jurosCentavos + e.multaCentavos - e.descontoCentavos : 0;
              return (
                <tr key={c.id} className="border-b border-border">
                  <td className="px-3">
                    <TextoDaCelula largura="max-w-80" className="font-medium text-fg">
                      {c.contraparteNome}
                    </TextoDaCelula>
                    <span className="block text-micro text-fg-muted">
                      venc. {dataBr(c.vencimentoKey)}
                      {variasEmpresas && ` · ${c.empresaNome}`}
                    </span>
                  </td>
                  <td className={`px-3 ${COLUNA_PELO_CONTEUDO}`}>
                    {reais(c.saldoCentavos + acrescimo)}
                    {e && (
                      <span className="block text-micro text-fg-muted">
                        {e.descontoCentavos ? `− ${reais(e.descontoCentavos)} de desconto` : `+ ${reais(e.jurosCentavos + e.multaCentavos)} de juros e multa`}
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </TabelaPadrao>
      {dados.ficam.length > 0 && <ListaDeFora ficam={dados.ficam} titulo={`Ficam de fora (${dados.ficam.length})`} />}

      <FieldGrid>
        <CampoForm label={aPagar ? "Data do pagamento" : "Data do recebimento"} htmlFor={`${id}-data`} required>
          <CampoData id={`${id}-data`} name="data" value={dataKey} onChange={setDataKey} max={hojeISO} required />
        </CampoForm>
        {dados.empresas.map((e) => (
          <CampoForm
            key={e.id}
            label={`${aPagar ? "Saiu da conta" : "Entrou na conta"}${variasEmpresas ? ` · ${e.nome}` : ""}`}
            htmlFor={`${id}-conta-${e.id}`}
            travado={e.contas.length === 0 ? "Nenhuma conta bancária cadastrada nesta empresa (Finanças › Conciliação bancária)." : undefined}
            dica={e.contas.length === 0 ? undefined : "É a conta que a conciliação procura."}
            helper={
              e.contas.length > 0 && e.contaPrevistaId && contaSugeridaNaBaixa(e.contas, e.contaPrevistaId) === e.contaPrevistaId
                ? "A prevista nas contas desta empresa."
                : undefined
            }
          >
            <Select
              id={`${id}-conta-${e.id}`}
              name={`conta:${e.id}`}
              defaultValue={contaSugeridaNaBaixa(e.contas, e.contaPrevistaId)}
              disabled={e.contas.length === 0}
              required={empresaComOmie(e.id)}
            >
              {/* No Omie a conta corrente é obrigatória na baixa. */}
              <option value="">{empresaComOmie(e.id) ? "Escolha a conta corrente" : "Não informada"}</option>
              {e.contas.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
            </Select>
          </CampoForm>
        ))}
      </FieldGrid>

      <CampoForm label="Observação" htmlFor={`${id}-obs`} dica="Vai em cada baixa.">
        <Input id={`${id}-obs`} name="observacao" maxLength={255} placeholder="Ex.: pagamentos da semana" />
      </CampoForm>

      <Checkbox
        id={`${id}-encargos`}
        label="Calcular juros e multa pelo atraso"
        checked={comEncargos}
        onChange={(e) => setComEncargos(e.target.checked)}
        disabled={!temRegra}
        helper={temRegra ? undefined : "Nenhuma das contas marcadas tem regra de juros e multa (Fornecedores e sacados › Juros e multa)."}
      />
      {encargos && (
        <p className="text-fs-2 text-fg-secondary" aria-live="polite">
          {encargos.contasComEncargos === 0
            ? "Nenhuma conta leva juros, multa ou desconto nesta data."
            : `${encargos.contasComEncargos === 1 ? "1 conta leva" : `${encargos.contasComEncargos} contas levam`}: juros ${reais(encargos.jurosCentavos)} · multa ${reais(encargos.multaCentavos)} · desconto ${reais(encargos.descontoCentavos)}. Total do lote ${reais(principal)} → ${reais(total)}.`}
        </p>
      )}


      <FormFooter
        pending={pendente}
        submitLabel={
          doOmie.length > 0
            ? "Ver o que muda no Omie"
            : `${aPagar ? "Pagar" : "Receber"} ${dados.entram.length === 1 ? "1 conta" : `${dados.entram.length} contas`} · ${reais(total)}`
        }
        pendingLabel={doOmie.length > 0 ? "Preparando a prévia…" : "Registrando…"}
        onCancel={onCancelar}
        erro={erro}
      />
    </form>
    </>
  );
}

function Resultado({ resultado, aPagar, onFechar }: { resultado: Extract<ResultadoDoLote, { ok: true }>; aPagar: boolean; onFechar: () => void }) {
  return (
    <div className="flex flex-col gap-4">
      {resultado.baixadas > 0 ? (
        <Aviso tom="sucesso">{resumo(resultado, aPagar)}</Aviso>
      ) : (
        <Aviso tom="atencao">Nenhuma conta foi {aPagar ? "paga" : "recebida"}.</Aviso>
      )}
      <ListaDeFora ficam={resultado.recusadas} titulo={`Não ${aPagar ? "pagas" : "recebidas"} (${resultado.recusadas.length})`} />
      <RodapeDaJanela>
        <Button variant="secondary" onClick={onFechar}>
          Fechar
        </Button>
      </RodapeDaJanela>
    </div>
  );
}
