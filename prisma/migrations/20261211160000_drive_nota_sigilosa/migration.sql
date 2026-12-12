-- A nota sigilosa do arquivo (MIG-1120, passo C): o nome original que trazia
-- uma senha, cifrado. Só a Controladoria vê; colunas novas, vazias.
ALTER TABLE `drive_files` ADD COLUMN `sigilosaCifrada` TEXT NULL,
    ADD COLUMN `sigilosaEm` DATETIME(3) NULL;
