"use client";

import { useState, useTransition } from "react";
import { Lock, LockOpen } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { CampoForm } from "@/components/ui/CampoForm";
import { CampoData } from "@/components/ui/CampoData";
import { Modal } from "@/components/ui/Modal";
import { Selo } from "@/components/ui/Selo";
import { Aviso } from "@/components/ui/Aviso";
import { FormFooter } from "@/components/ui/FormFooter";
import { SecaoDaTela } from "@/components/ui/SecaoDaTela";
import { ParesRotuloValor } from "@/components/ui/ParesRotuloValor";
import { useToast } from "@/components/ui/Toast";
import { SearchableSelect } from "@/components/shared/SearchableSelect";
import { TabelaPadrao, CabecalhoDeAcoes, COLUNA_PELO_CONTEUDO, TextoDaCelula } from "@/components/shared/ListaResponsiva";
import { MESES_CURTOS } from "@/lib/financeiro/periodo";
import { reais } from "@/lib/contabil/razao/partidas";
import { GRUPOS_DE_RESULTADO_PADRAO, type PreviaDoZeramento } from "@/lib/contabil/razao/encerramento";
import type { ContaNaTela } from "@/lib/contabil/razao/tipos";
import { fecharMes, gravarZeramento, reabrirMes, verPreviaDoZeramento } from "@/app/(app)/contabil/lancamentos/actions";

export type MesDoEncerramento = { competencia: string; fechado: boolean; quando: string | null; por: string | null };

/**
 * O encerramento do razão próprio (18/12/2026, FUN-896): os meses do ano,
 * fechados ou abertos, e o zeramento das contas de resultado com prévia antes
 * de lançar.
 */
