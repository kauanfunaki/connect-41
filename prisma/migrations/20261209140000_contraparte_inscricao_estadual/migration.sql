-- Cadastro de clientes e fornecedores: inscrição estadual, contribuinte do ICMS
-- e optante do Simples (09/12/2026, MEL-1295). Só colunas novas e opcionais:
-- as fichas que já existem ficam com os três campos em branco ("não informado").

-- AlterTable
ALTER TABLE `finance_counterparties` ADD COLUMN `icmsTaxpayer` VARCHAR(1) NULL,
    ADD COLUMN `simplesNacional` VARCHAR(1) NULL,
    ADD COLUMN `stateRegistration` VARCHAR(20) NULL;
