-- A situação da inscrição estadual pelo arquivo diário da Receita do PR (16/12/2026, MEL-1371).

-- AlterTable
ALTER TABLE `tenant_societario_configs` ADD COLUMN `ieDoArquivoPr` BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE `ie_leituras` (
    `companyId` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `inscricao` VARCHAR(40) NULL,
    `resultado` VARCHAR(16) NOT NULL,
    `codigo` VARCHAR(8) NULL,
    `mes` VARCHAR(6) NULL,
    `sugestao` VARCHAR(10) NULL,
    `arquivoDe` DATETIME(3) NOT NULL,
    `lidaEm` DATETIME(3) NOT NULL,

    INDEX `ie_leituras_tenantId_resultado_idx`(`tenantId`, `resultado`),
    PRIMARY KEY (`companyId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ie_rodadas` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `chave` VARCHAR(40) NOT NULL,
    `status` VARCHAR(12) NOT NULL DEFAULT 'RODANDO',
    `motivo` VARCHAR(300) NULL,
    `podeAplicar` BOOLEAN NOT NULL DEFAULT false,
    `arquivoDe` DATETIME(3) NULL,
    `linhasAtivos` INTEGER NULL,
    `linhasCancelados` INTEGER NULL,
    `empresas` INTEGER NOT NULL DEFAULT 0,
    `mudaram` INTEGER NOT NULL DEFAULT 0,
    `requestedById` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `finishedAt` DATETIME(3) NULL,

    INDEX `ie_rodadas_tenantId_createdAt_idx`(`tenantId`, `createdAt`),
    UNIQUE INDEX `ie_rodadas_tenantId_chave_key`(`tenantId`, `chave`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `ie_leituras` ADD CONSTRAINT `ie_leituras_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ie_rodadas` ADD CONSTRAINT `ie_rodadas_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

