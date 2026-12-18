-- O plano referencial da Receita para a ECD (18/12/2026, FUN-897): o tipo do
-- plano na empresa base e a conta referencial de cada conta do plano único.
-- Duas colunas novas, opcionais e vazias; nada muda nos dados existentes.
-- AlterTable
ALTER TABLE `contabil_planos` ADD COLUMN `planoReferencial` VARCHAR(2) NULL;

-- AlterTable
ALTER TABLE `contabil_plano_contas` ADD COLUMN `referencial` VARCHAR(60) NULL;
