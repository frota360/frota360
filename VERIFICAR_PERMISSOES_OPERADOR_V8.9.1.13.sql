-- Frota360 V8.9.1.13 — Diagnóstico SOMENTE LEITURA.
-- Não cria permissões e não altera dados de nenhuma empresa.
-- Execute no SQL Editor do Supabase e envie apenas os resultados,
-- sem compartilhar credenciais ou informações pessoais.

-- 1) Tabelas e políticas RLS que afetam o perfil Operador.
SELECT t.tablename, t.rowsecurity, p.policyname, p.cmd, p.roles,
       p.qual AS filtro_de_leitura_ou_update,
       p.with_check AS validacao_de_escrita
FROM pg_tables t
LEFT JOIN pg_policies p
  ON p.schemaname = t.schemaname AND p.tablename = t.tablename
WHERE t.schemaname = 'public'
  AND t.tablename IN ('journeys','vehicles','inspections','inspection_photos','refuelings')
ORDER BY t.tablename, p.policyname;

-- 2) Confirmação das concessões SQL ao papel autenticado.
SELECT table_name, privilege_type
FROM information_schema.role_table_grants
WHERE table_schema='public' AND grantee='authenticated'
  AND table_name IN ('journeys','vehicles','inspections','inspection_photos','refuelings')
ORDER BY table_name, privilege_type;

-- 3) Quantidade de membros por papel e situação (sem dados pessoais).
SELECT role, status, COUNT(*) AS quantidade
FROM public.company_members
GROUP BY role, status
ORDER BY role, status;

-- 4) Políticas de Storage para fotos e comprovantes.
SELECT policyname, cmd, roles, qual, with_check
FROM pg_policies
WHERE schemaname='storage' AND tablename='objects'
ORDER BY policyname;
