-- Frota360 v8.9.1.12 - Snapshot historico imutavel, multiempresa.
-- Execute no SQL Editor ANTES de publicar o frontend.
-- Nenhum dado operacional e alterado. Idempotente.
BEGIN;
CREATE TABLE IF NOT EXISTS public.f360_audit_history (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 company_id uuid NOT NULL,
 actor_id uuid,
 event_at timestamptz NOT NULL,
 action text NOT NULL DEFAULT 'INSERT' CHECK (action = 'INSERT'),
 entity_type text NOT NULL,
 entity_id text NOT NULL,
 vehicle_id text,
 summary text NOT NULL DEFAULT '',
 changed_fields text[] NOT NULL DEFAULT ARRAY[]::text[],
 source text NOT NULL DEFAULT 'historical_snapshot',
 UNIQUE (company_id, entity_type, entity_id)
);
CREATE INDEX IF NOT EXISTS f360_history_company_date ON public.f360_audit_history(company_id,event_at DESC);
ALTER TABLE public.f360_audit_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.f360_audit_history FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS f360_history_admin_read ON public.f360_audit_history;
CREATE POLICY f360_history_admin_read ON public.f360_audit_history FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.company_members cm
 WHERE cm.company_id=f360_audit_history.company_id AND cm.user_id=(SELECT auth.uid())
 AND cm.status='active' AND cm.role IN ('owner','admin')));
REVOKE ALL ON public.f360_audit_history FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.f360_audit_history TO authenticated;
REVOKE ALL ON SEQUENCE public.f360_audit_history_id_seq FROM PUBLIC,anon,authenticated;
-- Cada tabela existente e examinada, usando jsonb para tolerar colunas opcionais.
-- Evita duplicar eventos ja capturados pelos gatilhos atuais.
DO $block$
DECLARE t text; r record; j jsonb; cid uuid; eid text; actor uuid; veh text; ts timestamptz; descr text;
BEGIN
 FOREACH t IN ARRAY ARRAY['companies','company_members','company_subscriptions','units','vehicles','vehicle_photos','inspections','inspection_photos','refuelings','maintenance_records','journeys','f360_pix_invoices'] LOOP
  IF to_regclass('public.'||t) IS NULL THEN CONTINUE; END IF;
  FOR r IN EXECUTE format('SELECT to_jsonb(x) AS data FROM public.%I x',t) LOOP
   j:=r.data;
   BEGIN
    cid:=CASE WHEN t='companies' THEN NULLIF(j->>'id','')::uuid ELSE NULLIF(j->>'company_id','')::uuid END;
    ts:=NULLIF(j->>'created_at','')::timestamptz;
    eid:=NULLIF(j->>'id','');
    -- user_id de company_members identifica o membro, nao quem o cadastrou.
    -- So atribuimos responsavel quando a coluna tem significado conhecido.
    actor:=NULLIF(j->>'created_by','')::uuid;
    IF actor IS NULL AND t IN ('inspections','refuelings') THEN
      actor:=NULLIF(j->>'user_id','')::uuid;
    END IF;
   EXCEPTION WHEN invalid_text_representation OR datetime_field_overflow THEN CONTINUE;
   END;
   IF cid IS NULL OR ts IS NULL OR eid IS NULL THEN CONTINUE; END IF;
   veh:=CASE WHEN t='vehicles' THEN eid ELSE NULLIF(j->>'vehicle_id','') END;
   descr:=COALESCE(NULLIF(j->>'asset_code',''),NULLIF(j->>'prefix',''),NULLIF(j->>'name',''),NULLIF(j->>'plate',''), 'Registro '||left(eid,8));
   IF EXISTS (SELECT 1 FROM public.f360_audit_logs a WHERE a.company_id=cid AND a.entity_type=t AND a.entity_id=eid AND a.action='INSERT') THEN CONTINUE; END IF;
   INSERT INTO public.f360_audit_history(company_id,actor_id,event_at,entity_type,entity_id,vehicle_id,summary)
   VALUES(cid,actor,ts,t,eid,veh,CASE WHEN t='vehicles' THEN 'Veículo '||descr ELSE 'Inclusão histórica: '||t||' — '||descr END)
   ON CONFLICT(company_id,entity_type,entity_id) DO NOTHING;
  END LOOP;
 END LOOP;
END $block$;
COMMIT;
-- Verificacao: SELECT entity_type, count(*) FROM public.f360_audit_history GROUP BY entity_type ORDER BY entity_type;
