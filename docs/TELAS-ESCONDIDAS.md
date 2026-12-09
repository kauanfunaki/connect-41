# Telas escondidas: testar na 41 Tech sem mostrar tela pela metade

**Desde:** 09/12/2026 · **Item:** FUN-1169 · **Decisão:** Kauan, 07/12/2026

Os testes continuam no escritório **41 Tech**, na produção, porque só lá estão as integrações reais
(eSocial, Omie, WhatsApp, Serpro, Hub, InfoSimples, o motor SPED) e os volumes de verdade. O que não está
pronto fica **escondido de quem não testa**.

## Quem testa

**A Tech e o Super Admin** (`passaPelaManutencao`, em `src/lib/manutencao/regras.ts`). Quem é do setor Tech
passa, seja qual for o papel. O administrador (ADMIN), o coordenador e a Diretoria de fora da Tech **não**
passam. Até 09/12/2026 o ADMIN passava; saiu porque o teste agora acontece na produção.

O administrador continua colocando e tirando a manutenção e ligando as telas em Configurações › Setores e
módulos. Ele só não abre a tela bloqueada nem a tela nova que ainda está só na Tech.

## As duas telas escondidas

A regra mora em `src/lib/telasEscondidas.ts` e vale no menu do setor, no menu Geral, na busca (Ctrl+K), nas
telas fixadas e nas listas de telas do setor, do grupo e da área.

### Tela em Bloqueio (Telas em manutenção)

- Some do menu de quem não testa. Quem testa vê a chave inglesa no item.
- O endereço direto continua mostrando o **aviso de manutenção** (o proxy reescreve para `/manutencao`).
- A Tech e o Super Admin entram pelo "Abrir para testar" do aviso. O administrador de fora da Tech vê, no
  aviso, só o "Liberar a tela".
- A tela **Em teste** não some: ela abre para todos, com a faixa e o "Contar o que achou".

### Tela nova: nasce só na Tech

Toda tela nova entra no catálogo (`src/lib/module-catalog.ts`) assim:

```ts
{
  code: "fiscal_nova_tela", label: "Nova tela", sectorCode: "tech", setorDeDestino: "fiscal",
  description: "…", defaultEnabled: true, icon: "…", group: "…",
},
```

- `sectorCode: "tech"`: para o menu, a busca e a porta da tela, ela é uma tela da Tech. Os outros setores
  não a veem, e o endereço direto responde "não encontrada".
- `setorDeDestino`: o setor que vai usá-la. Enquanto a tela não for ligada a nenhum setor além da Tech, ela
  some também para o administrador e a Diretoria de fora da Tech (que enxergam todos os setores), e a porta
  da tela (`abrirTelaDoModulo` / `podeNoModulo`) recusa. Por isso a página da tela nova **tem de** usar
  `abrirTelaDoModulo`, e as ações, `podeNoModulo`.
- Em Configurações › Setores e módulos, a tela aparece no setor Tech com o selo **"Só na Tech"**.
- Tela nova não é `fixedSector` (tela fixa não muda de dono e não teria como ser liberada) nem tela do
  menu Geral.

**Liberar num escritório:** em Configurações › Setores e módulos, setor Tech, ligue a tela ao setor de
destino pelo **"Compartilhar"** (a Tech continua vendo) ou pelo **"Mover para…"** (sai da Tech). A partir
daí, vale a regra de sempre do setor.

**Liberar em todos os escritórios:** um PR troca o `sectorCode` pelo setor de destino e apaga o
`setorDeDestino`. Quem já tinha movido a tela fica como estava; quem tinha compartilhado passa a ter a tela
no setor de destino, e a Tech deixa de vê-la.

As telas que já existiam ficam onde estão: nenhuma tem `setorDeDestino`, e nada muda para elas.

## O que não se esconde sozinho

- Início, Empresas, Configurações e as telas do Geral sem módulo (Cadastros, Transferências, Quadro de
  tarefas, Agenda) não entram em manutenção.
- Mudança dentro de uma tela em uso (aba, botão, campo) não se esconde. Nesses casos, ou a tela inteira vai
  para Em teste, ou a mudança espera estar pronta.

## Regra para o PR

**Todo PR diz, no corpo, quais telas entram escondidas**, numa seção própria:

```md
## Telas escondidas
- Só na Tech: `fiscal_nova_tela` (Nova tela) — vai para o Fiscal.
- Em Bloqueio antes do deploy: Documentos fiscais — motivo e previsão.
- Nenhuma.
```

- Tela nova: com `sectorCode: "tech"` e `setorDeDestino`, e o setor de destino escrito no PR.
- Tela que já existe e vai mudar muito: o PR avisa que ela entra em **Bloqueio antes do deploy**, com o
  motivo e a previsão — quem põe é o Kauan, em Configurações › Setores e módulos.
- PR que libera uma tela em todos os escritórios (troca o `sectorCode` e apaga o `setorDeDestino`) também
  entra nesta seção.
- Sem tela escondida, a seção diz "Nenhuma".

## Testar com perfil de um setor

A conta de administrador vê tudo. Funcionalidade que depende de setor ou de papel é testada também com os
perfis de teste da 41 Tech (um setor, dois setores, coordenador), com e-mail `@exemplo.invalido`, inativos
fora do teste. A senha fica no gerenciador de senhas, nunca no Controle interno nem no chat.

Os testes automáticos destas regras estão em `src/lib/telasEscondidas.test.ts`, com os perfis simulados:
um setor, dois setores, coordenador, Tech, administrador da Tech, administrador de fora da Tech, Diretoria
e Super Admin.
