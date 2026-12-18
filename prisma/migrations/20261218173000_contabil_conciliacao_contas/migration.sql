-- A conciliação das contas patrimoniais do Contábil (18/12/2026, FUN-1471). Só acrescenta.
-- CreateTable
CREATE TABLE `conciliacoes_de_conta` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `competencia` VARCHAR(7) NOT NULL,
    `conta` VARCHAR(30) NOT NULL,
    `descricao` VARCHAR(180) NOT NULL,
    `saldoRazao` DECIMAL(14, 2) NOT NULL,
    `valorSuporte` DECIMAL(14, 2) NOT NULL,
    `suporte` VARCHAR(180) NULL,
    `observacao` VARCHAR(500) NULL,
    `atualizadoPorId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `conciliacoes_de_conta_tenantId_companyId_competencia_idx`(`tenantId`, `companyId`, `competencia`),
    UNIQUE INDEX `conciliacoes_de_conta_companyId_competencia_conta_key`(`companyId`, `competencia`, `conta`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `conciliacoes_de_conta` ADD CONSTRAINT `conciliacoes_de_conta_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

