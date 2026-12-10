"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { ModalDoDp2 } from "@/components/dp2/ModalDoDp2";
import type { AcaoDoDp2 } from "@/components/dp2/Formulario";
import { CampoForm } from "@/components/ui/CampoForm";
import { FieldGrid } from "@/components/ui/FieldGrid";
import { CampoPeriodo } from "@/components/ui/CampoPeriodo";
import { Checkbox } from "@/components/ui/Checkbox";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Aviso } from "@/components/ui/Aviso";
import { useToast } from "@/components/ui/Toast";
import { EscolhaComBusca } from "@/components/shared/EscolhaComBusca";
import { EscolhaMultipla } from "@/components/shared/EscolhaMultipla";
import type { Opcao } from "@/components/shared/SearchableSelect";
import { DIAS_DA_SEMANA, diasDaEscala, diasDoHorario, MAX_DIAS_DA_ESCALA, diasNoPeriodo, textoDoHorario } from "@/lib/dp/montarEscala";
import type { DadosParaMontar, HorarioDaEscala } from "@/app/(app)/escalas/actions";

/**
 * "+ Montar escala" numa janela (09/12/2026, MEL-1280, escolhas S1 e S2):
 * Empresa · Colaboradores (vários, digitando o nome) · Período · Horário ·
 * Dias da semana · Folgas · Feriados. Antes a escala era montada um dia por
 * vez, na ficha de cada pessoa, com o "Turno" de um cadastro à parte; agora o
 * horário é o da Configuração da empresa (o mesmo do contrato), e os dias da
 * semana vêm dele (dá para trocar).
 *
 * Na ficha da pessoa, a empresa é a dela e a pessoa já vem escolhida.
 */
