-- CreateTable
CREATE TABLE `fiscal_reinf_fechamentos` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `competencia` VARCHAR(7) NOT NULL,
    `serie` VARCHAR(5) NOT NULL,
    `recibo` VARCHAR(60) NOT NULL,
    `enviadoEm` VARCHAR(10) NOT NULL,
    `semMovimento` BOOLEAN NOT NULL DEFAULT false,
    `resumo` JSON NULL,
    `registradoPorId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `fiscal_reinf_fechamentos_companyId_idx`(`companyId`),
    UNIQUE INDEX `fiscal_reinf_fechamentos_tenantId_companyId_competencia_seri_key`(`tenantId`, `companyId`, `competencia`, `serie`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `fiscal_reinf_fechamentos` ADD CONSTRAINT `fiscal_reinf_fechamentos_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

