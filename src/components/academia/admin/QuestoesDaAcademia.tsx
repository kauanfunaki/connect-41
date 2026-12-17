"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ImageIcon, Plus, Puzzle, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Modal } from "@/components/ui/Modal";
import { CampoForm } from "@/components/ui/CampoForm";
import { Select } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import { Input } from "@/components/ui/Input";
import { Switch } from "@/components/ui/Switch";
import { RadioGroup } from "@/components/ui/RadioGroup";
import { Card } from "@/components/ui/Card";
import { Aviso } from "@/components/ui/Aviso";
import { EmptyState } from "@/components/ui/EmptyState";
import { AcaoNoAlto } from "@/components/shared/AcaoNoAlto";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { useToast } from "@/components/ui/Toast";
import { excluirQuestaoAction, salvarQuestaoAction } from "@/app/(app)/academia/actions";
import { NIVEIS, ROTULO_DO_NIVEL, type Nivel } from "@/lib/academia/regras";
import { MAXIMO_DE_ALTERNATIVAS, MINIMO_DE_ALTERNATIVAS, TAMANHO_DA_ALTERNATIVA, TAMANHO_DO_ENUNCIADO, letraDaAlternativa } from "@/lib/academia/logica";
import type { QuestaoNaTela } from "@/lib/academia/tipos";
import { MINIMO_DE_QUESTOES_POR_NIVEL, sorteadoEmTexto } from "@/lib/academia/saude";
import { CampoDeImagem } from "./CampoDeImagem";
import { AtivoNaLinha, AtivosPorNivel, FiltrosDoBanco, SEM_FILTRO, filtrar } from "./FiltrosDoBanco";
import { BancoPorNivel } from "./BancoPorNivel";
import { RodapeDaJanela } from "@/components/ui/RodapeDaJanela";

type AlternativaNoRascunho = { texto: string; imagemUrl: string | null };
type Rascunho = { id?: string; nivel: Nivel; enunciado: string; imagemUrl: string | null; alternativas: AlternativaNoRascunho[]; correta: number; ativo: boolean };

const NOVA: Rascunho = {
  nivel: "medio", enunciado: "", imagemUrl: null, correta: 0, ativo: true,
  alternativas: [{ texto: "", imagemUrl: null }, { texto: "", imagemUrl: null }, { texto: "", imagemUrl: null }, { texto: "", imagemUrl: null }],
};

const doCadastro = (q: QuestaoNaTela): Rascunho => ({
  id: q.id, nivel: q.nivel, enunciado: q.enunciado, imagemUrl: q.imagemUrl, correta: q.correta, ativo: q.ativo,
  alternativas: q.alternativas.map((a) => ({ texto: a.texto ?? "", imagemUrl: a.imagemUrl ?? null })),
});

/**
 * As questões de lógica (10/11/2026, pedido do Kauan): enunciado, imagem no
 * enunciado e, se quiser, em cada alternativa (texto, imagem ou os dois),
 * a certa, o nível e se está ativa.
 *
 * Desde 04/12/2026 (Ajustes Gerais 2, ponto 15, alternativa A, MEL-1073): um
 * bloco por nível, que recolhe (`BancoPorNivel`), e "Excluir…" no menu ⋯,
 * só para o Administrador e o Super Admin. Era só desligar; os resultados de
 * quem já respondeu ficam, porque cada rodada guardou a própria cópia.
 */
