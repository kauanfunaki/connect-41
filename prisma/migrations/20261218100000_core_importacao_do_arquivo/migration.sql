-- De onde veio o extrato (18/12/2026, FUN-1462): o arquivo dos Arquivos que o
-- "Importar dos Arquivos" e o extrato enviado pelo cliente no portal levaram ao
-- Contábil Core. Só coluna nova, nula, sem carga: as importações antigas e o
-- envio do computador ficam sem. O índice responde "já importado" na lista.
-- AlterTable
ALTER TABLE `core_importacoes` ADD COLUMN `driveFileId` VARCHAR(36) NULL;

-- CreateIndex
CREATE INDEX `core_importacoes_empresaId_driveFileId_idx` ON `core_importacoes`(`empresaId`, `driveFileId`);

