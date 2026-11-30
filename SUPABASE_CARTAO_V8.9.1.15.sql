alter table public.vehicles
  add column if not exists fuel_card_reference text,
  add column if not exists fuel_card_photo_path text;
notify pgrst, 'reload schema';
