-- A distribuição de lucros do Contábil (18/12/2026, FUN-1470). Só acrescenta.
-- CreateTable
CREATE TABLE `distribuicoes_de_lucro` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `partnerId` VARCHAR(191) NULL,
    `socioNome` VARCHAR(180) NOT NULL,
    `socioDocumento` VARCHAR(14) NULL,
    `competencia` VARCHAR(7) NOT NULL,
    `dataPagamento` DATE NULL,
    `valor` DECIMAL(14, 2) NOT NULL,
    `foraDaRetencao` BOOLEAN NOT NULL DEFAULT false,
    `observacao` VARCHAR(500) NULL,
    `criadoPorId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `distribuicoes_de_lucro_tenantId_companyId_competencia_idx`(`tenantId`, `companyId`, `competencia`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `distribuicao_lucro_limites` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `ano` INTEGER NOT NULL,
    `base` VARCHAR(20) NOT NULL,
    `valor` DECIMAL(14, 2) NOT NULL,
    `observacao` VARCHAR(500) NULL,
    `atualizadoPorId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `distribuicao_lucro_limites_tenantId_companyId_idx`(`tenantId`, `companyId`),
    UNIQUE INDEX `distribuicao_lucro_limites_companyId_ano_key`(`companyId`, `ano`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `distribuicao_lucro_parametros` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `limiteMensal` DECIMAL(14, 2) NOT NULL,
    `aliquota` DECIMAL(5, 2) NOT NULL,
    `atualizadoPorId` VARCHAR(191) NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `distribuicao_lucro_parametros_tenantId_key`(`tenantId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `distribuicoes_de_lucro` ADD CONSTRAINT `distribuicoes_de_lucro_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `distribuicao_lucro_limites` ADD CONSTRAINT `distribuicao_lucro_limites_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

