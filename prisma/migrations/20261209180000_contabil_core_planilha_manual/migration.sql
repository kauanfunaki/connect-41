-- Contábil Core: a planilha manual no lugar do extrato (09/12/2026, porte do contabil-core `1042439`,
-- migration 0047 de lá). De onde vieram as linhas do lote: `arquivo` é o extrato que o banco gerou (OFX,
-- PDF, planilha exportada); `planilha_manual` é a planilha que o escritório digitou no modelo do sistema.
-- A tela marca o lote manual, porque ele não tem documento do banco por trás. Os lotes que já existem são
-- todos `arquivo` (o padrão).
ALTER TABLE `core_importacoes` ADD COLUMN `origem` VARCHAR(20) NOT NULL DEFAULT 'arquivo';
