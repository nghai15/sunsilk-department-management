CREATE TABLE IF NOT EXISTS ma_otp_email (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nguoi_dung_id uuid NOT NULL,
  muc_dich text NOT NULL CHECK (muc_dich IN ('doi_email','doi_mat_khau')),
  email text NOT NULL,
  ma_bam text NOT NULL,
  het_han timestamptz NOT NULL,
  so_lan_thu int NOT NULL DEFAULT 0,
  da_dung boolean NOT NULL DEFAULT false,
  tao_luc timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_ma_otp_email_nguoi_dung ON ma_otp_email (nguoi_dung_id, tao_luc DESC);
ALTER TABLE ma_otp_email ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ma_otp_email FROM PUBLIC, anon, authenticated;