export function JanelaDeMontarEscala({
  acao,
  fecharHref,
  empresas,
  empresaInicial,
  empresaFixa = false,
  pessoaInicial,
  periodoInicial,
  carregar,
}: {
  acao: AcaoDoDp2;
  fecharHref: string;
  empresas: Opcao[];
  empresaInicial?: string | null;
  /** Na ficha: a empresa é a da pessoa, sem escolha. */
  empresaFixa?: boolean;
  pessoaInicial?: string | null;
  periodoInicial: { de: string; ate: string };
  carregar: (companyId: string) => Promise<DadosParaMontar>;
}) {
  const toast = useToast();
  const montar: AcaoDoDp2 = async (anterior, dados) => {
    const r = await acao(anterior, dados);
    if (r?.ok) toast.success(r.texto);
    return r;
  };
  const [empresa, setEmpresa] = useState(empresaInicial ?? "");
  const [colaboradores, setColaboradores] = useState<{ value: string; label: string }[]>([]);
  const [horarios, setHorarios] = useState<HorarioDaEscala[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [pessoas, setPessoas] = useState<string[]>(pessoaInicial ? [pessoaInicial] : []);
  const [horarioId, setHorarioId] = useState("");
  const [dias, setDias] = useState<boolean[]>(diasDoHorario(null));
  const [periodo, setPeriodo] = useState(periodoInicial);
  const [lancarFolgas, setLancarFolgas] = useState(false);
  const [carregando, iniciar] = useTransition();
  // A Server Action por prop muda de identidade a cada revalidação: fora das dependências do efeito.
  const carregarAgora = useRef(carregar);
  useEffect(() => {
    carregarAgora.current = carregar;
  });

  // A empresa escolhida traz os colaboradores e os horários de trabalho dela.
  useEffect(() => {
    if (!empresa) return;
    let vivo = true;
    iniciar(async () => {
      const r = await carregarAgora.current(empresa);
      if (!vivo) return;
      if ("erro" in r) {
        setErro(r.erro);
        setColaboradores([]);
        setHorarios([]);
        return;
      }
      setErro(null);
      setColaboradores(r.colaboradores);
      setHorarios(r.horarios);
      setPessoas((antes) => antes.filter((p) => r.colaboradores.some((c) => c.value === p)));
      const primeiro = r.horarios[0];
      setHorarioId(primeiro?.id ?? "");
      setDias(diasDoHorario(primeiro?.dias));
    });
    return () => {
      vivo = false;
    };
  }, [empresa]);

  const trocarHorario = (id: string) => {
    setHorarioId(id);
    const h = horarios.find((x) => x.id === id);
    if (h) setDias(diasDoHorario(h.dias));
  };

  const porPessoa = useMemo(
    () => diasDaEscala({ de: periodo.de, ate: periodo.ate, dias, feriados: new Set(), lancarFolgas, noFeriado: "folga" }).length,
    [periodo, dias, lancarFolgas],
  );
  const longo = diasNoPeriodo(periodo.de, periodo.ate) > MAX_DIAS_DA_ESCALA;
  const horario = horarios.find((h) => h.id === horarioId);

  return (
    <ModalDoDp2 titulo="Montar escala" acao={montar} rotulo="Montar escala" fecharHref={fecharHref}>
      <div className="space-y-4">
        <input type="hidden" name="companyId" value={empresa} />
        {pessoas.map((p) => (
          <input key={p} type="hidden" name="personId" value={p} />
        ))}
        {dias.map((marcado, i) => (marcado ? <input key={i} type="hidden" name="dia" value={i} /> : null))}
        {lancarFolgas && <input type="hidden" name="lancarFolgas" value="1" />}

        {!empresaFixa && (
          <CampoForm label="Empresa" htmlFor="esc-empresa" required>
            <EscolhaComBusca id="esc-empresa" opcoes={empresas} value={empresa} onChange={(v) => setEmpresa(v)} avatar placeholder="Digite o nome da empresa…" required mensagemObrigatoria="Escolha a empresa." />
          </CampoForm>
        )}
        <CampoForm
          label="Colaboradores"
          htmlFor="esc-pessoas"
          required
          helper={empresa ? (carregando ? "Carregando os colaboradores da empresa…" : colaboradores.length === 0 ? "Nenhum colaborador ativo nesta empresa." : undefined) : "Escolha a empresa primeiro."}
        >
          <EscolhaMultipla id="esc-pessoas" opcoes={colaboradores} valores={pessoas} onChange={setPessoas} placeholder="Digite o nome…" />
        </CampoForm>
        <FieldGrid columns="sm:grid-cols-2">
          <CampoForm label="Período" htmlFor="esc-periodo" required error={longo ? `Até ${MAX_DIAS_DA_ESCALA} dias por vez.` : undefined}>
            <CampoPeriodo id="esc-periodo" nomeDe="de" nomeAte="ate" de={periodo.de} ate={periodo.ate} onChange={(p) => setPeriodo(p)} aria-label="Período da escala" />
          </CampoForm>
          <CampoForm
            label="Horário"
            htmlFor="esc-horario"
            helper={empresa && !carregando && horarios.length === 0 ? "Cadastre os horários em DP › Configuração da empresa." : horario ? `${textoDoHorario(horario.entrada, horario.saida)} · os dias da semana vêm do horário` : undefined}
          >
            <Select id="esc-horario" name="horarioId" value={horarioId} onChange={(e) => trocarHorario(e.target.value)} disabled={horarios.length === 0}>
              <option value="">Sem horário (só o dia)</option>
              {horarios.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.nome} · {textoDoHorario(h.entrada, h.saida)}
                </option>
              ))}
            </Select>
          </CampoForm>
        </FieldGrid>
        <fieldset>
          <legend className="text-label font-medium text-fg mb-1.5">Dias da semana</legend>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            {DIAS_DA_SEMANA.map((rotulo, i) => (
              <Checkbox
                key={rotulo}
                id={`esc-dia-${i}`}
                label={rotulo}
                checked={dias[i]}
                onChange={() => setDias((antes) => antes.map((v, j) => (j === i ? !v : v)))}
              />
            ))}
          </div>
        </fieldset>
        <FieldGrid columns="sm:grid-cols-2">
          <CampoForm label="Folgas" htmlFor="esc-folgas">
            <Checkbox id="esc-folgas" label="Lançar folga nos outros dias da semana" checked={lancarFolgas} onChange={() => setLancarFolgas((v) => !v)} />
          </CampoForm>
          <CampoForm label="Feriados do calendário" htmlFor="esc-feriado" helper="Os feriados de Cadastros › Feriados; o dia fica marcado como feriado.">
            <Select id="esc-feriado" name="noFeriado" defaultValue="folga">
              <option value="folga">Folga no feriado</option>
              <option value="trabalha">Trabalha no feriado</option>
            </Select>
          </CampoForm>
        </FieldGrid>
        <CampoForm label="Observações" htmlFor="esc-notas">
          <Input id="esc-notas" name="notes" maxLength={2000} />
        </CampoForm>
        {erro && <Aviso>{erro}</Aviso>}
        {pessoas.length > 0 && porPessoa > 0 && (
          <p className="text-helper text-fg-muted" aria-live="polite">
            {porPessoa} {porPessoa === 1 ? "dia" : "dias"} por colaborador, {porPessoa * pessoas.length} no total. Dia que já tem escala fica como está; dia de trabalho nas férias gravadas no DP fica de fora.
          </p>
        )}
      </div>
    </ModalDoDp2>
  );
}
