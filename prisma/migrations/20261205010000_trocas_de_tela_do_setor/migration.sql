-- As trocas de tela do menu Geral por setor (04/12/2026, MEL-1063): JSON
-- {tela: módulo | null}. Nulo = as do Connect.
ALTER TABLE `sectors` ADD COLUMN `screenSwaps` TEXT NULL;
