-- Migration 002: Optional image column for Promotional Offers & Packs (banners)
ALTER TABLE public.banners
  ADD COLUMN IF NOT EXISTS image text NOT NULL DEFAULT '';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'banners_image_length_check'
      AND conrelid = 'public.banners'::regclass
  ) THEN
    ALTER TABLE public.banners
      ADD CONSTRAINT banners_image_length_check CHECK (char_length(image) <= 500000);
  END IF;
END $$;
