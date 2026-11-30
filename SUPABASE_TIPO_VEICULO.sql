alter table public.vehicles add column if not exists vehicle_type text
  check (vehicle_type in ('moto','carro'));
notify pgrst, 'reload schema';
