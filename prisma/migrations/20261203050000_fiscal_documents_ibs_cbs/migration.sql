-- IBS, CBS e Imposto Seletivo item a item nas notas do acervo (03/12/2026,
-- melhoria-1002). O detalhe lido do XML (NF-e/NFC-e, NFS-e nacional e CT-e)
-- vai num JSON no formato de src/lib/fiscal/reforma.ts; os totais continuam
-- em valorIbs/valorCbs.
--
-- Só uma coluna opcional; não altera registros existentes. Nota já importada
-- ganha o detalhe ao subir o mesmo XML de novo na Entrada de XML.

-- AlterTable
ALTER TABLE `fiscal_documents` ADD COLUMN `ibsCbs` JSON NULL;
