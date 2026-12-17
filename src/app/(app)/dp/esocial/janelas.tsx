// As janelas dos eventos do eSocial (09/12/2026, MEL-1280, escolha E2): uma
// por evento do menu "Gerar evento ▾", aberta por `?gerar=`. As ações são as
// de antes (só mudaram de lugar): cada uma confere o acesso, grava na
// Auditoria e devolve o resultado, que vai no aviso rápido.

import { CampoForm } from "@/components/ui/CampoForm";
import { CampoData } from "@/components/ui/CampoData";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { CamposDaCat, CamposDaCondicaoAmbiental, CamposDoAso } from "@/components/dp2/FormulariosDeSst";
import { CamposDoS1070, CamposDoS2190, CamposDoS2231, CamposDoS2500, CamposDoS2501 } from "@/components/dp2/EventosDeProcessos";
import { MOTIVOS_DE_AFASTAMENTO, TIPOS_DE_REINTEGRACAO } from "@/lib/dp2/esocial/naoPeriodicos";
import type { AcaoDoDp2 } from "@/components/dp2/Formulario";
import {
  gerarAdmissaoAction,
  gerarAfastamentoAction,
  gerarAlteracaoAction,
  gerarAsoAction,
  gerarCatAction,
  gerarCondicaoAmbientalAction,
  gerarReintegracaoAction,
  gerarTerminoSemVinculoAction,
} from "../actions";
import {
  gerarCessaoAction,
  gerarProcessoS1070Action,
  gerarProcessoTrabalhistaAction,
  gerarRegistroPreliminarAction,
  gerarTributosDoProcessoAction,
} from "../acoes/eventosDeProcessos";
import { JanelaDoEvento } from "./JanelaDoEvento";
import { CampoDoColaborador, type PessoaDoEvento } from "./CampoDoColaborador";
import { nomeDoEvento } from "./catalogo";
import { CampoComMascara } from "@/components/dp2/CampoComMascara";

const GRADE = "grid gap-4 sm:grid-cols-2";
/** As janelas com grade de colar do Excel (S-1070, S-2500, S-2501): largas para a grade caber sem rolar de lado (15/12/2026, MEL-1349). */
const LARGURA_COM_GRADE = "max-w-5xl";

export type DadosDasJanelas = {
  companyId: string;
  /** Com contrato no DP e não desligados. */
  comContrato: PessoaDoEvento[];
  /** Empregados desligados (S-2298). */
  desligados: PessoaDoEvento[];
  /** Sócio, autônomo e estagiário com contrato (S-2399). */
  semVinculo: PessoaDoEvento[];
  medicos: { id: string; nome: string; crm: string; uf: string }[];
  ambientes: { id: string; nome: string; agentes: string }[];
};

type Janela = { titulo: string; acao: AcaoDoDp2; apoio?: string; campos: React.ReactNode; largura?: string };

