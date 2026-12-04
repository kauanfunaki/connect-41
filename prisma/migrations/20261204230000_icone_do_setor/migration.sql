-- O ícone do símbolo do setor (04/12/2026, MEL-1061): escolhido no Editar setor.
-- Nulo = o padrão do código do setor, ou o genérico em setor novo.
ALTER TABLE `sectors` ADD COLUMN `icon` VARCHAR(40) NULL;
