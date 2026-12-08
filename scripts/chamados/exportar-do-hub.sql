-- Exporta do 41 Hub (Postgres) os chamados que o Connect importa como chamados
-- dele (07/12/2026, MIG-1189, Notion 07/12 ponto 9). Só leitura: o Hub segue
-- no ar como está. Plano em docs/CHAMADOS-MIGRACAO-DO-HUB.md.
--
-- Rode no psql conectado ao banco do Hub, de dentro de uma pasta vazia FORA do
-- repositório:
--
--   psql "<url do banco do Hub>" -f <caminho do repo>/scripts/chamados/exportar-do-hub.sql
--
-- Gera chamados-do-hub.json na pasta atual. Depois, a prévia e a execução:
--
--   npx tsx --env-file=.env scripts/chamados/migrar-do-hub.ts --arquivo=<pasta>\chamados-do-hub.json
--
-- O arquivo tem nome e e-mail de gente e o texto dos chamados: guarde fora do
-- repositório e apague depois da migração.
--
-- As datas saem como estão no Hub (timestamp sem fuso, em UTC); o script lê
-- como UTC. Vão todos os chamados, inclusive as cópias que o Connect mandou ao
-- Hub desde 17/11 — o script as reconhece e deixa de fora.

\encoding UTF8
\pset format unaligned
\pset tuples_only on
\pset pager off
\o chamados-do-hub.json

SELECT json_build_object(
  'geradoEm', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),

  'chamados', coalesce((
    SELECT json_agg(json_build_object(
      'id', t.id,
      'titulo', t.title,
      'descricao', t.description,
      'situacao', t.status,
      'prioridade', t.priority,
      'categoria', coalesce(p.name || ' › ', '') || c.name,
      'setorQuePediu', sp.name,
      'setorQueAtende', sa.name,
      'autorId', t.created_by,
      -- Quem resolveu ou cancelou: o último evento de situação do chamado.
      'fechadoPor', (
        SELECT e.actor_user_id FROM ticket_events e
         WHERE e.ticket_id = t.id AND e.type IN ('resolved', 'status_changed')
         ORDER BY e.created_at DESC LIMIT 1
      ),
      'abertoEm', t.created_at,
      'atualizadoEm', t.updated_at,
      'fechadoEm', t.closed_at,
      'tags', t.tags,
      'dados', t.request_data
    ) ORDER BY t.created_at)
      FROM tickets t
      JOIN ticket_categories c ON c.id = t.category_id
      LEFT JOIN ticket_categories p ON p.id = c.parent_id
      LEFT JOIN sectors sp ON sp.id = t.requester_sector_id
      LEFT JOIN sectors sa ON sa.id = t.target_sector_id
  ), '[]'::json),

  'mensagens', coalesce((
    SELECT json_agg(json_build_object(
      'id', m.id,
      'chamadoId', m.ticket_id,
      'autorId', m.author_id,
      'texto', m.body,
      'interna', m.is_internal,
      'em', m.created_at
    ) ORDER BY m.created_at)
      FROM ticket_comments m
  ), '[]'::json),

  'anexos', coalesce((
    SELECT json_agg(json_build_object(
      'id', a.id,
      'chamadoId', a.ticket_id,
      'autorId', a.uploaded_by,
      'nome', a.original_name,
      -- O arquivo em <UPLOAD_DIR do Hub>/tickets/<arquivo>.
      'arquivo', a.storage_name,
      'tipo', a.mime_type,
      'tamanho', a.size_bytes,
      'em', a.created_at
    ) ORDER BY a.created_at)
      FROM ticket_attachments a
  ), '[]'::json),

  'responsaveis', coalesce((
    SELECT json_agg(json_build_object('chamadoId', r.ticket_id, 'pessoaId', r.user_id))
      FROM ticket_assignees r
  ), '[]'::json),

  -- Só quem aparece nos chamados: quem abriu, escreveu, anexou, atende ou fechou.
  'pessoas', coalesce((
    SELECT json_agg(json_build_object('id', u.id, 'nome', u.name, 'email', u.email))
      FROM users u
     WHERE u.id IN (
       SELECT created_by FROM tickets
       UNION SELECT author_id FROM ticket_comments WHERE author_id IS NOT NULL
       UNION SELECT uploaded_by FROM ticket_attachments WHERE uploaded_by IS NOT NULL
       UNION SELECT user_id FROM ticket_assignees
       UNION SELECT actor_user_id FROM ticket_events WHERE actor_user_id IS NOT NULL AND type IN ('resolved', 'status_changed')
     )
  ), '[]'::json)
);

\o
