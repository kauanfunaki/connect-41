-- Gatilho do quadro por data (06/12/2026, MEL-1137): a regra da data, o título
-- e o modelo de tarefa. Nulos no gatilho por evento, que continua igual.

-- AlterTable
ALTER TABLE `gatilhos_do_quadro` ADD COLUMN `modeloId` VARCHAR(191) NULL,
    ADD COLUMN `regraDaData` JSON NULL,
    ADD COLUMN `tituloDaTarefa` VARCHAR(200) NULL;
