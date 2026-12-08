-- O "Também em…" das telas com salário (08/12/2026, decisão do Kauan, MIG-1173):
-- cada setor ligado a DP › Colaboradores, à competência ou ao 13º pelo
-- "Também em…" vê o salário e os valores da folha só se esta opção estiver
-- ligada (Configurações › Setores e módulos). Nasce desligada: o salário fica
-- "Restrito" para o setor compartilhado, como na proteção provisória da manhã.
-- Aditiva; sem ela, o "Também em…" continua lendo (a leitura não pede a coluna).

-- AlterTable
ALTER TABLE `tenant_module_sectors` ADD COLUMN `verSalario` BOOLEAN NOT NULL DEFAULT false;
