-- A importação dos contatos do Acessórias, em segundo plano (16/12/2026, FUN-1372).

-- CreateTable
CREATE TABLE `contact_imports` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `status` VARCHAR(12) NOT NULL DEFAULT 'LENDO',
    `pagina` INTEGER NOT NULL DEFAULT 1,
    `empresas` INTEGER NOT NULL DEFAULT 0,
    `lidos` JSON NULL,
    `comGenericos` BOOLEAN NOT NULL DEFAULT false,
    `criados` INTEGER NOT NULL DEFAULT 0,
    `ligados` INTEGER NOT NULL DEFAULT 0,
    `completados` INTEGER NOT NULL DEFAULT 0,
    `erro` VARCHAR(300) NULL,
    `tentativas` INTEGER NOT NULL DEFAULT 0,
    `reservadaEm` DATETIME(3) NULL,
    `startedById` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `finishedAt` DATETIME(3) NULL,

    INDEX `contact_imports_tenantId_createdAt_idx`(`tenantId`, `createdAt`),
    INDEX `contact_imports_status_reservadaEm_idx`(`status`, `reservadaEm`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `contact_imports` ADD CONSTRAINT `contact_imports_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
