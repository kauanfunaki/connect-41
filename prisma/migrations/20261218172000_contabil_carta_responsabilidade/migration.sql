-- A carta de responsabilidade do Contábil (18/12/2026, FUN-1468). Só acrescenta.
-- CreateTable
CREATE TABLE `carta_responsabilidade_modelos` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `titulo` VARCHAR(180) NOT NULL,
    `texto` TEXT NOT NULL,
    `atualizadoPorId` VARCHAR(191) NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `carta_responsabilidade_modelos_tenantId_key`(`tenantId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `cartas_de_responsabilidade` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `exercicio` INTEGER NOT NULL,
    `responsavel` VARCHAR(180) NOT NULL,
    `clientDocumentId` VARCHAR(191) NULL,
    `arquivoId` VARCHAR(191) NULL,
    `arquivoAssinadoId` VARCHAR(191) NULL,
    `geradaPorId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `cartas_de_responsabilidade_clientDocumentId_key`(`clientDocumentId`),
    INDEX `cartas_de_responsabilidade_tenantId_exercicio_idx`(`tenantId`, `exercicio`),
    UNIQUE INDEX `cartas_de_responsabilidade_companyId_exercicio_key`(`companyId`, `exercicio`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `cartas_de_responsabilidade` ADD CONSTRAINT `cartas_de_responsabilidade_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

