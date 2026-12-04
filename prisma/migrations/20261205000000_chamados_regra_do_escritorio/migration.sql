-- AlterTable
ALTER TABLE `helpdesk_approvals` ADD COLUMN `origem` VARCHAR(20) NOT NULL DEFAULT 'CATEGORIA';

-- CreateTable
CREATE TABLE `helpdesk_acessos` (
    `tenantId` VARCHAR(191) NOT NULL,
    `quemAbre` VARCHAR(20) NOT NULL DEFAULT 'TODOS',
    `quemVe` VARCHAR(20) NOT NULL DEFAULT 'QUEM_ABRIU',
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`tenantId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

