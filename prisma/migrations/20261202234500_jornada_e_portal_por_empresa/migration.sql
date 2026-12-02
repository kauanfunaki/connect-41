-- Ajustes Gerais 6I (02/12/2026, FUN-968): a jornada da empresa e as telas do
-- portal liberadas por empresa.
--
-- 1. `companies.diasDeTrabalho`: os dias da semana em que a empresa trabalha
--    ("1,2,3,4", 0 = domingo). Coluna nova anulável; nulo é segunda a sexta,
--    então nenhuma empresa muda até alguém escolher outros dias.
-- 2. `portal_telas_empresa`: a tela do portal liberada ou bloqueada só para uma
--    empresa, por cima da regra do escritório (`portal_telas_bloqueadas`). Sai
--    com a empresa (cascata).
--
-- Rodar ANTES do deploy (`npx prisma migrate deploy`): com o código novo e sem a
-- coluna, toda leitura de empresa cai. Sem a tabela nova, o portal segue com a
-- regra do escritório e a ficha avisa que falta a atualização do banco.

-- AlterTable
ALTER TABLE `companies` ADD COLUMN `diasDeTrabalho` VARCHAR(20) NULL;

-- CreateTable
CREATE TABLE `portal_telas_empresa` (
    `tenantId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `href` VARCHAR(80) NOT NULL,
    `liberada` BOOLEAN NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `portal_telas_empresa_tenantId_idx`(`tenantId`),
    PRIMARY KEY (`companyId`, `href`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `portal_telas_empresa` ADD CONSTRAINT `portal_telas_empresa_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
