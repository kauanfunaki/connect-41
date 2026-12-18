import Link from "next/link";
import { ArrowRight, GraduationCap, Lock, Star } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";
import { ParesRotuloValor } from "@/components/ui/ParesRotuloValor";
import { ListaComTitulo } from "@/components/shared/ListaComTitulo";
import { COLUNA_PELO_CONTEUDO, TabelaPadrao } from "@/components/shared/ListaResponsiva";
import { PrazoDaLinha, situacaoDoPrazo } from "@/components/shared/PrazoDaLinha";
import { SITUACAO_DO_PARTICIPANTE } from "@/components/pessoas/rotulosDoDP";
import { formatarNumero, formatCalendarDate, maskCpf } from "@/lib/format";
import type { AvaliacaoNaFicha, ContratoNaFicha, LinhaDoDp, TreinamentoNaFicha } from "@/lib/pessoas/fichaDoDpServidor";

/** As colunas da ficha da pessoa, as mesmas dos outros cartões da página. */
const GRADE = "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-8 gap-y-4";
const TITULO = "text-section font-semibold text-fg";

/**
 * O resumo do contrato do DP na aba Trabalho da ficha (09/12/2026, MEL-1280,
 * escolha F1): só leitura, com "Abrir o contrato no DP". Um dono por dado
 * (X1): o que é do trabalho se edita no contrato.
 */
export function ContratoDoDpNaFicha({ contrato }: { contrato: ContratoNaFicha | null }) {
  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <h2 className={TITULO}>Contrato no DP</h2>
        {contrato?.href && (
          <Button href={contrato.href} variant="secondary" size="sm">
            Abrir o contrato no DP
          </Button>
        )}
      </div>
      {contrato ? (
        <ParesRotuloValor
          disposicao="grade"
          colunas={GRADE}
          leitura
          vazio="—"
          pares={[
            { rotulo: "Categoria", valor: contrato.categoria, className: "sm:col-span-2" },
            {
              rotulo: "Salário",
              valor: !contrato.salario ? false : "restrito" in contrato.salario ? (
                <span className="inline-flex items-center gap-1.5 text-fg-muted" title={contrato.salario.restrito}>
                  <Lock size={12} aria-hidden /> Restrito
                </span>
              ) : (
                <span className="tabular-nums">{contrato.salario.texto}</span>
              ),
            },
            { rotulo: "Horário", valor: contrato.horario },
            { rotulo: "Centro de custo", valor: contrato.centroDeCusto },
            { rotulo: "Dependentes no IRRF", valor: String(contrato.dependentesIrrf) },
          ]}
        />
      ) : (
        <VazioDeSecao>A pessoa ainda não tem contrato no DP. O salário, o horário e a categoria passam a aparecer aqui quando o DP criar o contrato.</VazioDeSecao>
      )}
    </Card>
  );
}

/** As linhas de resumo com destino (F2, F3): o dado e para onde ir. */
export function LinhasDoDpNaFicha({ linhas }: { linhas: LinhaDoDp[] }) {
  if (linhas.length === 0) return null;
  return (
    <ListaComTitulo titulo="No DP" dica="O que o DP tem desta pessoa, com o caminho para a tela de cada assunto.">
      <ul className="divide-y divide-border">
        {linhas.map((l) => (
          <li key={l.chave} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5">
            <span className="text-ui font-medium text-fg min-w-40">{l.rotulo}</span>
            <span className={`text-ui min-w-0 flex-1 ${l.atencao ? "text-warning-fg" : "text-fg-secondary"}`}>{l.resumo}</span>
            {l.destino && (
              <Button href={l.destino.href} variant="link" size="sm">
                {l.destino.rotulo} <ArrowRight size={12} aria-hidden />
              </Button>
            )}
          </li>
        ))}
      </ul>
    </ListaComTitulo>
  );
}

const PARENTESCO: Record<string, string> = {
  FILHO: "Filho(a)",
  ENTEADO: "Enteado(a)",
  CONJUGE: "Cônjuge",
  COMPANHEIRO: "Companheiro(a)",
  PAIS: "Pai / Mãe",
  OUTRO: "Outro",
};

