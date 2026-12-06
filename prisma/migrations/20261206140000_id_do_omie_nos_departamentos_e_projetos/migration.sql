-- O código do Omie nos centros de custo (departamentos) e nos projetos
-- (06/12/2026, MEL-1150, seção 8 A do paralelo BPO × Omie): a leitura passa a
-- trazer os departamentos e os projetos do Omie e casar cada um pelo código.
-- Só colunas novas, nulas: nada muda nas linhas que já existem.
-- AlterTable
ALTER TABLE `finance_projects` ADD COLUMN `omieCode` VARCHAR(40) NULL;

-- AlterTable
ALTER TABLE `cost_centers` ADD COLUMN `omieCode` VARCHAR(40) NULL;

-- CreateIndex
CREATE UNIQUE INDEX `finance_projects_companyId_omieCode_key` ON `finance_projects`(`companyId`, `omieCode`);

-- CreateIndex
CREATE UNIQUE INDEX `cost_centers_companyId_omieCode_key` ON `cost_centers`(`companyId`, `omieCode`);
