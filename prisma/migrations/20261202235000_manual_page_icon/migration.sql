-- Ícone (emoji) da página do manual, como o da pasta (02/12/2026, melhoria-951).
-- Nulo = sem ícone, como era antes.
ALTER TABLE `manual_pages` ADD COLUMN `icon` VARCHAR(8) NULL;
