-- A visão em que os quadros do setor abrem, Lista ou Kanban (02/12/2026, melhoria-953).
-- Nulo = Lista, como era antes da escolha.
ALTER TABLE `sectors` ADD COLUMN `boardView` VARCHAR(10) NULL;
