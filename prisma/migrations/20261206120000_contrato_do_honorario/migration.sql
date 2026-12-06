-- Contrato do honorário e histórico do valor (06/12/2026, MEL-1149): o honorário como cadastro do Connect.
-- CreateTable
CREATE TABLE `hon_contratos_honorario` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `mesDataBase` SMALLINT NOT NULL,
    `indice` VARCHAR(10) NOT NULL,
    `diaVencimento` SMALLINT NULL,
    `decimoTerceiro` BOOLEAN NOT NULL DEFAULT false,
    `servicos` JSON NOT NULL,
    `funcionariosInclusos` SMALLINT NULL,
    `adicionalFuncionario` DECIMAL(12, 2) NULL,
    `inicioEm` DATE NULL,
    `observacao` VARCHAR(500) NULL,
    `atualizadoPor` VARCHAR(150) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `hon_contratos_honorario_companyId_key`(`companyId`),
    INDEX `hon_contratos_honorario_tenantId_idx`(`tenantId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `hon_vigencias` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `contratoId` VARCHAR(191) NOT NULL,
    `valor` DECIMAL(12, 2) NOT NULL,
    `desde` DATE NOT NULL,
    `motivo` VARCHAR(10) NOT NULL,
    `indice` VARCHAR(10) NULL,
    `percentual` DECIMAL(7, 4) NULL,
    `documento` VARCHAR(1000) NULL,
    `observacao` VARCHAR(300) NULL,
    `registradoPor` VARCHAR(150) NOT NULL,
    `registradoEm` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `hon_vigencias_tenantId_desde_idx`(`tenantId`, `desde`),
    UNIQUE INDEX `hon_vigencias_contratoId_desde_key`(`contratoId`, `desde`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `hon_contratos_honorario` ADD CONSTRAINT `hon_contratos_honorario_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `hon_vigencias` ADD CONSTRAINT `hon_vigencias_contratoId_fkey` FOREIGN KEY (`contratoId`) REFERENCES `hon_contratos_honorario`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
