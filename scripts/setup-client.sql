-- FALLBACK ONLY: new clients are normally created in Hazri HQ (pnpm hq).
-- New client set-up (no HQ app yet). Run in the Supabase dashboard → SQL Editor of the LIVE
-- project. Change the values below for each new client; run once per client.
-- Passwords typed here are NOT saved in this file: fill them in the SQL editor only, then
-- clear them. Owners/admins can change their password later in the app (Settings).
select public.setup_client(
  p_customer_id   => 'H-1001',
  p_business      => 'BUSINESS NAME',
  p_shop          => 'SHOP NAME',
  p_owner_email   => 'owner@example.com',
  p_owner_name    => 'Owner name',
  p_owner_password => 'CHOOSE-A-PASSWORD',
  p_admins        => '[
    {"email": "admin1@example.com", "name": "Admin one", "password": "CHOOSE-A-PASSWORD"},
    {"email": "admin2@example.com", "name": "Admin two", "password": "CHOOSE-A-PASSWORD"}
  ]',
  -- First client: Bhopal shop
  p_lat           => 23.258647,
  p_lng           => 77.402467,
  p_radius_m      => 50,
  p_max_accuracy_m => 60,
  p_opens         => '12:30',
  p_closes        => '21:45',
  p_grace_min     => 5,
  p_weekly_off    => '{0}',      -- 0 = Sunday (paid)
  p_free_lates    => 2,          -- 2 free lates per calendar month
  p_late_fine_paise => 10000,    -- ₹100 on the 3rd late
  p_late_fine_every => true      -- and on every later late
);