export function QuestoesDaAcademia({ questoes, podeExcluir }: { questoes: QuestaoNaTela[]; podeExcluir: boolean }) {
  const [rascunho, setRascunho] = useState<Rascunho | null>(null);
  const [filtro, setFiltro] = useState(SEM_FILTRO);
  const [erro, setErro] = useState("");
  const [salvando, iniciar] = useTransition();
  const router = useRouter();
  const toast = useToast();

  const mudar = (parcial: Partial<Rascunho>) => setRascunho((r) => (r ? { ...r, ...parcial } : r));
  const mudarAlternativa = (i: number, parcial: Partial<AlternativaNoRascunho>) =>
    setRascunho((r) => (r ? { ...r, alternativas: r.alternativas.map((a, j) => (j === i ? { ...a, ...parcial } : a)) } : r));
  function tirarAlternativa(i: number) {
    setRascunho((r) => {
      if (!r) return r;
      const correta = r.correta === i ? 0 : r.correta > i ? r.correta - 1 : r.correta;
      return { ...r, alternativas: r.alternativas.filter((_, j) => j !== i), correta };
    });
  }

  function salvar(e: React.SyntheticEvent, outra = false) {
    e.preventDefault();
    if (!rascunho) return;
    setErro("");
    iniciar(async () => {
      const r = await salvarQuestaoAction(rascunho);
      if ("erro" in r) {
        setErro(r.erro);
        return;
      }
      toast.success(rascunho.id ? "Questão atualizada." : "Questão cadastrada.");
      // A próxima nasce no mesmo nível (melhoria-823): quem cadastra em série cadastra um nível de cada vez.
      setRascunho(outra ? { ...NOVA, nivel: rascunho.nivel } : null);
      router.refresh();
    });
  }

  const nova = (
    <Button size="sm" onClick={() => setRascunho(NOVA)} className="min-h-11 sm:min-h-0">
      <Plus size={14} aria-hidden /> Nova questão
    </Button>
  );
  const temImagem = (q: QuestaoNaTela) => Boolean(q.imagemUrl) || q.alternativas.some((a) => a.imagemUrl);
  const visiveis = filtrar(questoes, filtro);
  const detalhe = (q: QuestaoNaTela) =>
    [`${q.alternativas.length} alternativas`, temImagem(q) ? "com imagem" : null, q.doHub ? "veio do 41 Hub" : null].filter(Boolean).join(" · ");
  const ativa = (q: QuestaoNaTela) => (
    <AtivoNaLinha
      key={`${q.id}-${q.ativo}`}
      ativo={q.ativo}
      rotulo={`Questão ${ROTULO_DO_NIVEL[q.nivel]}: ${q.enunciado.slice(0, 40)}`}
      salvar={(ligado) => salvarQuestaoAction({ ...doCadastro(q), ativo: ligado })}
      aoSalvar={() => router.refresh()}
    />
  );

  return (
    <>
      {questoes.length === 0 ? (
        // O vazio na moldura da lista (MEL-1073, docs/DESIGN-SYSTEM-VAZIO.md).
        <Card>
          <EmptyState icon={<Puzzle />} title="Nenhuma questão ainda" description="Cadastre questões de cada nível para o teste de lógica. As do 41 Hub entram pela importação." action={nova} />
        </Card>
      ) : (
        <CascoDaTabela
          contagem={contarItens(visiveis.length, "questão", "questões")}
          total={<AtivosPorNivel itens={questoes} minimo={MINIMO_DE_QUESTOES_POR_NIVEL} />}
          filtros={<FiltrosDoBanco filtro={filtro} onChange={setFiltro} feminino />}
          acoes={<AcaoNoAlto>{nova}</AcaoNoAlto>}
        >
          <BancoPorNivel
            itens={visiveis}
            nome={{ um: "questão", varios: "questões", feminino: true }}
            minimo={MINIMO_DE_QUESTOES_POR_NIVEL}
            cabecalho={
              <>
                <th scope="col" className="c41-a-esquerda">Enunciado</th>
                <th scope="col" className="w-20">Certa</th>
                <th scope="col" className="w-24" title="Quantas rodadas de lógica serviram esta questão">Sorteado</th>
                <th scope="col" className="w-16">Ativa</th>
              </>
            }
            linha={(q) => (
              <>
                <td className="c41-a-esquerda max-w-0 text-fg-secondary" title={detalhe(q)}>
                  <span className="flex min-w-0 items-center gap-1.5">
                    {temImagem(q) && <ImageIcon size={13} aria-label="com imagem" className="flex-shrink-0 text-fg-muted" />}
                    <span className="truncate">{q.enunciado}</span>
                  </span>
                </td>
                <td className="tabular-nums">{letraDaAlternativa(q.correta)} de {q.alternativas.length}</td>
                <td className="tabular-nums">{sorteadoEmTexto(q.sorteado)}</td>
                <td>{ativa(q)}</td>
              </>
            )}
            onNovo={(nivel) => setRascunho({ ...NOVA, nivel })}
            onEditar={(q) => setRascunho(doCadastro(q))}
            onLigar={(q, ligado) => salvarQuestaoAction({ ...doCadastro(q), ativo: ligado })}
            podeExcluir={podeExcluir}
            excluir={excluirQuestaoAction}
            descrever={(q) => (q.enunciado.length > 80 ? `${q.enunciado.slice(0, 80)}…` : q.enunciado)}
          />
        </CascoDaTabela>
      )}

      <Modal open={rascunho !== null} onClose={() => setRascunho(null)} title={rascunho?.id ? "Editar questão" : "Nova questão"} maxWidth="max-w-2xl">
        {rascunho && (
          <form onSubmit={salvar} className="flex flex-col gap-4">
            <CampoForm label="Nível" htmlFor="questao-nivel" required>
              <Select id="questao-nivel" value={rascunho.nivel} onChange={(e) => mudar({ nivel: e.target.value as Nivel })}>
                {NIVEIS.map((n) => (
                  <option key={n} value={n}>{ROTULO_DO_NIVEL[n]}</option>
                ))}
              </Select>
            </CampoForm>
            <CampoForm label="Enunciado" htmlFor="questao-enunciado" required dica="Descreva no texto o que a imagem mostra: é o que o leitor de tela lê.">
              <Textarea id="questao-enunciado" rows={4} maxLength={TAMANHO_DO_ENUNCIADO} value={rascunho.enunciado} onChange={(e) => mudar({ enunciado: e.target.value })} />
            </CampoForm>
            <div className="flex flex-col gap-1.5">
              <span className="text-label font-medium text-fg">Imagem do enunciado</span>
              <CampoDeImagem url={rascunho.imagemUrl} onMudar={(imagemUrl) => mudar({ imagemUrl })} rotulo="Imagem do enunciado" />
            </div>

            <fieldset className="flex flex-col gap-3">
              <legend className="mb-1 text-label font-medium text-fg">Alternativas</legend>
              {rascunho.alternativas.map((a, i) => {
                const letra = letraDaAlternativa(i);
                return (
                  <div key={i} className={`flex flex-col gap-2 rounded-md border p-3 ${rascunho.correta === i ? "border-success/40 bg-success/8" : "border-border"}`}>
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="text-ui font-medium">
                        {letra} {rascunho.correta === i && <span className="text-success-fg">· a certa</span>}
                      </span>
                      {rascunho.alternativas.length > MINIMO_DE_ALTERNATIVAS && (
                        <IconButton title={`Tirar a alternativa ${letra}`} className="ml-auto" onClick={() => tirarAlternativa(i)}>
                          <Trash2 size={14} />
                        </IconButton>
                      )}
                    </div>
                    <Input
                      aria-label={`Texto da alternativa ${letra}`}
                      placeholder="Texto (opcional se houver imagem)"
                      maxLength={TAMANHO_DA_ALTERNATIVA}
                      value={a.texto}
                      onChange={(e) => mudarAlternativa(i, { texto: e.target.value })}
                    />
                    <CampoDeImagem url={a.imagemUrl} onMudar={(imagemUrl) => mudarAlternativa(i, { imagemUrl })} rotulo={`Imagem da alternativa ${letra}`} />
                  </div>
                );
              })}
              {rascunho.alternativas.length < MAXIMO_DE_ALTERNATIVAS && (
                <Button type="button" size="sm" variant="secondary" className="self-start min-h-11 sm:min-h-0" onClick={() => mudar({ alternativas: [...rascunho.alternativas, { texto: "", imagemUrl: null }] })}>
                  <Plus size={14} aria-hidden /> Alternativa
                </Button>
              )}
            </fieldset>

            <RadioGroup<string>
              legenda="Alternativa certa"
              variante="linha"
              classeDasOpcoes="flex flex-wrap gap-x-5 gap-y-2"
              valor={String(rascunho.correta)}
              onChange={(v) => mudar({ correta: Number(v) })}
              opcoes={rascunho.alternativas.map((_, i) => ({ valor: String(i), rotulo: letraDaAlternativa(i) }))}
            />

            <Switch checked={rascunho.ativo} onCheckedChange={(ativo) => mudar({ ativo })} rotulo="Ativa (entra no sorteio das rodadas)" />
            {erro && <Aviso>{erro}</Aviso>}
            <RodapeDaJanela>
              <Button type="button" variant="ghost" onClick={() => setRascunho(null)}>Cancelar</Button>
              {!rascunho.id && (
                <Button type="button" variant="secondary" disabled={salvando} onClick={(e) => salvar(e, true)}>
                  Salvar e cadastrar outra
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
