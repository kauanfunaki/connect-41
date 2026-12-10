-- Contrapartes do cadastro do Omie (09/12/2026, BUG-1294).
--
-- O seletor do novo lançamento (Lançamentos e "Incluir no Omie") lista as
-- contrapartes da empresa (`finance_counterparties`). Numa empresa lida do Omie,
-- a leitura das contas só criava a contraparte de quem tinha título na janela:
-- o cliente ou fornecedor cadastrado no Omie sem título não aparecia. Agora a
-- leitura espelha o cadastro inteiro e guarda o código do Omie de cada um, que
-- o "Incluir no Omie" usa para gravar.
--
-- Só aditiva: uma coluna anulável e um índice.

-- AlterTable
ALTER TABLE `finance_counterparties` ADD COLUMN `omieCode` VARCHAR(30) NULL;

-- CreateIndex
CREATE INDEX `finance_counterparties_tenantId_companyId_omieCode_idx` ON `finance_counterparties`(`tenantId`, `companyId`, `omieCode`);
