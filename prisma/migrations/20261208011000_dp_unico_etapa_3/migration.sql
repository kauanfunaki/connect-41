-- DP único, etapa 3: o que não tem par no DP 2 (07/12/2026, MIG-1173, docs/DP-UNICO.md).
--
-- A hora extra aprovada em DP › Horas extras vira lançamento (Dp2Evento) na
-- competência do mês, com a origem "HORA_EXTRA" e o id da hora extra em
-- `origemId`: é o que impede a mesma hora extra de entrar duas vezes. Só uma
-- coluna nova, nula, e o índice dela; nada é apagado.
--
-- A carga do VR e do VA como rubrica fixa do contrato não é migration: é o
-- script scripts/dp-unico-etapa-3.ts (--previa e --aplicar), depois do deploy.

-- AlterTable
ALTER TABLE `dp2_eventos` ADD COLUMN `origemId` VARCHAR(36) NULL;

-- CreateIndex
CREATE INDEX `dp2_eventos_origemId_idx` ON `dp2_eventos`(`origemId`);
