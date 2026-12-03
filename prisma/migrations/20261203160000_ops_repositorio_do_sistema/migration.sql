-- O repositório do GitHub de cada sistema do Orquestrador (03/12/2026,
-- funcionalidade-1015): o "Conferir" do Controle interno confere o PR e o commit
-- dos itens de outros sistemas no repositório deles, e não mais só no do Connect.
-- O app já tinha a coluna (ops_apps.repository); o site e o robô ganham a sua,
-- nula, no formato "dono/nome".

-- AlterTable
ALTER TABLE `ops_sites` ADD COLUMN `repository` VARCHAR(210) NULL;

-- AlterTable
ALTER TABLE `ops_watchers` ADD COLUMN `repository` VARCHAR(210) NULL;
