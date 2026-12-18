-- A miniatura da grade dos Arquivos (18/12/2026, MEL-1478): a chave da miniatura
-- (WebP de até 320 px, no mesmo armazenamento do arquivo) e quando ela foi tentada.
-- Duas colunas novas e nulas; nada muda nos arquivos que já estão lá. Os antigos
-- ganham miniatura pelo scripts/miniaturas-dos-arquivos.ts.
-- AlterTable
ALTER TABLE `drive_files` ADD COLUMN `thumbnailAt` DATETIME(3) NULL,
    ADD COLUMN `thumbnailKey` VARCHAR(255) NULL;
