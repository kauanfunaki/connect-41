-- AlterTable (FUN-1111): de onde veio a linha da auditoria e se deu certo.
ALTER TABLE `audit_logs` ADD COLUMN `ip` VARCHAR(45) NULL,
    ADD COLUMN `userAgent` VARCHAR(255) NULL,
    ADD COLUMN `ok` BOOLEAN NULL;
