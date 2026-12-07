-- A busca do topo (Ctrl+K) pelo nome do arquivo e pelo título da tarefa (MEL-1155, 07/12/2026).
-- Com ~160 mil arquivos, o `name LIKE '%termo%'` lia drive_files inteira a cada tecla.
--
-- Parser ngram (pedaços de 2 letras, o ngram_token_size padrão): o MATCH ... AGAINST de uma frase
-- ("termo") acha o termo no meio da palavra, como o LIKE, com o mesmo collation (sem acento nem caixa).
-- A lista de palavras vazias fica desligada na criação: com a padrão do InnoDB, todo pedaço que contém
-- "a", "i" etc. sairia do índice e "nota" não acharia nada.
-- ATENÇÃO: a escolha vale na criação do índice. Uma reconstrução da tabela (ALTER TABLE que copia,
-- OPTIMIZE TABLE) com a lista ligada refaz o índice com ela, e a busca passa a falhar calada (conferido
-- no MySQL 8.0 em 07/12/2026). Reconstruir drive_files ou pipeline_items só com a linha SET SESSION
-- abaixo, ou com innodb_ft_enable_stopword=OFF na configuração do servidor.
--
-- A primeira FULLTEXT de uma tabela acrescenta a coluna oculta FTS_DOC_ID e reconstrói a tabela: rodar
-- antes da carga da MIG-1120, com drive_files ainda pequena.
SET SESSION innodb_ft_enable_stopword = OFF;

-- CreateIndex
CREATE FULLTEXT INDEX `pipeline_items_title_idx` ON `pipeline_items`(`title`) WITH PARSER ngram;

-- CreateIndex
CREATE FULLTEXT INDEX `drive_files_name_idx` ON `drive_files`(`name`) WITH PARSER ngram;

SET SESSION innodb_ft_enable_stopword = ON;
