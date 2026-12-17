BEGIN;

CREATE OR REPLACE FUNCTION public.nhom_tin_nhan_giua_phong(p_nguoi_thue uuid)
RETURNS TABLE (luong_id uuid, nguoi_nhan_id uuid, so_phong text, khu_id uuid, ten_khu text)
LANGUAGE sql STABLE SET search_path = public AS $$
  WITH residents AS (
    SELECT c.id AS contract_id, c.phong_id, c.nguoi_thue_id AS resident_id
    FROM public.hop_dong c WHERE c.trang_thai = 'hieu_luc'
    UNION
    SELECT c.id, c.phong_id, o.nguoi_dung_id
    FROM public.hop_dong c JOIN public.nguoi_o_cung o ON o.hop_dong_id = c.id
    WHERE c.trang_thai = 'hieu_luc'
  )
  SELECT DISTINCT
    md5('room-group:' || least(mine.contract_id, target.id)::text || ':' || greatest(mine.contract_id, target.id)::text)::uuid,
    recipient.resident_id, r.so_phong::text, k.id,
    CASE WHEN k.ten = 'Nhà trọ Bình An' THEN 'Khu trọ Bình An' ELSE k.ten::text END
  FROM residents mine
  JOIN public.phong_tro my_room ON my_room.id = mine.phong_id
  JOIN public.khu_tro k ON k.id = my_room.khu_tro_id
  JOIN public.phong_tro r ON r.khu_tro_id = k.id AND r.id <> my_room.id
  JOIN public.hop_dong target ON target.phong_id = r.id AND target.trang_thai = 'hieu_luc'
  JOIN residents recipient ON recipient.contract_id IN (mine.contract_id, target.id)
  JOIN public.nguoi_dung u ON u.id = recipient.resident_id AND u.dang_hoat_dong AND u.vai_tro = 'nguoi_thue'
  WHERE mine.resident_id = p_nguoi_thue AND recipient.resident_id <> p_nguoi_thue
    AND EXISTS (
      SELECT 1 FROM residents member JOIN public.nguoi_dung active ON active.id = member.resident_id
      WHERE member.contract_id = target.id AND active.dang_hoat_dong AND active.vai_tro = 'nguoi_thue'
    );
$$;
REVOKE ALL ON FUNCTION public.nhom_tin_nhan_giua_phong(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.co_the_xem_luong_nguoi_thue(p_luong_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.vai_tro_hien_tai() = 'nguoi_thue' AND (
    EXISTS (SELECT 1 FROM public.nhom_tin_nhan_giua_phong(auth.uid()) room WHERE room.luong_id = p_luong_id)
    OR EXISTS (SELECT 1 FROM public.doi_tac_tin_nhan(auth.uid()) peer WHERE peer.luong_id = p_luong_id)
  );
$$;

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
       OR (me.vai_tro = 'nguoi_thue' AND (c.nguoi_thue_id = me.id OR EXISTS (
           SELECT 1 FROM public.nguoi_o_cung o WHERE o.hop_dong_id=c.id AND o.nguoi_dung_id=me.id))
         AND EXISTS (SELECT 1 FROM public.nguoi_dung u WHERE u.id = k.chu_tro_id AND u.dang_hoat_dong AND u.vai_tro = 'chu_tro'))
    UNION ALL
    SELECT DISTINCT 'nguoi_thue', peer.luong_id, peer.so_phong, peer.khu_id, peer.ten_khu, true
    FROM me CROSS JOIN LATERAL public.nhom_tin_nhan_giua_phong(me.id) peer WHERE me.vai_tro = 'nguoi_thue'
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
    SELECT array_agg(DISTINCT recipient.id), 'Tin nhắn · ' || k.ten || ' · ' || r.so_phong
    INTO recipients, title
    FROM public.hop_dong c
    JOIN public.phong_tro r ON r.id = c.phong_id
    JOIN public.khu_tro k ON k.id = r.khu_tro_id
    CROSS JOIN LATERAL (
      SELECT array_prepend(c.nguoi_thue_id,ARRAY(SELECT o.nguoi_dung_id FROM public.nguoi_o_cung o WHERE o.hop_dong_id=c.id)) AS ids
    ) residents
    JOIN public.nguoi_dung recipient ON recipient.dang_hoat_dong AND (
      (actor.vai_tro = 'chu_tro' AND k.chu_tro_id = actor.id AND recipient.id=ANY(residents.ids) AND recipient.vai_tro = 'nguoi_thue')
      OR (actor.vai_tro = 'nguoi_thue' AND actor.id=ANY(residents.ids) AND recipient.id <> actor.id
        AND ((recipient.id = k.chu_tro_id AND recipient.vai_tro = 'chu_tro')
          OR (recipient.id=ANY(residents.ids) AND recipient.vai_tro = 'nguoi_thue')))
    )
    WHERE c.id = p_luong_id AND c.trang_thai = 'hieu_luc' GROUP BY k.ten,r.so_phong;
  ELSIF p_kenh = 'nguoi_thue' AND actor.vai_tro = 'nguoi_thue' THEN
    SELECT array_agg(DISTINCT peer.nguoi_nhan_id), 'Tin nhắn từ người thuê' INTO recipients, title
    FROM public.nhom_tin_nhan_giua_phong(actor.id) peer WHERE peer.luong_id = p_luong_id;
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
    LEFT JOIN public.nguoi_o_cung roommate ON roommate.hop_dong_id=c.id
    JOIN public.nguoi_dung u ON u.id IN (c.nguoi_thue_id, roommate.nguoi_dung_id) AND u.dang_hoat_dong AND u.vai_tro = 'nguoi_thue'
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
COMMIT;