function janelaDe(chave: string, d: DadosDasJanelas, escolhida: string | null): Janela | null {
  switch (chave) {
    case "S-2200":
      return {
        titulo: nomeDoEvento("S-2200"),
        acao: gerarAdmissaoAction,
        apoio: "A admissão no eSocial sai do contrato do DP (S-2300 para sócio, autônomo e estagiário). Gerada de novo, substitui a que ainda não foi enviada.",
        largura: "max-w-lg",
        campos: <CampoDoColaborador id="adm_personId" pessoas={d.comContrato} escolhida={escolhida} />,
      };
    case "S-2206":
      return {
        titulo: "Alteração contratual · S-2206",
        acao: gerarAlteracaoAction,
        apoio: "O que mudou no contrato do DP (salário, cargo, horário). Para sócio, autônomo e estagiário sai o S-2306.",
        campos: (
          <div className={GRADE}>
            <CampoDoColaborador id="alt_personId" pessoas={d.comContrato} escolhida={escolhida} className="sm:col-span-2" />
            <CampoForm label="Vale a partir de" htmlFor="dataAlteracao" required>
              <CampoData id="dataAlteracao" name="dataAlteracao" required />
            </CampoForm>
            <CampoForm label="O que mudou" htmlFor="descricao">
              <Input id="descricao" name="descricao" maxLength={150} placeholder="Reajuste da convenção coletiva" />
            </CampoForm>
          </div>
        ),
      };
    case "S-2230":
      return {
        titulo: nomeDoEvento("S-2230"),
        acao: gerarAfastamentoAction,
        campos: (
          <div className="flex flex-col gap-4">
            <div className={GRADE}>
              <CampoDoColaborador id="afa_personId" pessoas={d.comContrato} escolhida={escolhida} className="sm:col-span-2" />
              <CampoForm label="Motivo" htmlFor="motivo" className="sm:col-span-2" dica="Tabela 18 do eSocial. Outro código fica em “Outro motivo”, embaixo.">
                <Select id="motivo" name="motivo" defaultValue="03">
                  {MOTIVOS_DE_AFASTAMENTO.map(([k, r]) => (
                    <option key={k} value={k}>
                      {`${r} (${k})`}
                    </option>
                  ))}
                </Select>
              </CampoForm>
              <CampoForm label="Início" htmlFor="inicio" required>
                <CampoData id="inicio" name="inicio" required />
              </CampoForm>
              <CampoForm label="Fim" htmlFor="fim" dica="Sem fim, o afastamento fica em aberto; quando a pessoa voltar, gere de novo com o fim.">
                <CampoData id="fim" name="fim" />
              </CampoForm>
              <CampoForm label="Observação" htmlFor="observacao" className="sm:col-span-2">
                <Input id="observacao" name="observacao" maxLength={255} />
              </CampoForm>
            </div>
            <BlocoRecolhivel titulo="Outro motivo" resumo="Um código da Tabela 18 fora da lista">
              <CampoForm label="Código do motivo" htmlFor="motivoOutro" dica="Dois dígitos da Tabela 18; substitui o motivo escolhido acima.">
                <CampoComMascara id="motivoOutro" name="motivoOutro" mascara="digitos" maxDigitos={2} />
              </CampoForm>
            </BlocoRecolhivel>
          </div>
        ),
      };
    case "S-2298":
      return {
        titulo: nomeDoEvento("S-2298"),
        acao: gerarReintegracaoAction,
        apoio: "Quando o eSocial aceitar, o desligamento sai da ficha e a pessoa volta à folha a partir do início dos efeitos financeiros.",
        campos: (
          <div className="flex flex-col gap-4">
            <div className={GRADE}>
              <CampoDoColaborador id="rei_personId" rotulo="Colaborador desligado" pessoas={d.desligados} escolhida={escolhida} className="sm:col-span-2" />
              <CampoForm label="Tipo" htmlFor="tipoReintegracao" className="sm:col-span-2">
                <Select id="tipoReintegracao" name="tipoReintegracao" defaultValue="1">
                  {TIPOS_DE_REINTEGRACAO.map(([k, r]) => (
                    <option key={k} value={k}>
                      {r}
                    </option>
                  ))}
                </Select>
              </CampoForm>
              <CampoForm label="Retorno ao trabalho" htmlFor="retorno" required>
                <CampoData id="retorno" name="retorno" required />
              </CampoForm>
              <CampoForm label="Início dos efeitos financeiros" htmlFor="efeito" dica="Em branco, o próprio retorno.">
                <CampoData id="efeito" name="efeito" />
              </CampoForm>
            </div>
            <BlocoRecolhivel titulo="Processo ou anistia" resumo="Número do processo judicial ou a lei de anistia">
              <div className={GRADE}>
                <CampoForm label="Processo judicial" htmlFor="processo" dica="Na reintegração judicial: 20 algarismos.">
                  <CampoComMascara id="processo" name="processo" mascara="digitos" maxDigitos={20} />
                </CampoForm>
                <CampoForm label="Lei de anistia" htmlFor="leiAnistia" dica="Na anistia: número e ano (ex.: 8878/1994).">
                  <Input id="leiAnistia" name="leiAnistia" maxLength={13} />
                </CampoForm>
              </div>
            </BlocoRecolhivel>
          </div>
        ),
      };
    case "S-2399":
      return {
        titulo: nomeDoEvento("S-2399"),
        acao: gerarTerminoSemVinculoAction,
        apoio: "O fim do sócio, do autônomo ou do estagiário, sem verbas rescisórias: o último pagamento sai na folha do mês. Quando o eSocial aceitar, a saída entra na ficha.",
        largura: "max-w-lg",
        campos: (
          <div className="grid gap-4">
            <CampoDoColaborador id="ter_personId" rotulo="Trabalhador" pessoas={d.semVinculo} escolhida={escolhida} />
            <CampoForm label="Data do término" htmlFor="termino" required>
              <CampoData id="termino" name="termino" required />
            </CampoForm>
          </div>
        ),
      };
    case "S-2220":
      return { titulo: nomeDoEvento("S-2220"), acao: gerarAsoAction, campos: <CamposDoAso pessoas={d.comContrato} escolhida={escolhida} medicos={d.medicos} /> };
    case "S-2240":
      return { titulo: nomeDoEvento("S-2240"), acao: gerarCondicaoAmbientalAction, campos: <CamposDaCondicaoAmbiental pessoas={d.comContrato} escolhida={escolhida} ambientes={d.ambientes} /> };
    case "S-2210":
      return { titulo: "Acidente de trabalho (CAT) · S-2210", acao: gerarCatAction, campos: <CamposDaCat pessoas={d.comContrato} escolhida={escolhida} /> };
    case "S-1070":
      return {
        titulo: "Processo administrativo ou judicial · S-1070",
        acao: gerarProcessoS1070Action,
        apoio: "O processo da empresa que suspende tributo ou FGTS. Vai para a fila com as pendências do leiaute.",
        largura: LARGURA_COM_GRADE,
        campos: <CamposDoS1070 companyId={d.companyId} />,
      };
    case "S-2190":
      return {
        titulo: nomeDoEvento("S-2190"),
        acao: gerarRegistroPreliminarAction,
        apoio: "Para registrar a admissão no prazo quando o cadastro completo (S-2200) ainda não está pronto. Sai com CPF, nascimento, admissão, matrícula, categoria e, para empregado, o CBO, o salário e o tipo de contrato.",
        largura: "max-w-lg",
        campos: <CamposDoS2190 pessoas={d.comContrato} escolhida={escolhida} />,
      };
    case "S-2231":
      return { titulo: nomeDoEvento("S-2231"), acao: gerarCessaoAction, campos: <CamposDoS2231 pessoas={d.comContrato} escolhida={escolhida} /> };
    case "S-2500":
      return {
        titulo: nomeDoEvento("S-2500"),
        acao: gerarProcessoTrabalhistaAction,
        apoio: "Para o trabalhador com vínculo no eSocial, sem mudança na admissão nem no desligamento. Reconhecimento de vínculo, mudança de datas, categoria ou unicidade contratual ainda saem pelo eSocial Web.",
        largura: LARGURA_COM_GRADE,
        campos: <CamposDoS2500 pessoas={d.comContrato} escolhida={escolhida} />,
      };
    case "S-2501":
      return {
        titulo: nomeDoEvento("S-2501"),
        acao: gerarTributosDoProcessoAction,
        apoio: "No mês do pagamento da parcela do acordo ou da sentença, depois do S-2500 do mesmo processo. Os valores vêm do cálculo do processo (Tabela 29 para as contribuições).",
        largura: LARGURA_COM_GRADE,
        campos: <CamposDoS2501 pessoas={d.comContrato} escolhida={escolhida} />,
      };
    default:
      return null;
  }
}

/** A janela pedida em `?gerar=`, com o colaborador do `?pessoa=` já escolhido. Nula se a chave não é de evento. */
export function JanelaDoEventoPedido({ chave, dados, pessoa, fecharHref }: { chave: string; dados: DadosDasJanelas; pessoa: string | null; fecharHref: string }) {
  const j = janelaDe(chave, dados, pessoa);
  if (!j) return null;
  return (
    <JanelaDoEvento titulo={j.titulo} apoio={j.apoio} acao={j.acao} fecharHref={fecharHref} largura={j.largura}>
      {j.campos}
    </JanelaDoEvento>
  );
}