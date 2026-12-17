-- Regras das pastas para os outros robôs da pasta de rede (17/12/2026, FUN-1420):
-- os ajustes que só valem para alguns tipos de regra. Só acrescenta uma coluna vazia.

-- AlterTable
ALTER TABLE `drive_folder_rules` ADD COLUMN `opcoes` JSON NULL;

