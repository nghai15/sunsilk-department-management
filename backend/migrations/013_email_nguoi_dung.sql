ALTER TABLE nguoi_dung ADD COLUMN IF NOT EXISTS email VARCHAR(254);
UPDATE nguoi_dung n SET email = NULLIF(u.email,'') FROM auth.users u WHERE u.id = n.id AND n.email IS NULL;

CREATE OR REPLACE FUNCTION xu_ly_tai_khoan_moi() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.nguoi_dung (id, so_dien_thoai, ho_ten, vai_tro, cccd, email)
  VALUES (
    NEW.id,
    regexp_replace(COALESCE(NULLIF(NEW.phone, ''), NEW.raw_user_meta_data ->> 'so_dien_thoai', NEW.id::text), '^\+?84', '0'),
    COALESCE(NULLIF(NEW.raw_user_meta_data ->> 'ho_ten', ''), 'Người dùng mới'),
    'nguoi_thue', NULLIF(NEW.raw_user_meta_data ->> 'cccd', ''), NULLIF(NEW.email, '')
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION dong_bo_ho_so_auth() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  UPDATE nguoi_dung SET
    so_dien_thoai=CASE WHEN NULLIF(NEW.phone,'') IS NOT NULL THEN regexp_replace(NEW.phone,'^\+?84','0') ELSE so_dien_thoai END,
    ho_ten=COALESCE(NULLIF(btrim(NEW.raw_user_meta_data->>'ho_ten'),''),ho_ten),
    cccd=CASE WHEN NEW.raw_user_meta_data ? 'cccd' THEN NULLIF(NEW.raw_user_meta_data->>'cccd','') ELSE cccd END,
    email=NULLIF(NEW.email,'')
  WHERE id=NEW.id;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_auth_dong_bo_ho_so ON auth.users;
CREATE TRIGGER trg_auth_dong_bo_ho_so AFTER UPDATE OF phone,email,raw_user_meta_data ON auth.users
  FOR EACH ROW EXECUTE FUNCTION dong_bo_ho_so_auth();

CREATE OR REPLACE FUNCTION nguoi_dung_khoa_email() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NEW.email IS DISTINCT FROM OLD.email THEN
    RAISE EXCEPTION 'Email chỉ đổi được qua chức năng quản lý người thuê' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_nguoi_dung_khoa_email ON nguoi_dung;
CREATE TRIGGER trg_nguoi_dung_khoa_email BEFORE UPDATE ON nguoi_dung
  FOR EACH ROW EXECUTE FUNCTION nguoi_dung_khoa_email();
REVOKE ALL ON FUNCTION xu_ly_tai_khoan_moi(), dong_bo_ho_so_auth(), nguoi_dung_khoa_email() FROM PUBLIC,anon,authenticated;