/** Os dependentes, só leitura (D1: moram no DP), com "Editar no DP". */
export function DependentesNaFicha({
  dependentes,
  editarHref,
}: {
  dependentes: { id: string; name: string; relationship: string; birthDate: Date | null; cpf: string | null; isIRDependent: boolean; isSalarioFamilia: boolean }[];
  editarHref: string | null;
}) {
  if (dependentes.length === 0 && !editarHref) return null;
  return (
    <ListaComTitulo
      titulo="Dependentes"
      contagem={dependentes.length}
      dica="Os dependentes são cadastrados no DP (o contrato conta os do IRRF e do salário-família sozinho); aqui ficam só para leitura."
      acao={
        editarHref ? (
          <Button href={editarHref} variant="secondary" size="xs">
            Editar no DP
          </Button>
        ) : undefined
      }
    >
      {dependentes.length === 0 ? (
        <VazioDeSecao className="p-4">Nenhum dependente.</VazioDeSecao>
      ) : (
        <ul className="divide-y divide-border">
          {dependentes.map((d) => (
            <li key={d.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
              <div className="min-w-0">
                <p className="text-body text-fg">{d.name}</p>
                <p className="text-helper text-fg-muted mt-0.5">
                  {PARENTESCO[d.relationship] ?? d.relationship}
                  {d.birthDate && ` · ${formatCalendarDate(d.birthDate)}`}
                  {d.cpf && ` · CPF ${maskCpf(d.cpf)}`}
                </p>
              </div>
              {/* IR e salário-família classificam o dependente: categoria, então `Badge`. */}
              <div className="flex gap-1.5 flex-shrink-0">
                {d.isIRDependent && <Badge variant="info">IR</Badge>}
                {d.isSalarioFamilia && <Badge variant="neutral">Salário-família</Badge>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </ListaComTitulo>
  );
}

const ROTULOS_DA_VALIDADE = { vencido: "Vencido", longe: "Em dia", semData: "—" };
const ROTULOS_DO_PRAZO = { vencido: "Prazo vencido", longe: "No prazo", semData: "—" };
const ATENCAO_EM_DIAS = 30;

/**
 * A aba Desenvolvimento da ficha (09/12/2026, MEL-1280, escolha X24): os
 * treinamentos, com o "Válido até", e as avaliações, com a média e o prazo de
 * melhoria. Eram duas páginas à parte, sem a validade e sem a média. Selo só
 * no vencido e no perto de vencer (X20), pelo `PrazoDaLinha`.
 */
export function DesenvolvimentoNaFicha({ treinamentos, avaliacoes }: { treinamentos: TreinamentoNaFicha[] | null; avaliacoes: AvaliacaoNaFicha[] | null }) {
  const agora = new Date();
  if (!treinamentos && !avaliacoes) {
    return (
      <Card className="p-5">
        <VazioDeSecao>Treinamentos e avaliações são das telas do DP que o seu setor não usa.</VazioDeSecao>
      </Card>
    );
  }
  return (
    <div className="space-y-4">
      {treinamentos && (
        <ListaComTitulo titulo="Treinamentos" contagem={treinamentos.length} dica="As turmas de que a pessoa participou. A validade conta da data da turma, pelo prazo do treinamento.">
          {treinamentos.length === 0 ? (
            <VazioDeSecao icone={<GraduationCap />} className="p-4">
              Nenhum treinamento ainda. Aparece aqui quando a pessoa entra numa turma.
            </VazioDeSecao>
          ) : (
            <TabelaPadrao className="rounded-t-none border-x-0 border-b-0">
              <table className="w-full">
                <thead>
                  <tr>
                    <th>Treinamento</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Turma</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Situação</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Válido até</th>
                  </tr>
                </thead>
                <tbody>
                  {treinamentos.map((t) => (
                    <tr key={t.id} className="relative">
                      <td>
                        <Link href={t.href} className="font-medium text-fg hover:text-brand after:absolute after:inset-0 after:content-['']">
                          {t.nome}
                        </Link>
                      </td>
                      <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{t.turma}</td>
                      <td className={`${COLUNA_PELO_CONTEUDO} text-fg-secondary`}>{SITUACAO_DO_PARTICIPANTE[t.status as keyof typeof SITUACAO_DO_PARTICIPANTE] ?? t.status}</td>
                      <td className={COLUNA_PELO_CONTEUDO}>
                        <span className="inline-flex items-center gap-2">
                          {t.validoAte && <span className="tabular-nums">{formatCalendarDate(t.validoAte)}</span>}
                          <PrazoDaLinha situacao={situacaoDoPrazo(t.validoAte, agora, ATENCAO_EM_DIAS)} rotulos={t.validoAte ? ROTULOS_DA_VALIDADE : { ...ROTULOS_DA_VALIDADE, semData: "Não vence" }} />
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TabelaPadrao>
          )}
        </ListaComTitulo>
      )}
      {avaliacoes && (
        <ListaComTitulo titulo="Avaliações" contagem={avaliacoes.length} dica="As avaliações de desempenho da pessoa nos ciclos, com a média das notas e o prazo do plano de melhoria.">
          {avaliacoes.length === 0 ? (
            <VazioDeSecao icone={<Star />} className="p-4">
              Nenhuma avaliação ainda. Aparece aqui quando a pessoa é avaliada num ciclo.
            </VazioDeSecao>
          ) : (
            <TabelaPadrao className="rounded-t-none border-x-0 border-b-0">
              <table className="w-full">
                <thead>
                  <tr>
                    <th>Ciclo</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Avaliada em</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Média</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Prazo de melhoria</th>
                  </tr>
                </thead>
                <tbody>
                  {avaliacoes.map((a) => (
                    <tr key={a.id} className="relative">
                      <td>
                        <Link href={a.href} className="font-medium text-fg hover:text-brand after:absolute after:inset-0 after:content-['']">
                          {a.ciclo}
                        </Link>
                      </td>
                      <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{a.data}</td>
                      <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{a.media === null ? "—" : formatarNumero(a.media, 2)}</td>
                      <td className={COLUNA_PELO_CONTEUDO}>
                        <span className="inline-flex items-center gap-2">
                          {a.prazo && <span className="tabular-nums">{formatCalendarDate(a.prazo)}</span>}
                          <PrazoDaLinha situacao={situacaoDoPrazo(a.prazo, agora, ATENCAO_EM_DIAS)} rotulos={ROTULOS_DO_PRAZO} />
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TabelaPadrao>
          )}
        </ListaComTitulo>
      )}
    </div>
  );
}
