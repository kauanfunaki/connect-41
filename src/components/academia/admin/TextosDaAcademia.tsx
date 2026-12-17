"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FileText, Plus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Modal } from "@/components/ui/Modal";
import { CampoForm } from "@/components/ui/CampoForm";
import { Select } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import { Switch } from "@/components/ui/Switch";
import { Aviso } from "@/components/ui/Aviso";
import { EmptyState } from "@/components/ui/EmptyState";
import { AcaoNoAlto } from "@/components/shared/AcaoNoAlto";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { useToast } from "@/components/ui/Toast";
import { excluirTextoAction, salvarTextoAction } from "@/app/(app)/academia/actions";
import { NIVEIS, ROTULO_DO_NIVEL, type Nivel } from "@/lib/academia/regras";
import type { TextoNaTela } from "@/lib/academia/tipos";
import { MINIMO_DE_TEXTOS_POR_NIVEL, mediaEmTexto, sorteadoEmTexto } from "@/lib/academia/saude";
import { AtivoNaLinha, AtivosPorNivel, FiltrosDoBanco, SEM_FILTRO, filtrar } from "./FiltrosDoBanco";
import { BancoPorNivel } from "./BancoPorNivel";
import { RodapeDaJanela } from "@/components/ui/RodapeDaJanela";

type Rascunho = { id?: string; nivel: Nivel; conteudo: string; ativo: boolean };
const NOVO: Rascunho = { nivel: "medio", conteudo: "", ativo: true };
const LIMITE = { minimo: 40, maximo: 1500 };

const doCadastro = (t: TextoNaTela): Rascunho => ({ id: t.id, nivel: t.nivel, conteudo: t.conteudo, ativo: t.ativo });

/**
 * Os textos da digitação (10/11/2026): nível, o texto e se está ativo. Não se
 * exclui texto — desliga (o histórico de quem já digitou fica de pé). O texto
 * tem de caber em 60 s para quem digita bem: a precisão do Hub desconta o que
 * ficou sem digitar.
 *
 * Melhoria-823 (25/11/2026): linha de uma altura só, o liga/desliga na linha,
 * filtro de nível e situação, e "Salvar e cadastrar outro" no formulário.
 *
 * Desde 04/12/2026 (Ajustes Gerais 2, ponto 15, alternativa A, MEL-1073): um
 * bloco por nível, que recolhe (`BancoPorNivel`), e "Excluir…" no menu ⋯,
 * só para o Administrador e o Super Admin. Os resultados de quem já digitou
 * ficam: cada rodada guardou a própria cópia do texto.
 */
