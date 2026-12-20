-- Missing quantities in old imports and sheets at the size limit also default to one in the schema.
WITH updated AS (
    SELECT id, jsonb_set(content, '{gear,list,items}', (
        SELECT jsonb_object_agg(key, CASE WHEN jsonb_typeof(value) = 'object'
            THEN '{"quantity":1}'::jsonb || value ELSE value END)
        FROM jsonb_each(content #> '{gear,list,items}')
    )) AS content
    FROM character_sheets
    WHERE jsonb_typeof(content #> '{gear,list,items}') = 'object'
      AND content #> '{gear,list,items}' <> '{}'::jsonb
    -- The app can still edit the sheet during deploy. Build the replacement from the locked row.
    FOR NO KEY UPDATE
)
UPDATE character_sheets AS s
SET content = updated.content, version = s.version + 1
FROM updated
WHERE s.id = updated.id
  AND updated.content IS DISTINCT FROM s.content
  AND octet_length(updated.content::text) <= 524288;
