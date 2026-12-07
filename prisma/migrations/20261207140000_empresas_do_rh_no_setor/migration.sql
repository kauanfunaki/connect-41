-- As empresas que o setor vê no RH (06/12/2026, MEL-1142, escolha A do ponto 3
-- do "Ajustes Connect"). Só coluna nova, sem carga: nulo mantém o comportamento
-- de hoje (todo setor vê todas as empresas) até o administrador escolher a
-- regra em Setores e módulos › Regras do setor. A marca da empresa do
-- escritório é a companies.isOfficeCompany, da migration de contatos (MEL-1141),
-- que roda antes desta.

-- AlterTable
ALTER TABLE `sectors` ADD COLUMN `hrCompanies` VARCHAR(12) NULL;
