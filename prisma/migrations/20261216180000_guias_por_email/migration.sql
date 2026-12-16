-- A guia ao cliente por e-mail, com o PDF anexo (16/12/2026, FUN-1373): desde
-- quando cada empresa manda sozinha (nula = ninguém), quando o e-mail da guia
-- saiu, e o registro de cada tentativa e de cada destinatário. Só acrescenta.

-- AlterTable
ALTER TABLE `companies` ADD COLUMN `guiasPorEmailDesde` DATETIME(3) NULL;

-- AlterTable
ALTER TABLE `guias` ADD COLUMN `enviadaPorEmailEm` DATETIME(3) NULL;

-- CreateTable
CREATE TABLE `guia_envios` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `guiaId` VARCHAR(191) NOT NULL,
    `situacao` VARCHAR(12) NOT NULL,
    `automatico` BOOLEAN NOT NULL DEFAULT false,
    `chaveAberta` VARCHAR(36) NULL,
    `chaveAutomatica` VARCHAR(36) NULL,
    `substitui` BOOLEAN NOT NULL DEFAULT false,
    `motivo` VARCHAR(255) NULL,
    `feitoPorId` VARCHAR(191) NULL,
    `iniciadoEm` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `concluidoEm` DATETIME(3) NULL,

    UNIQUE INDEX `guia_envios_chaveAberta_key`(`chaveAberta`),
    UNIQUE INDEX `guia_envios_chaveAutomatica_key`(`chaveAutomatica`),
    INDEX `guia_envios_guiaId_iniciadoEm_idx`(`guiaId`, `iniciadoEm`),
    INDEX `guia_envios_tenantId_situacao_iniciadoEm_idx`(`tenantId`, `situacao`, `iniciadoEm`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `guia_envio_destinatarios` (
    `id` VARCHAR(191) NOT NULL,
    `envioId` VARCHAR(191) NOT NULL,
    `contatoId` VARCHAR(191) NULL,
    `nome` VARCHAR(180) NOT NULL,
    `email` VARCHAR(120) NOT NULL,
    `situacao` VARCHAR(12) NOT NULL DEFAULT 'PENDENTE',
    `motivo` VARCHAR(255) NULL,
    `enviadoEm` DATETIME(3) NULL,

    INDEX `guia_envio_destinatarios_envioId_idx`(`envioId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `guias_tenantId_enviadaPorEmailEm_idx` ON `guias`(`tenantId`, `enviadaPorEmailEm`);

-- AddForeignKey
ALTER TABLE `guia_envios` ADD CONSTRAINT `guia_envios_guiaId_fkey` FOREIGN KEY (`guiaId`) REFERENCES `guias`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `guia_envio_destinatarios` ADD CONSTRAINT `guia_envio_destinatarios_envioId_fkey` FOREIGN KEY (`envioId`) REFERENCES `guia_envios`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
