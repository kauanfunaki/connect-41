-- A assinatura das mensagens automáticas do Atendimento (02/12/2026, Ajustes
-- Gerais 6F, MEL-965): era fixa no código ("Atendimento 41"). Coluna nova e
-- nula (nula usa o texto de antes); não altera registros.
-- AlterTable
ALTER TABLE `atendimento_configs` ADD COLUMN `assinatura` VARCHAR(60) NULL;
