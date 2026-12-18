-- Preferências de tela por pessoa e workspace (18/12/2026, MEL-1476): começa com
-- a ordem das listas dos Arquivos, lembrada por pessoa. Tabela nova e vazia; nada
-- muda nos dados existentes. Sem chave estrangeira, de propósito (ver o model).
-- CreateTable
CREATE TABLE `usuario_preferencias` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `userId` VARCHAR(191) NOT NULL,
    `chave` VARCHAR(100) NOT NULL,
    `valor` JSON NOT NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `usuario_preferencias_userId_idx`(`userId`),
    UNIQUE INDEX `usuario_preferencias_tenantId_userId_chave_key`(`tenantId`, `userId`, `chave`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
