-- O aniversário da pessoa (FUN-1066): só dia e mês, "MM-DD", para a abertura do dia.
-- AlterTable
ALTER TABLE `users` ADD COLUMN `birthdayMonthDay` VARCHAR(5) NULL;
