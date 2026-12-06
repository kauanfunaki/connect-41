-- Diagnóstico do MySQL do Connect — SÓ LEITURA.
--
-- Para o Kauan rodar na produção (console do serviço MySQL no EasyPanel, ou
-- cliente com a conta da app) e devolver o resultado. Nenhuma consulta grava,
-- trava tabela ou executa a consulta analisada (EXPLAIN sem ANALYZE só mostra o
-- plano). As de performance_schema/sys leem estatísticas que o MySQL já guarda.
--
-- Ao colar o resultado: as consultas aqui não trazem dado de cliente (o texto
-- das consultas em sys.* vem normalizado, com "?" no lugar dos valores). NÃO
-- incluir a coluna Info do SHOW PROCESSLIST: ela mostra os valores.
--
-- Rode bloco a bloco; cada bloco diz o que responde.

-- 1) Configuração e uso de conexões ------------------------------------------
--    Responde: o pool de 10 da app cabe? TLS existe? o slow log está ligado?
SELECT VERSION() AS versao,
       @@innodb_buffer_pool_size / 1024 / 1024 AS buffer_pool_mb,
       @@max_connections AS max_connections,
       @@wait_timeout AS wait_timeout_s,
       @@innodb_lock_wait_timeout AS lock_wait_s,
       @@slow_query_log AS slow_log, @@long_query_time AS slow_log_limite_s,
       @@performance_schema AS perf_schema,
       @@require_secure_transport AS exige_tls,
       @@log_bin AS binlog, @@binlog_expire_logs_seconds / 86400 AS binlog_dias;

SHOW GLOBAL STATUS WHERE Variable_name IN
  ('Threads_connected', 'Max_used_connections', 'Max_used_connections_time', 'Aborted_connects',
   'Connection_errors_max_connections', 'Innodb_buffer_pool_reads', 'Innodb_buffer_pool_read_requests',
   'Innodb_row_lock_waits', 'Innodb_row_lock_time_avg', 'Slow_queries', 'Uptime', 'Ssl_accepts');

-- Conexões abertas agora, por conta e origem (sem o texto das consultas).
SELECT user, SUBSTRING_INDEX(host, ':', 1) AS origem, command, COUNT(*) AS conexoes, MAX(time) AS maior_tempo_s
FROM information_schema.processlist GROUP BY user, origem, command ORDER BY conexoes DESC;

-- Sessões com e sem TLS.
SELECT t.processlist_user AS conta, SUBSTRING_INDEX(t.processlist_host, ':', 1) AS origem,
       COALESCE(NULLIF(s.variable_value, ''), 'SEM TLS') AS tls, COUNT(*) AS sessoes
FROM performance_schema.threads t
LEFT JOIN performance_schema.status_by_thread s ON s.thread_id = t.thread_id AND s.variable_name = 'Ssl_version'
WHERE t.processlist_user IS NOT NULL
GROUP BY conta, origem, tls;

-- 2) Contas e privilégios ----------------------------------------------------
--    Responde: a app usa conta com DDL/GRANT? há contas abertas para qualquer host?
SELECT user, host, plugin, account_locked, password_last_changed
FROM mysql.user WHERE user NOT LIKE 'mysql.%' ORDER BY user, host;
SHOW GRANTS FOR CURRENT_USER();
-- Repetir para a conta da app, se for outra:  SHOW GRANTS FOR 'mysql'@'%';

-- 3) Tamanho por tabela -------------------------------------------------------
--    Responde: o que pesa no dump, no buffer pool e no backup.
SELECT table_name AS tabela, table_rows AS linhas_aprox,
       ROUND(data_length / 1024 / 1024) AS dados_mb, ROUND(index_length / 1024 / 1024) AS indices_mb,
       ROUND(data_free / 1024 / 1024) AS livre_mb
FROM information_schema.tables WHERE table_schema = 'connect41'
ORDER BY data_length + index_length DESC LIMIT 30;