export function Encerramento({
  empresaId, ano, meses, contas, podeAgir, podeReabrir,
}: { empresaId: string; ano: number; meses: MesDoEncerramento[]; contas: ContaNaTela[]; podeAgir: boolean; podeReabrir: boolean }) {
  const toast = useToast();
  const [pendente, iniciar] = useTransition();
  const [reabrindo, setReabrindo] = useState<string | null>(null);
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [data, setData] = useState(`${ano}-12-31`);
  const [apuracaoId, setApuracaoId] = useState("");
  const [grupos, setGrupos] = useState(GRUPOS_DE_RESULTADO_PADRAO.join(", "));
  const [previa, setPrevia] = useState<PreviaDoZeramento | null>(null);
  const [erroDoZeramento, setErroDoZeramento] = useState<string | null>(null);
  const rotulo = (c: string) => `${MESES_CURTOS[Number(c.slice(5)) - 1]}/${c.slice(0, 4)}`;
  const opcoes = contas.filter((c) => c.analitica && c.ativa).map((c) => ({ value: c.id, label: `${c.classificacao} — ${c.descricao}`, busca: `${c.reduzido ?? ""} ${c.classificacao.replace(/\./g, "")}` }));
  const pedido = { empresa: empresaId, data, apuracaoId, grupos };

  function fechar(competencia: string) {
    iniciar(async () => {
      const r = await fecharMes({ empresa: empresaId, competencia });
      if (r.ok) toast.success(r.mensagem); else toast.error(r.erro);
    });
  }
  function confirmarReabertura(e: React.FormEvent) {
    e.preventDefault();
    if (!reabrindo) return;
    setErro(null);
    iniciar(async () => {
      const r = await reabrirMes({ empresa: empresaId, competencia: reabrindo, motivo });
      if (!r.ok) { setErro(r.erro); return; }
      toast.success(r.mensagem);
      setReabrindo(null);
      setMotivo("");
    });
  }
  function verPrevia() {
    setErroDoZeramento(null);
    setPrevia(null);
    iniciar(async () => {
      const r = await verPreviaDoZeramento(pedido);
      if (r.ok) setPrevia(r.previa); else setErroDoZeramento(r.erro);
    });
  }
  function lancar() {
    iniciar(async () => {
      const r = await gravarZeramento(pedido);
      if (!r.ok) { setErroDoZeramento(r.erro); return; }
      toast.success(r.mensagem);
      setPrevia(null);
    });
  }

  return (
    <div className="space-y-4">
      <SecaoDaTela id="meses-fechados" titulo={`Meses de ${ano}`} descricao="Com o mês fechado, nenhum lote com data nele é lançado, editado ou excluído. Só quem gere o Contábil reabre, e a reabertura fica na auditoria.">
        <TabelaPadrao>
          <table className="w-full">
            <thead>
              <tr>
                <th className={COLUNA_PELO_CONTEUDO}>Mês</th>
                <th className={COLUNA_PELO_CONTEUDO}>Situação</th>
                <th>Fechado por</th>
                <CabecalhoDeAcoes />
              </tr>
            </thead>
            <tbody>
              {meses.map((m) => (
                <tr key={m.competencia}>
                  <td className={COLUNA_PELO_CONTEUDO}>{rotulo(m.competencia)}</td>
                  <td className={COLUNA_PELO_CONTEUDO}>{m.fechado ? <Selo tom="neutro" icone={<Lock />}>Fechado</Selo> : <Selo tom="sucesso">Aberto</Selo>}</td>
                  <td><TextoDaCelula>{m.fechado ? [m.por, m.quando].filter(Boolean).join(" · ") || "—" : "—"}</TextoDaCelula></td>
                  <td className={COLUNA_PELO_CONTEUDO}>
                    {m.fechado
                      ? podeReabrir ? <Button variant="secondary" size="xs" disabled={pendente} onClick={() => { setErro(null); setReabrindo(m.competencia); }}><LockOpen size={11} aria-hidden /> Reabrir</Button> : <span className="text-fg-muted">—</span>
                      : podeAgir ? <Button variant="secondary" size="xs" disabled={pendente} onClick={() => fechar(m.competencia)}><Lock size={11} aria-hidden /> Fechar</Button> : <span className="text-fg-muted">—</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TabelaPadrao>
      </SecaoDaTela>

      {podeAgir && (
        <SecaoDaTela id="zeramento" titulo="Zeramento do resultado" descricao="Leva a zero o saldo das contas de resultado até a data e lança a diferença (lucro ou prejuízo) na conta de apuração. Confira a prévia antes de lançar.">
          <div className="flex flex-wrap items-end gap-3">
            <CampoForm label="Data" htmlFor="zeramento-data" className="w-44"><CampoData id="zeramento-data" value={data} onChange={(d) => { setData(d); setPrevia(null); }} /></CampoForm>
            <CampoForm label="Conta de apuração" htmlFor="zeramento-apuracao" className="w-96 max-w-full" dica="A conta que recebe o lucro ou o prejuízo (ex.: Lucros ou prejuízos acumulados).">
              <SearchableSelect id="zeramento-apuracao" name="apuracao" options={opcoes} defaultValue="" placeholder="Escolha a conta" onChange={(v) => { setApuracaoId(v); setPrevia(null); }} />
            </CampoForm>
            <CampoForm label="Grupos de resultado" htmlFor="zeramento-grupos" className="w-56" dica="O 1º nível das contas de resultado. O 1 (Ativo) e o 2 (Passivo e PL) nunca entram.">
              <Input id="zeramento-grupos" value={grupos} onChange={(e) => { setGrupos(e.target.value); setPrevia(null); }} />
            </CampoForm>
            <Button variant="secondary" size="sm" disabled={pendente || !apuracaoId} onClick={verPrevia}>Ver prévia</Button>
          </div>
          {erroDoZeramento && <Aviso tom="perigo">{erroDoZeramento}</Aviso>}
          {previa && (
            <>
              <ParesRotuloValor disposicao="grade" pares={[
                { rotulo: "Contas zeradas", valor: String(previa.contasZeradas) },
                { rotulo: "Resultado", valor: previa.resultado ? `${previa.resultado > 0 ? "Prejuízo" : "Lucro"} de ${reais(Math.abs(previa.resultado))}` : "Zero" },
              ]} />
              <TabelaPadrao>
                <table className="w-full">
                  <thead>
                    <tr>
                      <th className={COLUNA_PELO_CONTEUDO}>Classificação</th>
                      <th>Conta</th>
                      <th>Histórico</th>
                      <th className={`${COLUNA_PELO_CONTEUDO} text-right`}>Débito</th>
                      <th className={`${COLUNA_PELO_CONTEUDO} text-right`}>Crédito</th>
                    </tr>
                  </thead>
                  <tbody>
                    {previa.partidas.map((p) => (
                      <tr key={p.contaId}>
                        <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{p.classificacao}</td>
                        <td><TextoDaCelula linhas={2}>{p.descricao}</TextoDaCelula></td>
                        <td><TextoDaCelula linhas={2}>{p.historico}</TextoDaCelula></td>
                        <td className={`${COLUNA_PELO_CONTEUDO} text-right tabular-nums`}>{p.natureza === "D" ? reais(p.centavos) : <span className="text-fg-muted">—</span>}</td>
                        <td className={`${COLUNA_PELO_CONTEUDO} text-right tabular-nums`}>{p.natureza === "C" ? reais(p.centavos) : <span className="text-fg-muted">—</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TabelaPadrao>
              <Aviso tom="info">O lote do zeramento não vai no arquivo para a Domínio: lá, o zeramento segue pelo utilitário dela.</Aviso>
              <div><Button size="sm" disabled={pendente} onClick={lancar}>Lançar zeramento</Button></div>
            </>
          )}
        </SecaoDaTela>
      )}

      <Modal open={!!reabrindo} onClose={() => setReabrindo(null)} title={reabrindo ? `Reabrir ${rotulo(reabrindo)}` : ""} maxWidth="max-w-lg">
        <form className="space-y-4" onSubmit={confirmarReabertura}>
          <CampoForm label="Motivo" htmlFor="reabrir-motivo" required helper="Fica na auditoria, com o seu nome.">
            <Input id="reabrir-motivo" maxLength={300} value={motivo} onChange={(e) => setMotivo(e.target.value)} required />
          </CampoForm>
          <FormFooter pending={pendente} submitLabel="Reabrir mês" onCancel={() => setReabrindo(null)} erro={erro} />
        </form>
      </Modal>
    </div>
  );
}
