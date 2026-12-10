BEGIN;

ALTER TABLE public.khu_tro
  ADD COLUMN IF NOT EXISTS vi_do double precision,
  ADD COLUMN IF NOT EXISTS kinh_do double precision;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='public.khu_tro'::regclass AND conname='khu_tro_toa_do_hop_le'
  ) THEN
    ALTER TABLE public.khu_tro ADD CONSTRAINT khu_tro_toa_do_hop_le CHECK (
      (vi_do IS NULL AND kinh_do IS NULL)
      OR (vi_do IS NOT NULL AND kinh_do IS NOT NULL
          AND vi_do BETWEEN -85 AND 85 AND kinh_do BETWEEN -180 AND 180)
    );
  END IF;
END $$;

COMMIT;
