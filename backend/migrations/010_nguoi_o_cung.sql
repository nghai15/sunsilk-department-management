BEGIN;

-- Additional resident accounts on a single room contract.
CREATE TABLE IF NOT EXISTS public.nguoi_o_cung (
  hop_dong_id uuid REFERENCES public.hop_dong(id) ON DELETE RESTRICT,
  nguoi_dung_id uuid NOT NULL REFERENCES public.nguoi_dung(id) ON DELETE RESTRICT,
  tao_luc timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.nguoi_o_cung DROP CONSTRAINT IF EXISTS nguoi_o_cung_pkey;
ALTER TABLE public.nguoi_o_cung ADD PRIMARY KEY (hop_dong_id,nguoi_dung_id);
CREATE INDEX IF NOT EXISTS nguoi_o_cung_nguoi_dung ON public.nguoi_o_cung(nguoi_dung_id);
ALTER TABLE public.nguoi_o_cung ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.nguoi_o_cung FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.nguoi_o_cung TO authenticated;
DROP POLICY IF EXISTS nguoi_o_cung_xem ON public.nguoi_o_cung;
CREATE POLICY nguoi_o_cung_xem ON public.nguoi_o_cung FOR SELECT TO authenticated
  USING (public.la_nhan_su_hop_dong(hop_dong_id) OR nguoi_dung_id=auth.uid());

CREATE OR REPLACE FUNCTION public.them_nguoi_o_cung(p_hop_dong_id uuid, p_nguoi_dung_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c public.hop_dong%ROWTYPE; capacity integer; residents integer;
BEGIN
  IF coalesce(public.vai_tro_hien_tai(),'') NOT IN ('chu_tro','quan_tri')
    OR NOT public.la_nhan_su_hop_dong(p_hop_dong_id) THEN
    RAISE EXCEPTION 'Bạn không có quyền thêm người ở cùng.' USING ERRCODE='42501';
  END IF;
  SELECT * INTO c FROM public.hop_dong WHERE id=p_hop_dong_id FOR UPDATE;
  IF c.trang_thai IS DISTINCT FROM 'hieu_luc' OR c.nguoi_thue_id=p_nguoi_dung_id THEN
    RAISE EXCEPTION 'Chọn người ở cùng khác người thuê chính trên hợp đồng đang hiệu lực.' USING ERRCODE='22023';
  END IF;
  SELECT so_nguoi_toi_da INTO capacity FROM public.phong_tro WHERE id=c.phong_id FOR SHARE;
  PERFORM 1 FROM public.nguoi_dung WHERE id=p_nguoi_dung_id AND vai_tro='nguoi_thue' AND dang_hoat_dong FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Chọn tài khoản người thuê đang hoạt động.' USING ERRCODE='22023'; END IF;
  IF EXISTS(SELECT 1 FROM public.nguoi_o_cung WHERE hop_dong_id=c.id AND nguoi_dung_id=p_nguoi_dung_id) THEN RETURN; END IF;
  IF EXISTS(SELECT 1 FROM public.hop_dong WHERE nguoi_thue_id=p_nguoi_dung_id AND trang_thai='hieu_luc')
    OR EXISTS(SELECT 1 FROM public.nguoi_o_cung o JOIN public.hop_dong h ON h.id=o.hop_dong_id
      WHERE h.trang_thai='hieu_luc' AND o.nguoi_dung_id=p_nguoi_dung_id) THEN
    RAISE EXCEPTION 'Người thuê đã có phòng đang hiệu lực.' USING ERRCODE='22023';
  END IF;
  SELECT count(*)+2 INTO residents FROM public.nguoi_o_cung WHERE hop_dong_id=c.id;
  IF residents>coalesce(capacity,0) THEN
    RAISE EXCEPTION 'Phòng đã đủ số người tối đa.' USING ERRCODE='22023';
  END IF;
  INSERT INTO public.nguoi_o_cung(hop_dong_id,nguoi_dung_id) VALUES(c.id,p_nguoi_dung_id);
  UPDATE public.hop_dong SET so_nguoi_o=residents WHERE id=c.id AND so_nguoi_o<residents;
END $$;
REVOKE ALL ON FUNCTION public.them_nguoi_o_cung(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.them_nguoi_o_cung(uuid,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.bao_ve_nguoi_o_cung() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NEW.trang_thai='hieu_luc' AND NEW.nguoi_thue_id IS NOT NULL THEN
    PERFORM 1 FROM public.nguoi_dung WHERE id=NEW.nguoi_thue_id FOR UPDATE;
    IF EXISTS(SELECT 1 FROM public.nguoi_o_cung o JOIN public.hop_dong h ON h.id=o.hop_dong_id
      WHERE h.trang_thai='hieu_luc' AND o.nguoi_dung_id=NEW.nguoi_thue_id) THEN
      RAISE EXCEPTION 'Người thuê đang ở cùng trong một phòng khác.' USING ERRCODE='22023';
    END IF;
    IF NEW.so_nguoi_o < (SELECT count(*)+1 FROM public.nguoi_o_cung WHERE hop_dong_id=NEW.id) THEN
      RAISE EXCEPTION 'Số người ở không thể thấp hơn số tài khoản đã liên kết.' USING ERRCODE='22023';
    END IF;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_bao_ve_nguoi_o_cung ON public.hop_dong;
CREATE TRIGGER trg_bao_ve_nguoi_o_cung BEFORE INSERT OR UPDATE OF nguoi_thue_id,trang_thai,so_nguoi_o ON public.hop_dong
  FOR EACH ROW EXECUTE FUNCTION public.bao_ve_nguoi_o_cung();

CREATE OR REPLACE FUNCTION public.la_nguoi_thue_phong(p_phong_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.hop_dong c LEFT JOIN public.nguoi_o_cung o ON o.hop_dong_id=c.id
    WHERE c.phong_id=p_phong_id AND c.trang_thai='hieu_luc' AND auth.uid() IN (c.nguoi_thue_id,o.nguoi_dung_id)
  );
$$;
CREATE OR REPLACE FUNCTION public.la_nguoi_thue_khu_tro(p_khu_tro_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.phong_tro r WHERE r.khu_tro_id=p_khu_tro_id AND public.la_nguoi_thue_phong(r.id)
  );
$$;

-- Each issued shared invoice keeps its original residents and shares.
CREATE TABLE IF NOT EXISTS public.phan_hoa_don_nguoio (
  hoa_don_id uuid REFERENCES public.hoa_don(id) ON DELETE CASCADE,
  nguoi_dung_id uuid REFERENCES public.nguoi_dung(id) ON DELETE RESTRICT,
  phan_tien numeric(12,2) CHECK(phan_tien>=0),
  ma_thanh_toan text NOT NULL UNIQUE DEFAULT ('SS'||upper(replace(gen_random_uuid()::text,'-',''))),
  PRIMARY KEY(hoa_don_id,nguoi_dung_id)
);
ALTER TABLE public.phan_hoa_don_nguoio ALTER COLUMN phan_tien DROP NOT NULL;
ALTER TABLE public.phan_hoa_don_nguoio ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phan_hoa_don_nguoio FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.tao_phan_hoa_don_nguoio() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE primary_id uuid; roommates uuid[]; primary_share numeric; resident_count integer;
BEGIN
  IF NEW.la_ban_nhap OR (TG_OP='UPDATE' AND NOT OLD.la_ban_nhap) THEN RETURN NEW; END IF;
  SELECT c.nguoi_thue_id,c.so_nguoi_o INTO primary_id,resident_count FROM public.hop_dong c
  WHERE c.id=NEW.hop_dong_id AND c.trang_thai='hieu_luc' FOR SHARE;
  IF NOT FOUND OR primary_id IS NULL THEN RETURN NEW; END IF;
  SELECT array_agg(nguoi_dung_id) INTO roommates FROM public.nguoi_o_cung WHERE hop_dong_id=NEW.hop_dong_id;
  IF roommates IS NULL THEN RETURN NEW; END IF;
  IF resident_count=2 AND cardinality(roommates)=1 THEN
    primary_share:=least(ceil(NEW.tong_tien/2),NEW.tong_tien);
  END IF;
  INSERT INTO public.phan_hoa_don_nguoio(hoa_don_id,nguoi_dung_id,phan_tien)
  SELECT NEW.id, resident, CASE WHEN resident=primary_id THEN primary_share ELSE NEW.tong_tien-primary_share END
  FROM unnest(array_prepend(primary_id,roommates)) AS resident
  ON CONFLICT(hoa_don_id,nguoi_dung_id) DO NOTHING;
  PERFORM public.gui_thong_bao(roommates,'hoa_don_sap_den_han','Hóa đơn phòng mới',
    'Xem hóa đơn và tình trạng thanh toán của phòng.','/billing/'||NEW.id,jsonb_build_object('hoa_don_id',NEW.id));
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_tao_phan_hoa_don_nguoio ON public.hoa_don;
CREATE TRIGGER trg_tao_phan_hoa_don_nguoio AFTER INSERT OR UPDATE OF la_ban_nhap ON public.hoa_don
  FOR EACH ROW EXECUTE FUNCTION public.tao_phan_hoa_don_nguoio();

CREATE OR REPLACE FUNCTION public.la_nguoi_o_hoa_don(p_hoa_don_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT public.vai_tro_hien_tai()='nguoi_thue' AND EXISTS(
    SELECT 1 FROM public.phan_hoa_don_nguoio WHERE hoa_don_id=p_hoa_don_id AND nguoi_dung_id=auth.uid()
  );
$$;
REVOKE ALL ON FUNCTION public.la_nguoi_o_hoa_don(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.la_nguoi_o_hoa_don(uuid) TO authenticated;
DROP POLICY IF EXISTS hoa_don_nguoi_o_cung_xem ON public.hoa_don;
CREATE POLICY hoa_don_nguoi_o_cung_xem ON public.hoa_don FOR SELECT TO authenticated
  USING (NOT la_ban_nhap AND public.la_nguoi_o_hoa_don(id));

CREATE OR REPLACE FUNCTION public.phan_thanh_toan_cua_toi(p_hoa_don_id uuid)
RETURNS TABLE(ma_thanh_toan text, phan_tien numeric, da_thu numeric, con_phan numeric, con_tong numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT p.ma_thanh_toan,p.phan_tien,a.mine,
    CASE WHEN p.phan_tien IS NOT NULL THEN least(a.remaining,greatest(0,p.phan_tien-a.mine)) END,a.remaining
  FROM public.phan_hoa_don_nguoio p JOIN public.hoa_don b ON b.id=p.hoa_don_id
  CROSS JOIN LATERAL (
    SELECT coalesce(sum(t.so_tien) FILTER(WHERE t.nguoi_gui_id=auth.uid()),0) AS mine,
      greatest(0,b.tong_tien-coalesce(sum(t.so_tien),0)) AS remaining
    FROM public.thanh_toan t WHERE t.hoa_don_id=b.id AND t.trang_thai='da_duyet'
  ) a
  WHERE p.hoa_don_id=p_hoa_don_id AND p.nguoi_dung_id=auth.uid()
    AND public.vai_tro_hien_tai()='nguoi_thue' AND NOT b.la_ban_nhap;
$$;
REVOKE ALL ON FUNCTION public.phan_thanh_toan_cua_toi(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.phan_thanh_toan_cua_toi(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.phan_bo_giao_dich(p_id bigint,p_ma text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE g giao_dich_ngan_hang; b hoa_don; v_paid numeric; v_amount numeric; v_tenant uuid; v_resident uuid; v_recipients uuid[];
BEGIN
 SELECT * INTO g FROM giao_dich_ngan_hang WHERE id=p_id FOR UPDATE;
 IF NOT FOUND OR g.da_phan_bo>0 OR g.trang_thai='da_xu_ly' THEN RETURN; END IF;
 SELECT p.nguoi_dung_id INTO v_resident
 FROM public.phan_hoa_don_nguoio p WHERE p.ma_thanh_toan=upper(trim(p_ma));
 SELECT h.* INTO b FROM hoa_don h JOIN phong_tro r ON r.id=h.phong_id JOIN khu_tro k ON k.id=r.khu_tro_id
 WHERE (h.ma_thanh_toan=upper(trim(p_ma)) OR h.id=(
   SELECT p.hoa_don_id FROM public.phan_hoa_don_nguoio p WHERE p.ma_thanh_toan=upper(trim(p_ma))
 )) AND NOT h.la_ban_nhap
 AND k.thanh_toan_tu_dong AND k.ma_bin_ngan_hang=g.ma_bin AND k.so_tai_khoan=g.tai_khoan FOR UPDATE OF h;
 IF NOT FOUND THEN RETURN; END IF;
 SELECT coalesce(sum(so_tien),0) INTO v_paid FROM thanh_toan WHERE hoa_don_id=b.id AND trang_thai='da_duyet';
 v_amount:=least(g.so_tien,greatest(0,b.tong_tien-v_paid));
 UPDATE giao_dich_ngan_hang SET hoa_don_id=b.id,da_phan_bo=v_amount,
 trang_thai=CASE WHEN v_amount=g.so_tien THEN 'da_khop' ELSE 'can_doi_soat' END WHERE id=g.id;
 IF v_amount=0 THEN RETURN; END IF;
 SELECT nguoi_thue_id INTO v_tenant FROM hop_dong WHERE id=b.hop_dong_id;
 INSERT INTO thanh_toan(hoa_don_id,so_tien,trang_thai,duyet_luc,ma_giao_dich,ghi_chu,giao_dich_ngan_hang_id,nguoi_gui_id)
 VALUES(b.id,v_amount,'da_duyet',now(),'SEPAY-'||g.id,'Tự động xác nhận qua SePay',g.id,v_resident);
 PERFORM dong_bo_trang_thai_hoa_don(b.id);
 SELECT coalesce(array_agg(DISTINCT nguoi_dung_id), ARRAY[v_tenant]) INTO v_recipients
 FROM public.phan_hoa_don_nguoio WHERE hoa_don_id=b.id;
 PERFORM gui_thong_bao(v_recipients,'thanh_toan','Đã nhận tiền chuyển khoản',
 'Hóa đơn '||b.thang_nam||' đã ghi nhận '||v_amount||' đồng.','/billing/'||b.id,jsonb_build_object('hoa_don_id',b.id));
END $$;

CREATE OR REPLACE FUNCTION public.doi_tac_tin_nhan(p_nguoi_thue uuid)
RETURNS TABLE (luong_id uuid, nguoi_nhan_id uuid, so_phong text, khu_id uuid, ten_khu text)
LANGUAGE sql STABLE SET search_path=public AS $$
  WITH residents AS (
    SELECT c.id AS thread_key,c.phong_id,c.nguoi_thue_id AS resident_id,false AS roommate
    FROM public.hop_dong c WHERE c.trang_thai='hieu_luc'
    UNION ALL
    SELECT md5(c.id::text||o.nguoi_dung_id::text)::uuid,c.phong_id,o.nguoi_dung_id,true
    FROM public.hop_dong c JOIN public.nguoi_o_cung o ON o.hop_dong_id=c.id WHERE c.trang_thai='hieu_luc'
  )
  SELECT DISTINCT md5(least(mine.thread_key,peer.thread_key)::text||greatest(mine.thread_key,peer.thread_key)::text)::uuid,
    u.id, r.so_phong::text || CASE WHEN peer.roommate THEN ' · Người ở cùng' ELSE '' END, k.id,
    CASE WHEN k.ten='Nhà trọ Bình An' THEN 'Khu trọ Bình An' ELSE k.ten::text END
  FROM residents mine JOIN public.phong_tro my_room ON my_room.id=mine.phong_id
  JOIN public.khu_tro k ON k.id=my_room.khu_tro_id
  JOIN public.phong_tro r ON r.khu_tro_id=k.id
  JOIN residents peer ON peer.phong_id=r.id
  JOIN public.nguoi_dung u ON u.id=peer.resident_id AND u.dang_hoat_dong AND u.vai_tro='nguoi_thue'
  WHERE mine.resident_id=p_nguoi_thue AND u.id<>p_nguoi_thue;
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

CREATE OR REPLACE FUNCTION public.tao_hop_dong_day_du(p_du_lieu jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r phong_tro; v_id uuid; v_start date; v_period date; v_service jsonb; v_count int; v_account uuid; v_accounts uuid[];
BEGIN
 IF COALESCE(vai_tro_hien_tai(),'') NOT IN ('chu_tro','quan_tri') THEN RAISE EXCEPTION 'Không có quyền tạo hợp đồng' USING ERRCODE='42501'; END IF;
 SELECT * INTO r FROM phong_tro WHERE id=(p_du_lieu->>'phong_id')::uuid FOR UPDATE;
 IF NOT FOUND OR r.trang_thai<>'trong' THEN RAISE EXCEPTION 'Phòng không còn trống' USING ERRCODE='22023'; END IF;
 IF NOT EXISTS(SELECT 1 FROM nguoi_dung WHERE id=(p_du_lieu->>'nguoi_thue_id')::uuid AND vai_tro='nguoi_thue' AND dang_hoat_dong) THEN RAISE EXCEPTION 'Người thuê không hợp lệ' USING ERRCODE='22023'; END IF;

 IF EXISTS(SELECT 1 FROM hop_dong WHERE nguoi_thue_id=(p_du_lieu->>'nguoi_thue_id')::uuid AND trang_thai='hieu_luc') THEN
  RAISE EXCEPTION 'Người thuê đã có hợp đồng đang hiệu lực. Cần kết thúc hợp đồng cũ trước khi tạo hợp đồng mới.' USING ERRCODE='22023';
 END IF;
 v_start:=(p_du_lieu->>'ngay_bat_dau')::date;
 v_count:=(p_du_lieu->>'so_nguoi_o')::int;
 IF v_start IS NULL OR v_start>(now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date OR v_count IS NULL OR v_count<1 OR v_count>r.so_nguoi_toi_da
 OR COALESCE((p_du_lieu->>'gia_thue')::numeric,-1)<0 OR COALESCE((p_du_lieu->>'tien_coc')::numeric,-1)<0
 OR COALESCE((p_du_lieu->>'dien_ban_dau')::int,-1)<0 OR COALESCE((p_du_lieu->>'nuoc_ban_dau')::int,-1)<0 THEN RAISE EXCEPTION 'Ngày, số người, giá thuê hoặc chỉ số không hợp lệ' USING ERRCODE='22023'; END IF;
 IF jsonb_typeof(coalesce(p_du_lieu->'nguoi_o_cung','[]'::jsonb))<>'array' THEN
   RAISE EXCEPTION 'Danh sách tài khoản người ở cùng không hợp lệ.' USING ERRCODE='22023';
 END IF;
 SELECT coalesce(array_agg(DISTINCT resident::uuid),'{}') INTO v_accounts
 FROM jsonb_array_elements_text(coalesce(p_du_lieu->'nguoi_o_cung','[]'::jsonb)) AS resident
 WHERE resident IS NOT NULL AND resident::uuid<>(p_du_lieu->>'nguoi_thue_id')::uuid;
 IF cardinality(v_accounts)<>v_count-1
    OR cardinality(v_accounts)<>jsonb_array_length(coalesce(p_du_lieu->'nguoi_o_cung','[]'::jsonb)) THEN
   RAISE EXCEPTION 'Chọn đúng một tài khoản khác nhau cho mỗi người ở.' USING ERRCODE='22023';
 END IF;
 PERFORM id FROM public.nguoi_dung
 WHERE id=ANY(array_prepend((p_du_lieu->>'nguoi_thue_id')::uuid,v_accounts)) ORDER BY id FOR UPDATE;
 INSERT INTO hop_dong(phong_id,nguoi_thue_id,ngay_bat_dau,ngay_ket_thuc,gia_thue,tien_coc,ngay_thanh_toan,so_nguoi_o,ghi_chu)
 VALUES(r.id,(p_du_lieu->>'nguoi_thue_id')::uuid,v_start,COALESCE(NULLIF(p_du_lieu->>'ngay_ket_thuc','')::date,(v_start+interval '6 months')::date),(p_du_lieu->>'gia_thue')::numeric,(p_du_lieu->>'tien_coc')::numeric,(p_du_lieu->>'ngay_thanh_toan')::int,v_count,NULLIF(p_du_lieu->>'ghi_chu','')) RETURNING id INTO v_id;
 FOREACH v_account IN ARRAY v_accounts LOOP
   PERFORM public.them_nguoi_o_cung(v_id,v_account);
 END LOOP;
 v_period:=(date_trunc('month',v_start)-interval '1 month')::date;
 INSERT INTO chi_so_cong_to(phong_id,loai,ky,chi_so_cu,chi_so_moi,nguoi_ghi_id) VALUES
 (r.id,'dien',v_period,(p_du_lieu->>'dien_ban_dau')::int,(p_du_lieu->>'dien_ban_dau')::int,auth.uid()),
 (r.id,'nuoc',v_period,(p_du_lieu->>'nuoc_ban_dau')::int,(p_du_lieu->>'nuoc_ban_dau')::int,auth.uid()) ON CONFLICT(phong_id,loai,ky) DO NOTHING;
 FOR v_service IN SELECT value FROM jsonb_array_elements(COALESCE(p_du_lieu->'dich_vu','[]')) LOOP
  IF NOT EXISTS(SELECT 1 FROM phi_dich_vu WHERE id=(v_service->>'id')::uuid AND khu_tro_id=r.khu_tro_id AND dang_hoat_dong) THEN RAISE EXCEPTION 'Dịch vụ không thuộc khu trọ' USING ERRCODE='22023'; END IF;
  INSERT INTO dich_vu_hop_dong(hop_dong_id,phi_dich_vu_id,so_luong) VALUES(v_id,(v_service->>'id')::uuid,(v_service->>'so_luong')::int);
 END LOOP;
 RETURN v_id;
END $$;

CREATE OR REPLACE FUNCTION public.tao_hop_dong_co_nguoi_o(p_du_lieu jsonb)
RETURNS uuid LANGUAGE sql SET search_path=public AS $$
  SELECT public.tao_hop_dong_day_du(p_du_lieu);
$$;
REVOKE ALL ON FUNCTION public.tao_hop_dong_co_nguoi_o(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.tao_hop_dong_co_nguoi_o(jsonb) TO authenticated;

COMMIT;
