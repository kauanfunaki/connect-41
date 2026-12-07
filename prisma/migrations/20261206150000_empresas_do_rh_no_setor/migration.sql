-- As empresas que o setor vê no RH (06/12/2026, MEL-1142, escolha A do ponto 3
-- do "Ajustes Connect"). Só colunas novas, sem carga: nulo e false mantêm o
-- comportamento de hoje (todo setor vê todas as empresas) até o administrador
-- escolher a regra em Setores e módulos › Regras do setor.

-- AlterTable
ALTER TABLE `sectors` ADD COLUMN `hrCompanies` VARCHAR(12) NULL;

-- AlterTable
ALTER TABLE `companies` ADD COLUMN `isOffice` BOOLEAN NOT NULL DEFAULT false;
