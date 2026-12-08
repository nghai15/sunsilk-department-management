BEGIN;

CREATE TABLE IF NOT EXISTS public.tin_nhan (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kenh text NOT NULL CHECK (kenh IN ('phong', 'quan_tri', 'tat_ca')),
  luong_id uuid NOT NULL,
  nguoi_gui_id uuid NOT NULL,
  ten_nguoi_gui text NOT NULL,
  nguoi_nhan_ids uuid[] NOT NULL CHECK (cardinality(nguoi_nhan_ids) > 0),
  noi_dung text NOT NULL CHECK (char_length(btrim(noi_dung)) BETWEEN 1 AND 2000),
  tao_luc timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS tin_nhan_luong ON public.tin_nhan (kenh, luong_id, tao_luc DESC, id DESC);
CREATE INDEX IF NOT EXISTS tin_nhan_nguoi_nhan ON public.tin_nhan USING gin (nguoi_nhan_ids);
ALTER TABLE public.tin_nhan ADD COLUMN IF NOT EXISTS tep_duong_dan text, ADD COLUMN IF NOT EXISTS tep_loai text;
ALTER TABLE public.tin_nhan DROP CONSTRAINT IF EXISTS tin_nhan_kenh_check, DROP CONSTRAINT IF EXISTS tin_nhan_noi_dung_check;
ALTER TABLE public.tin_nhan
  ADD CONSTRAINT tin_nhan_kenh_check CHECK (kenh IN ('phong', 'quan_tri', 'tat_ca', 'nguoi_thue')),
  ADD CONSTRAINT tin_nhan_noi_dung_check CHECK (
    char_length(btrim(noi_dung)) <= 2000 AND (btrim(noi_dung) <> '' OR tep_duong_dan IS NOT NULL)
    AND ((tep_duong_dan IS NULL) = (tep_loai IS NULL))
  );
CREATE UNIQUE INDEX IF NOT EXISTS tin_nhan_tep ON public.tin_nhan (tep_duong_dan) WHERE tep_duong_dan IS NOT NULL;
ALTER TABLE public.tin_nhan ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tin_nhan FROM PUBLIC, anon, authenticated;
GRANT SELECT (id, kenh, luong_id, nguoi_gui_id, ten_nguoi_gui, noi_dung, tao_luc, tep_duong_dan, tep_loai) ON public.tin_nhan TO authenticated;
DROP POLICY IF EXISTS tin_nhan_xem ON public.tin_nhan;
CREATE POLICY tin_nhan_xem ON public.tin_nhan FOR SELECT TO authenticated
  USING (public.vai_tro_hien_tai() IS NOT NULL AND
    (nguoi_gui_id = auth.uid() OR nguoi_nhan_ids @> ARRAY[auth.uid()]));

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('tep-tin-nhan', 'tep-tin-nhan', false, 20971520,
  ARRAY['image/jpeg','image/gif','video/mp4','video/webm','video/quicktime'])
ON CONFLICT (id) DO UPDATE SET public = false,
  file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

DROP POLICY IF EXISTS tep_tin_nhan_them ON storage.objects;
CREATE POLICY tep_tin_nhan_them ON storage.objects FOR INSERT TO authenticated WITH CHECK (
  bucket_id = 'tep-tin-nhan' AND public.vai_tro_hien_tai() IS NOT NULL
  AND (storage.foldername(name)) = ARRAY[auth.uid()::text]
);
DROP POLICY IF EXISTS tep_tin_nhan_xem ON storage.objects;
CREATE POLICY tep_tin_nhan_xem ON storage.objects FOR SELECT TO authenticated USING (
  bucket_id = 'tep-tin-nhan' AND public.vai_tro_hien_tai() IS NOT NULL AND (
    (storage.foldername(name))[1] = auth.uid()::text
    OR EXISTS (SELECT 1 FROM public.tin_nhan t WHERE t.tep_duong_dan = name)
  )
);
DROP POLICY IF EXISTS tep_tin_nhan_xoa ON storage.objects;
CREATE POLICY tep_tin_nhan_xoa ON storage.objects FOR DELETE TO authenticated USING (
  bucket_id = 'tep-tin-nhan' AND (storage.foldername(name))[1] = auth.uid()::text
  AND NOT EXISTS (SELECT 1 FROM public.tin_nhan t WHERE t.tep_duong_dan = name)
);

CREATE OR REPLACE FUNCTION public.doi_tac_tin_nhan(p_nguoi_thue uuid)
RETURNS TABLE (luong_id uuid, nguoi_nhan_id uuid, so_phong text, khu_id uuid, ten_khu text)
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT DISTINCT
    md5(least(mine.id, peer.id)::text || greatest(mine.id, peer.id)::text)::uuid,
    u.id, r.so_phong::text, k.id,
    CASE WHEN k.ten = 'Nhà trọ Bình An' THEN 'Khu trọ Bình An' ELSE k.ten::text END
  FROM public.hop_dong mine
  JOIN public.phong_tro my_room ON my_room.id = mine.phong_id
  JOIN public.khu_tro my_property ON my_property.id = my_room.khu_tro_id
  JOIN public.khu_tro k ON k.chu_tro_id = my_property.chu_tro_id
  JOIN public.phong_tro r ON r.khu_tro_id = k.id
  JOIN public.hop_dong peer ON peer.phong_id = r.id AND peer.trang_thai = 'hieu_luc'
  JOIN public.nguoi_dung u ON u.id = peer.nguoi_thue_id AND u.dang_hoat_dong AND u.vai_tro = 'nguoi_thue'
  WHERE mine.nguoi_thue_id = p_nguoi_thue AND mine.trang_thai = 'hieu_luc' AND u.id <> p_nguoi_thue;
$$;
REVOKE ALL ON FUNCTION public.doi_tac_tin_nhan(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.danh_sach_luong_tin_nhan()
RETURNS TABLE (kenh text, luong_id uuid, tieu_de text, khu_id uuid, ten_khu text, co_the_gui boolean, chua_doc bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH me AS (
    SELECT id, vai_tro FROM public.nguoi_dung WHERE id = auth.uid() AND dang_hoat_dong
  ), luong AS (
    SELECT 'phong'::text AS kenh, coalesce(c.id, r.id) AS luong_id, r.so_phong::text AS tieu_de,
      k.id AS khu_id,
      CASE WHEN k.ten = 'Nhà trọ Bình An' THEN 'Khu trọ Bình An' ELSE k.ten::text END AS ten_khu,
      c.id IS NOT NULL AS co_the_gui
    FROM me CROSS JOIN public.khu_tro k
    JOIN public.phong_tro r ON r.khu_tro_id = k.id
    LEFT JOIN public.hop_dong c ON c.phong_id = r.id AND c.trang_thai = 'hieu_luc'
      AND EXISTS (SELECT 1 FROM public.nguoi_dung u WHERE u.id = c.nguoi_thue_id AND u.dang_hoat_dong AND u.vai_tro = 'nguoi_thue')
    WHERE (me.vai_tro = 'chu_tro' AND k.chu_tro_id = me.id)
       OR (me.vai_tro = 'nguoi_thue' AND c.nguoi_thue_id = me.id
         AND EXISTS (SELECT 1 FROM public.nguoi_dung u WHERE u.id = k.chu_tro_id AND u.dang_hoat_dong AND u.vai_tro = 'chu_tro'))
    UNION ALL
    SELECT 'nguoi_thue', peer.luong_id, peer.so_phong, peer.khu_id, peer.ten_khu, true
    FROM me CROSS JOIN LATERAL public.doi_tac_tin_nhan(me.id) peer WHERE me.vai_tro = 'nguoi_thue'
    UNION ALL
    SELECT 'quan_tri', me.id, 'Quản trị & quản lý', NULL, NULL,
      EXISTS (SELECT 1 FROM public.nguoi_dung u WHERE u.dang_hoat_dong AND u.vai_tro IN ('quan_tri', 'quan_ly'))
    FROM me WHERE me.vai_tro = 'chu_tro'
    UNION ALL
    SELECT 'quan_tri', u.id, u.ho_ten::text, NULL, NULL, true
    FROM me CROSS JOIN public.nguoi_dung u
    WHERE me.vai_tro IN ('quan_tri', 'quan_ly') AND u.vai_tro = 'chu_tro' AND u.dang_hoat_dong
    UNION ALL
    SELECT 'tat_ca', me.id, 'Tất cả phòng', NULL, NULL, true FROM me WHERE me.vai_tro = 'chu_tro'
    UNION ALL
    SELECT DISTINCT 'tat_ca', t.luong_id, 'Thông báo chung', NULL::uuid, NULL::text, false
    FROM me JOIN public.tin_nhan t ON t.kenh = 'tat_ca' AND t.nguoi_nhan_ids @> ARRAY[me.id]
    WHERE me.vai_tro = 'nguoi_thue'
  ), unread AS (
    SELECT t.kenh, t.luong_id, count(DISTINCT t.id) AS chua_doc
    FROM public.thong_bao n
    JOIN public.tin_nhan t ON t.id = public.uuid_an_toan(n.du_lieu->>'tin_nhan_id')
      AND t.nguoi_nhan_ids @> ARRAY[auth.uid()]
    WHERE n.nguoi_nhan_id = auth.uid() AND n.doc_luc IS NULL
      AND n.du_lieu @> '{"tin_nhan":true}'::jsonb GROUP BY 1, 2
  )
  SELECT l.*, coalesce(u.chua_doc, 0) FROM luong l
  LEFT JOIN unread u ON u.kenh = l.kenh AND u.luong_id = l.luong_id
  ORDER BY l.khu_id NULLS FIRST, l.co_the_gui DESC, l.tieu_de, l.luong_id;
$$;

CREATE OR REPLACE FUNCTION public.so_tin_nhan_chua_doc()
RETURNS bigint LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT coalesce(sum(chua_doc), 0)::bigint FROM public.danh_sach_luong_tin_nhan();
$$;

DROP FUNCTION IF EXISTS public.gui_tin_nhan(text, uuid, text);
CREATE OR REPLACE FUNCTION public.gui_tin_nhan(p_kenh text, p_luong_id uuid, p_noi_dung text, p_tep text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  actor public.nguoi_dung%ROWTYPE;
  recipients uuid[];
  title text;
  new_id uuid;
  mime_type text;
  body text := btrim(coalesce(p_noi_dung, ''));
BEGIN
  SELECT * INTO actor FROM public.nguoi_dung WHERE id = auth.uid() AND dang_hoat_dong;
  IF NOT FOUND THEN RAISE EXCEPTION 'Tài khoản không hoạt động.' USING ERRCODE = '42501'; END IF;
  IF char_length(body) > 2000 OR (body = '' AND p_tep IS NULL) THEN
    RAISE EXCEPTION 'Nhập tin nhắn hoặc chọn tệp đính kèm.' USING ERRCODE = '22023';
  END IF;

  IF p_kenh = 'phong' THEN
    SELECT ARRAY[recipient.id], 'Tin nhắn · ' || k.ten || ' · ' || r.so_phong
    INTO recipients, title
    FROM public.hop_dong c
    JOIN public.phong_tro r ON r.id = c.phong_id
    JOIN public.khu_tro k ON k.id = r.khu_tro_id
    JOIN public.nguoi_dung recipient ON recipient.dang_hoat_dong AND (
      (actor.vai_tro = 'chu_tro' AND k.chu_tro_id = actor.id AND recipient.id = c.nguoi_thue_id AND recipient.vai_tro = 'nguoi_thue')
      OR (actor.vai_tro = 'nguoi_thue' AND c.nguoi_thue_id = actor.id AND recipient.id = k.chu_tro_id AND recipient.vai_tro = 'chu_tro')
    )
    WHERE c.id = p_luong_id AND c.trang_thai = 'hieu_luc';
  ELSIF p_kenh = 'nguoi_thue' AND actor.vai_tro = 'nguoi_thue' THEN
    SELECT ARRAY[peer.nguoi_nhan_id], 'Tin nhắn từ người thuê' INTO recipients, title
    FROM public.doi_tac_tin_nhan(actor.id) peer WHERE peer.luong_id = p_luong_id;
  ELSIF p_kenh = 'quan_tri' AND (
      (actor.vai_tro = 'chu_tro' AND p_luong_id = actor.id)
      OR (actor.vai_tro IN ('quan_tri', 'quan_ly') AND EXISTS (
        SELECT 1 FROM public.nguoi_dung u WHERE u.id = p_luong_id AND u.vai_tro = 'chu_tro' AND u.dang_hoat_dong
      ))) THEN
    SELECT array_agg(u.id), 'Tin nhắn · Quản trị & quản lý' INTO recipients, title
    FROM public.nguoi_dung u WHERE u.dang_hoat_dong AND u.id <> actor.id
      AND (u.vai_tro IN ('quan_tri', 'quan_ly') OR u.id = p_luong_id);
  ELSIF p_kenh = 'tat_ca' AND actor.vai_tro = 'chu_tro' AND p_luong_id = actor.id THEN
    SELECT array_agg(DISTINCT u.id), 'Tin nhắn · Tất cả phòng' INTO recipients, title
    FROM public.khu_tro k JOIN public.phong_tro r ON r.khu_tro_id = k.id
    JOIN public.hop_dong c ON c.phong_id = r.id AND c.trang_thai = 'hieu_luc'
    JOIN public.nguoi_dung u ON u.id = c.nguoi_thue_id AND u.dang_hoat_dong AND u.vai_tro = 'nguoi_thue'
    WHERE k.chu_tro_id = actor.id;
  END IF;
  IF coalesce(cardinality(recipients), 0) = 0 THEN
    RAISE EXCEPTION 'Bạn không thể gửi tin nhắn trong cuộc trò chuyện này hoặc nhóm chưa có người nhận.' USING ERRCODE = '42501';
  END IF;

  IF p_tep IS NOT NULL THEN
    SELECT o.metadata->>'mimetype' INTO mime_type FROM storage.objects o
    WHERE o.bucket_id = 'tep-tin-nhan' AND o.name = p_tep
      AND (storage.foldername(o.name)) = ARRAY[actor.id::text]
      AND o.metadata->>'mimetype' IN ('image/jpeg','image/gif','video/mp4','video/webm','video/quicktime')
      AND (o.metadata->>'size')::bigint BETWEEN 1 AND 20971520
    FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Tệp đính kèm không hợp lệ.' USING ERRCODE = '22023'; END IF;
  END IF;

  INSERT INTO public.tin_nhan (kenh, luong_id, nguoi_gui_id, ten_nguoi_gui, nguoi_nhan_ids, noi_dung, tep_duong_dan, tep_loai)
  VALUES (p_kenh, p_luong_id, actor.id, actor.ho_ten, recipients, body, p_tep, mime_type)
  RETURNING id INTO new_id;

  -- Keep the message text inside the inbox, off the lock screen.
  PERFORM public.gui_thong_bao(recipients, 'thong_bao_chung', left(title, 200), 'Bạn có tin nhắn mới.',
    '/tin-nhan?kenh=' || p_kenh || '&luong=' || p_luong_id,
    jsonb_build_object('tin_nhan', true, 'kenh', p_kenh, 'luong', p_luong_id, 'tin_nhan_id', new_id));
  RETURN new_id;
END $$;

REVOKE ALL ON FUNCTION public.danh_sach_luong_tin_nhan(), public.gui_tin_nhan(text, uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.danh_sach_luong_tin_nhan(), public.gui_tin_nhan(text, uuid, text, text) TO authenticated;
REVOKE ALL ON FUNCTION public.so_tin_nhan_chua_doc() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.so_tin_nhan_chua_doc() TO authenticated;

COMMIT;
