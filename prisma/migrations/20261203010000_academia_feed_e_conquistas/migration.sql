-- Academia: Feed e 13 conquistas novas (Ajustes Gerais 7C, FUN-972,
-- 02/12/2026). Só acrescenta: três tabelas novas, nada muda nas de antes.
--
-- 1. `academia_acontecimentos`: cada acontecimento do Feed — a conquista ganha
--    (com a data), a meta batida e o recorde pessoal. Um por pessoa e chave.
--    As conquistas que a pessoa já tinha antes do Feed entram com
--    `noFeed = false` na primeira leitura dela (contam, mas não aparecem).
-- 2. `academia_parabens_do_feed`: o "Parabéns" num item do Feed, um por pessoa
--    e item (o de `academia_parabens` segue valendo no ranking e no Hall).
-- 3. `academia_metas_historico`: cada meta pessoal definida, com o dia em que
--    foi batida e quando foi trocada ou tirada — a conquista "Três metas".
--    `academia_metas` continua com a meta de agora, uma por pessoa.

-- CreateTable
CREATE TABLE `academia_acontecimentos` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `userId` VARCHAR(191) NOT NULL,
    `tipo` VARCHAR(12) NOT NULL,
    `chave` VARCHAR(120) NOT NULL,
    `codigo` VARCHAR(40) NOT NULL,
    `nivel` VARCHAR(10) NULL,
    `valor` VARCHAR(160) NOT NULL,
    `dia` CHAR(10) NOT NULL,
    `noFeed` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `academia_acontecimentos_tenantId_noFeed_createdAt_idx`(`tenantId`, `noFeed`, `createdAt`),
    UNIQUE INDEX `academia_acontecimentos_userId_chave_key`(`userId`, `chave`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `academia_parabens_do_feed` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `acontecimentoId` VARCHAR(191) NOT NULL,
    `deUserId` VARCHAR(191) NOT NULL,
    `paraUserId` VARCHAR(191) NOT NULL,
    `mes` CHAR(7) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `academia_parabens_do_feed_paraUserId_mes_idx`(`paraUserId`, `mes`),
    INDEX `academia_parabens_do_feed_deUserId_idx`(`deUserId`),
    UNIQUE INDEX `academia_parabens_do_feed_acontecimentoId_deUserId_key`(`acontecimentoId`, `deUserId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `academia_metas_historico` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `userId` VARCHAR(191) NOT NULL,
    `teste` VARCHAR(12) NOT NULL,
    `nivel` VARCHAR(10) NULL,
    `alvo` INTEGER NOT NULL,
    `prazo` CHAR(10) NOT NULL,
    `definidaEm` DATETIME(3) NOT NULL,
    `diaBatida` CHAR(10) NULL,
    `encerradaEm` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `academia_metas_historico_userId_definidaEm_idx`(`userId`, `definidaEm`),
    INDEX `academia_metas_historico_tenantId_idx`(`tenantId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `academia_acontecimentos` ADD CONSTRAINT `academia_acontecimentos_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `academia_acontecimentos` ADD CONSTRAINT `academia_acontecimentos_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `academia_parabens_do_feed` ADD CONSTRAINT `academia_parabens_do_feed_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `academia_parabens_do_feed` ADD CONSTRAINT `academia_parabens_do_feed_acontecimentoId_fkey` FOREIGN KEY (`acontecimentoId`) REFERENCES `academia_acontecimentos`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `academia_parabens_do_feed` ADD CONSTRAINT `academia_parabens_do_feed_deUserId_fkey` FOREIGN KEY (`deUserId`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `academia_parabens_do_feed` ADD CONSTRAINT `academia_parabens_do_feed_paraUserId_fkey` FOREIGN KEY (`paraUserId`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `academia_metas_historico` ADD CONSTRAINT `academia_metas_historico_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `academia_metas_historico` ADD CONSTRAINT `academia_metas_historico_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
