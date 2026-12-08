import { ArrowRight, Contact, Mail, Phone } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Selo } from "@/components/ui/Selo";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";
import { AvatarImage } from "@/components/shared/AvatarImage";
import { ListaComTitulo } from "@/components/shared/ListaComTitulo";
import { formatPhone } from "@/lib/format";
import { corDoPapel, rotuloDoPapel } from "@/lib/contatos/papeis";
import { fraseDoQuadro, quadroAtual, type ResumoDaEmpresa } from "@/lib/colaboradores/resumoDaEmpresa";
import type { ContatoDaEmpresa } from "@/lib/contatos/consultas";

/** Os colaboradores que a ficha mostra — só para quem passa a porta do DP (`veColaboradoresNaFicha`). */
export type ColaboradoresDaFicha = {
  resumo: ResumoDaEmpresa;
  rostos: { id: string; name: string; photoUrl: string | null }[];
};

type Props = {
  companyId: string;
  contatos: ContatoDaEmpresa[];
  /** O "+ Novo contato" já com a empresa escolhida; ausente para quem não cadastra contato. */
  novoContato?: React.ReactNode;
  /** Ausente para quem não é do DP nem tem permissão nele: o grupo some. */
  colaboradores?: ColaboradoresDaFicha | null;
};

function CartaoDoContato({ c }: { c: ContatoDaEmpresa }) {
  return (
    <li className="min-w-0 rounded-md border border-border bg-surface p-3">
      <div className="flex min-w-0 items-center gap-3">
        <AvatarImage src={null} name={c.name} size={36} />
        <div className="min-w-0">
          <p className="truncate text-label font-semibold text-fg" title={c.name}>
            {c.name}
          </p>
          {c.cargo && (
            <p className="truncate text-helper text-fg-muted" title={c.cargo}>
              {c.cargo}
            </p>
          )}
        </div>
      </div>
      {c.papeis.length > 0 && (
        <ul aria-label="Papéis na empresa" className="mt-2 flex flex-wrap gap-1.5">
          {c.papeis.map((p) => (
            <li key={p} className="inline-flex">
              {/* O mesmo selo da lista de Contatos (tema 10A): neutro, com o ponto da área. */}
              <Selo tom="neutro" ponto={corDoPapel(p)}>
                {rotuloDoPapel(p)}
              </Selo>
            </li>
          ))}
        </ul>
      )}
      {(c.email || c.phone) && (
        <div className="mt-2 flex flex-col gap-1 text-ui text-fg-secondary">
          {c.email && (
            <a href={`mailto:${c.email}`} className="inline-flex min-w-0 items-center gap-1.5 hover:text-brand">
              <Mail size={14} aria-hidden className="shrink-0 text-fg-muted" />
              <span className="truncate">{c.email}</span>
            </a>
          )}
          {c.phone && (
            <a href={`tel:${c.phone}`} className="inline-flex items-center gap-1.5 tnum hover:text-brand">
              <Phone size={14} aria-hidden className="shrink-0 text-fg-muted" />
              {formatPhone(c.phone)}
            </a>
          )}
        </div>
      )}
    </li>
  );
}

/**
 * A aba Contatos da ficha da empresa (Notion 07/12/2026, ponto 27, opção A,
 * MEL-1204). Era "Pessoas": nome e "Colaborador"/"Candidato" num cartão sem
 * título. Agora dois grupos com contagem:
 *
 * - **Contatos da empresa** — quem fala pela empresa, do cadastro de Contatos,
 *   em cartões com o cargo, os papéis, o e-mail e o telefone; o "+ Novo
 *   contato" cria o contato já ligado a esta empresa.
 * - **Colaboradores no DP** — o quadro numa linha, com os primeiros rostos e a
 *   situação, e o "Ver no DP". Só para quem é do DP ou tem permissão no setor
 *   (regra do Kauan): para os outros, o grupo nem chega aqui.
 *
 * O candidato saiu da aba: é do Recrutamento, e a vaga já o mostra.
 */
export function CompanyPeopleSection({ companyId, contatos, novoContato, colaboradores }: Props) {
  const quadro = colaboradores ? quadroAtual(colaboradores.resumo) : 0;
  const alemDosRostos = colaboradores ? quadro - colaboradores.rostos.length : 0;
  return (
    <div className="space-y-4">
      <ListaComTitulo
        titulo="Contatos da empresa"
        contagem={contatos.length}
        rotuloDaContagem={contatos.length === 1 ? "1 contato" : `${contatos.length} contatos`}
        acao={
          <>
            <Button href={`/contatos?empresa=${encodeURIComponent(companyId)}`} variant="ghost" size="xs">
              Abrir em Contatos
            </Button>
            {novoContato}
          </>
        }
      >
        {contatos.length === 0 ? (
          <div className="px-4">
            <VazioDeSecao icone={<Contact />}>Ninguém cadastrado ainda. Guarde aqui quem fala pela empresa: o administrativo, o financeiro, quem recebe as guias.</VazioDeSecao>
          </div>
        ) : (
          <ul className="grid gap-3 p-3 sm:grid-cols-2 xl:grid-cols-3">
            {contatos.map((c) => (
              <CartaoDoContato key={c.id} c={c} />
            ))}
          </ul>
        )}
      </ListaComTitulo>

      {colaboradores && (
        <ListaComTitulo
          titulo="Colaboradores no DP"
          contagem={quadro}
          rotuloDaContagem={quadro === 1 ? "1 colaborador no quadro" : `${quadro} colaboradores no quadro`}
          acao={
            <Button href={`/colaboradores-clientes?empresa=${encodeURIComponent(companyId)}`} variant="link">
              Ver no DP <ArrowRight size={14} aria-hidden />
            </Button>
          }
        >
          <div className="flex min-w-0 flex-wrap items-center gap-3 px-3 py-3">
            {colaboradores.rostos.length > 0 && (
              <span aria-hidden className="flex shrink-0 -space-x-2">
                {colaboradores.rostos.map((p) => (
                  <AvatarImage key={p.id} src={p.photoUrl} name={p.name} size={28} className="ring-2 ring-surface" />
                ))}
                {alemDosRostos > 0 && (
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-surface-2 text-micro font-semibold text-fg-muted ring-2 ring-surface tabular-nums">
                    +{alemDosRostos}
                  </span>
                )}
              </span>
            )}
            <span className="min-w-0 text-ui text-fg-secondary">{fraseDoQuadro(colaboradores.resumo)}</span>
          </div>
        </ListaComTitulo>
      )}
    </div>
  );
}
