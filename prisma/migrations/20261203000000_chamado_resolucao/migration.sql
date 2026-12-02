-- Resolver com solução e categoria confirmada; cancelar com motivo (02/12/2026, funcionalidade-980).
-- AlterTable
ALTER TABLE `helpdesk_tickets` ADD COLUMN `closingCategoryId` VARCHAR(191) NULL,
    ADD COLUMN `closingNote` TEXT NULL,
    ADD COLUMN `openingCategoryId` VARCHAR(191) NULL;
