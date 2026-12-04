-- Telas em manutenção: o modo Em teste (04/12/2026, FUN-1038). "bloqueio" é a
-- manutenção de sempre (o aviso no lugar da tela); "teste" abre a tela para
-- todos, com a faixa de tela em teste. As manutenções que já existem ficam em
-- bloqueio, pelo valor padrão.

-- AlterTable
ALTER TABLE `tenant_module_maintenance` ADD COLUMN `modo` VARCHAR(10) NOT NULL DEFAULT 'bloqueio';