SELECT ROUND(SUM(data_length + index_length) / 1024 / 1024) AS banco_total_mb
FROM information_schema.tables WHERE table_schema = 'connect41';

-- 4) Consultas que mais pesam (desde o último restart) ------------------------
SELECT LEFT(query, 220) AS consulta, exec_count AS vezes, total_latency AS tempo_total,
       avg_latency AS tempo_medio, rows_examined_avg AS linhas_lidas_media, rows_sent_avg AS linhas_devolvidas_media
FROM sys.statement_analysis WHERE db = 'connect41'
ORDER BY total_latency DESC LIMIT 25;

-- Consultas que varrem tabela inteira.
SELECT LEFT(query, 220) AS consulta, exec_count AS vezes, no_index_used_pct AS pct_sem_indice,
       rows_examined_avg AS linhas_lidas_media, total_latency AS tempo_total
FROM sys.statements_with_full_table_scans WHERE db = 'connect41'
ORDER BY rows_examined_avg * exec_count DESC LIMIT 25;

-- Tabelas mais varridas sem índice.
SELECT object_name AS tabela, rows_full_scanned AS linhas_varridas, latency AS tempo
FROM sys.schema_tables_with_full_table_scans WHERE object_schema = 'connect41' LIMIT 20;

-- Consultas que ordenam em disco/arquivo.
SELECT LEFT(query, 220) AS consulta, exec_count AS vezes, sort_merge_passes AS passadas, rows_sorted AS linhas_ordenadas
FROM sys.statements_with_sorting WHERE db = 'connect41' ORDER BY rows_sorted DESC LIMIT 15;

-- 5) Índices sem uso e redundantes -------------------------------------------
--    Só vale com o servidor no ar há dias (contadores zeram no restart).
SELECT object_name AS tabela, index_name AS indice FROM sys.schema_unused_indexes
WHERE object_schema = 'connect41' ORDER BY object_name LIMIT 60;

SELECT table_name AS tabela, redundant_index_name AS redundante, dominant_index_name AS coberto_por
FROM sys.schema_redundant_indexes WHERE table_schema = 'connect41';

-- 6) Travas agora -------------------------------------------------------------
SELECT wait_age AS esperando_ha, locked_table AS tabela, locked_index AS indice, locked_type AS tipo,
       waiting_pid, blocking_pid
FROM sys.innodb_lock_waits;

SELECT trx_id, trx_state, TIMESTAMPDIFF(SECOND, trx_started, NOW()) AS aberta_ha_s, trx_rows_locked, trx_rows_modified
FROM information_schema.innodb_trx ORDER BY trx_started LIMIT 10;

-- 7) Planos das consultas apontadas na varredura -----------------------------
--    EXPLAIN só mostra o plano; nada é executado. Antes e depois do PR de índices.
SET @t = (SELECT id FROM tenants ORDER BY createdAt LIMIT 1);

-- Home: atividades recentes (sem índice por data hoje).
EXPLAIN FORMAT=TREE SELECT id FROM activities WHERE tenantId = @t ORDER BY createdAt DESC LIMIT 12;

-- Sino: não lidas da pessoa.
EXPLAIN FORMAT=TREE SELECT COUNT(*) FROM notifications
WHERE tenantId = @t AND userId = (SELECT id FROM users WHERE tenantId = @t LIMIT 1) AND `read` = 0 AND archivedAt IS NULL;

-- Arquivos: contagem por pasta das empresas (tela inicial dos Arquivos).
EXPLAIN FORMAT=TREE SELECT folderId, COUNT(*), MAX(createdAt) FROM drive_files
WHERE tenantId = @t AND deletedAt IS NULL GROUP BY folderId;

-- Conciliação: pendentes do escritório (cartão da Home).
EXPLAIN FORMAT=TREE SELECT COUNT(*) FROM bank_transactions WHERE tenantId = @t AND status = 'PENDENTE';
