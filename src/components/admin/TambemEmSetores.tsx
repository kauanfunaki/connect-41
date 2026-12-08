"use client";

import { Share2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Popover } from "@/components/ui/Popover";
import { SeletorDeSetores } from "@/components/ui/SeletorDeSetores";
import { Switch } from "@/components/ui/Switch";
import { useConfirm } from "@/components/ui/useConfirm";

type Setor = { value: string; label: string; cor?: string; ligado: boolean };

/**
 * "Também em…" de um módulo (21/10/2026): os outros setores que usam a mesma
 * tela, ao lado de "Mover para…". Marcar põe a tela no menu daquele setor e
 * libera quem é dele; desmarcar tira. O setor dono não muda — para isso há o
 * "Mover para…". Grava na hora, com a confirmação de sempre, porque mexe em
 * quem abre a tela.
 *
 * Nas telas com salário do DP (08/12/2026, decisão do Kauan), cada setor ligado
 * ganha, abaixo da lista, o interruptor "Ver salário" — desligado por padrão:
 * o setor abre a tela com o salário e os valores da folha em "Restrito".
 * Ligado, vê quem do setor também tem a permissão de ver salário.
 */
export function TambemEmSetores({
  nome,
  setores,
  disponivel,
  action,
  salario,
}: {
  nome: string;
  /** Os setores ativos, fora o dono. */
  setores: Setor[];
  /** `false` quando a tabela ainda não existe (deploy antes da migration). */
  disponivel: boolean;
  action: (sectorCode: string, ligar: boolean) => Promise<{ error: string } | void>;
  /** Só nas telas com salário: os setores que veem e a troca do interruptor. */
  salario?: { veem: readonly string[]; action: (sectorCode: string, ver: boolean) => Promise<{ error: string } | void> };
}) {
  const { dialog, requestConfirm } = useConfirm();
  if (setores.length === 0) return null;
  const ligados = setores.filter((s) => s.ligado).map((s) => s.value);
  const quantos = ligados.length;

  function pedir(setor: Setor) {
    const ligar = !setor.ligado;
    requestConfirm(
      ligar
        ? {
            title: `Mostrar "${nome}" também em ${setor.label}?`,
            description: `A tela entra no menu de ${setor.label}, e quem é desse setor passa a abrir, com a mesma permissão que tem no setor. O endereço e os dados não mudam.`,
            confirmLabel: "Mostrar",
          }
        : {
            title: `Tirar "${nome}" de ${setor.label}?`,
            description: `A tela sai do menu de ${setor.label}, e quem é só desse setor perde o acesso. Os dados não mudam.`,
            confirmLabel: "Tirar",
            destructive: true,
          },
      () => action(setor.value, ligar)
    );
  }

  function pedirSalario(setor: Setor, ver: boolean) {
    if (!salario) return;
    requestConfirm(
      ver
        ? {
            title: `${setor.label} vê o salário em "${nome}"?`,
            description: `Quem é de ${setor.label} e tem a permissão de ver salário (Configurações › Permissões › Dados sensíveis) passa a ver o salário e os valores da folha nesta tela. Quem não tem a permissão continua vendo "Restrito".`,
            confirmLabel: "Mostrar o salário",
          }
        : {
            title: `Esconder o salário de ${setor.label} em "${nome}"?`,
            description: `Quem é só de ${setor.label} passa a ver "Restrito" no salário e nos valores da folha desta tela. O resto da tela continua aberto.`,
            confirmLabel: "Esconder",
          },
      () => salario.action(setor.value, ver)
    );
  }

  return (
    <>
      <Popover
        align="right"
        width={280}
        aria-label={`Outros setores que usam ${nome}`}
        trigger={({ open, toggle }) => (
          <Button
            variant="secondary"
            size="xs"
            onClick={toggle}
            aria-expanded={open}
            disabled={!disponivel}
            title={disponivel ? undefined : "Ainda não dá para salvar: falta atualizar o banco (migration)."}
            className="whitespace-nowrap"
          >
            <Share2 size={12} /> {quantos > 0 ? `Compartilhado com ${quantos}` : "Compartilhar"}
          </Button>
        )}
      >
        {({ close }) => (
          <>
          {/* O seletor de setores padrão (25/11/2026, melhoria-812), sem "Todos" e
              "Nenhum": cada setor grava na hora, com a confirmação de sempre. */}
          <SeletorDeSetores
            rotulo="Também em"
            estiloDoRotulo="painel"
            todosENenhum={false}
            opcoes={setores.map((s) => ({ value: s.value, label: s.label, cor: s.cor }))}
            valor={ligados}
            onChange={(novos) => {
              const mudou = setores.find((s) => novos.includes(s.value) !== s.ligado);
              if (!mudou) return;
              close();
              pedir(mudou);
            }}
            classeDaLista="max-h-56"
            className="p-1"
          />
          {salario && ligados.length > 0 && (
            <div className="mt-1 border-t border-border px-1 pt-2.5 pb-1">
              <p className="c41-rotulo px-1">Ver salário</p>
              <ul className="mt-1.5 flex flex-col gap-1">
                {setores
                  .filter((s) => s.ligado)
                  .map((s) => (
                    <li key={s.value} className="px-1">
                      <Switch
                        size="sm"
                        checked={salario.veem.includes(s.value)}
                        onCheckedChange={(ver) => {
                          close();
                          pedirSalario(s, ver);
                        }}
                        rotulo={s.label}
                        aria-label={`${s.label} vê o salário`}
                      />
                    </li>
                  ))}
              </ul>
              <p className="mt-1.5 px-1 text-fs-1 text-fg-muted">Desligado, o setor vê “Restrito”. Ligado, só quem tem a permissão de ver salário vê.</p>
            </div>
          )}
          </>
        )}
      </Popover>
      {dialog}
    </>
  );
}