export function TextosDaAcademia({ textos, podeExcluir }: { textos: TextoNaTela[]; podeExcluir: boolean }) {
  const [rascunho, setRascunho] = useState<Rascunho | null>(null);
  const [filtro, setFiltro] = useState(SEM_FILTRO);
  const [erro, setErro] = useState("");
  const [salvando, iniciar] = useTransition();
  const router = useRouter();
  const toast = useToast();

  function salvar(e: React.SyntheticEvent, outro = false) {
    e.preventDefault();
    if (!rascunho) return;
    setErro("");
    iniciar(async () => {
      const r = await salvarTextoAction(rascunho);
      if ("erro" in r) {
        setErro(r.erro);
        return;
      }
      toast.success(rascunho.id ? "Texto atualizado." : "Texto cadastrado.");
      // O próximo nasce no mesmo nível: quem cadastra em série cadastra um nível de cada vez.
      setRascunho(outro ? { ...NOVO, nivel: rascunho.nivel } : null);
      router.refresh();
    });
  }

  const tamanho = rascunho?.conteudo.trim().length ?? 0;
  const novo = (
    <Button size="sm" onClick={() => setRascunho(NOVO)} className="min-h-11 sm:min-h-0">
      <Plus size={14} aria-hidden /> Novo texto
    </Button>
  );
  const visiveis = filtrar(textos, filtro);
  const detalhe = (t: TextoNaTela) => `${t.conteudo.length} caracteres${t.doHub ? " · veio do 41 Hub" : ""}`;
  const ativo = (t: TextoNaTela) => (
    <AtivoNaLinha
      key={`${t.id}-${t.ativo}`}
      ativo={t.ativo}
      rotulo={`Texto ${ROTULO_DO_NIVEL[t.nivel]}: ${t.conteudo.slice(0, 40)}`}
      salvar={(ligado) => salvarTextoAction({ ...doCadastro(t), ativo: ligado })}
      aoSalvar={() => router.refresh()}
    />
  );

  return (
    <>
      {textos.length === 0 ? (
        // O vazio na moldura da lista (MEL-1073, docs/DESIGN-SYSTEM-VAZIO.md).
        <Card>
          <EmptyState icon={<FileText />} title="Nenhum texto ainda" description="Cadastre textos de cada nível para o teste de digitação. Os do 41 Hub entram pela importação." action={novo} />
        </Card>
      ) : (
        <CascoDaTabela
          contagem={contarItens(visiveis.length, "texto", "textos")}
          total={<AtivosPorNivel itens={textos} minimo={MINIMO_DE_TEXTOS_POR_NIVEL} />}
          filtros={<FiltrosDoBanco filtro={filtro} onChange={setFiltro} />}
          acoes={<AcaoNoAlto>{novo}</AcaoNoAlto>}
        >
          <BancoPorNivel
            itens={visiveis}
            nome={{ um: "texto", varios: "textos", feminino: false }}
            minimo={MINIMO_DE_TEXTOS_POR_NIVEL}
            cabecalho={
              <>
                <th scope="col" className="c41-a-esquerda">Texto</th>
                <th scope="col" className="w-24" title="Quantas vezes o texto saiu nas rodadas (valendo, treino e desafio do dia)">Sorteado</th>
                <th scope="col" className="w-24" title="PPM médio de quem terminou a rodada com este texto">Média</th>
                <th scope="col" className="w-16">Ativo</th>
              </>
            }
            linha={(t) => (
              <>
                <td className="c41-a-esquerda max-w-0 text-fg-secondary" title={detalhe(t)}>
                  <span className="block truncate">{t.conteudo}</span>
                </td>
                <td className="tabular-nums">{sorteadoEmTexto(t.sorteado)}</td>
                <td className="tabular-nums">{mediaEmTexto(t.mediaPpm)}</td>
                <td>{ativo(t)}</td>
              </>
            )}
            onNovo={(nivel) => setRascunho({ ...NOVO, nivel })}
            onEditar={(t) => setRascunho(doCadastro(t))}
            onLigar={(t, ligado) => salvarTextoAction({ ...doCadastro(t), ativo: ligado })}
            podeExcluir={podeExcluir}
            excluir={excluirTextoAction}
            descrever={(t) => (t.conteudo.length > 60 ? `${t.conteudo.slice(0, 60)}…` : t.conteudo)}
          />
        </CascoDaTabela>
      )}

      <Modal open={rascunho !== null} onClose={() => setRascunho(null)} title={rascunho?.id ? "Editar texto" : "Novo texto"} maxWidth="max-w-2xl">
        {rascunho && (
          <form onSubmit={(e) => salvar(e)} className="flex flex-col gap-4">
            <CampoForm label="Nível" htmlFor="texto-nivel" required>
              <Select id="texto-nivel" value={rascunho.nivel} onChange={(e) => setRascunho({ ...rascunho, nivel: e.target.value as Nivel })}>
                {NIVEIS.map((n) => (
                  <option key={n} value={n}>{ROTULO_DO_NIVEL[n]}</option>
                ))}
              </Select>
            </CampoForm>
            <CampoForm
              label="Texto"
              htmlFor="texto-conteudo"
              required
              acao={<span className="text-fg-muted tabular-nums">{tamanho} de {LIMITE.maximo}</span>}
              dica={`Mínimo de ${LIMITE.minimo} caracteres. Para caber em 60 s: uns 200 no Fácil, 300 no Médio e 400 no Difícil.`}
            >
              <Textarea
                id="texto-conteudo"
                rows={7}
                value={rascunho.conteudo}
                maxLength={LIMITE.maximo}
                onChange={(e) => setRascunho({ ...rascunho, conteudo: e.target.value })}
              />
            </CampoForm>
            <Switch checked={rascunho.ativo} onCheckedChange={(ativo) => setRascunho({ ...rascunho, ativo })} rotulo="Ativo (entra no sorteio das rodadas)" />
            {erro && <Aviso>{erro}</Aviso>}
            <RodapeDaJanela>
              <Button type="button" variant="ghost" onClick={() => setRascunho(null)}>Cancelar</Button>
              {!rascunho.id && (
                <Button type="button" variant="secondary" disabled={salvando} onClick={(e) => salvar(e, true)}>
                  Salvar e cadastrar outro
                </Button>
              )}
              <Button type="submit" loading={salvando}>Salvar</Button>
            </RodapeDaJanela>
          </form>
        )}
      </Modal>
    </>
  );
}
