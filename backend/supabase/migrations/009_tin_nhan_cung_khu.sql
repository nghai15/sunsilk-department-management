BEGIN;

CREATE OR REPLACE FUNCTION public.doi_tac_tin_nhan(p_nguoi_thue uuid)
RETURNS TABLE (luong_id uuid, nguoi_nhan_id uuid, so_phong text, khu_id uuid, ten_khu text)
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT DISTINCT
    md5(least(mine.id, peer.id)::text || greatest(mine.id, peer.id)::text)::uuid,
    u.id, r.so_phong::text, k.id,
    CASE WHEN k.ten = 'Nhà trọ Bình An' THEN 'Khu trọ Bình An' ELSE k.ten::text END
  FROM public.hop_dong mine
  JOIN public.phong_tro my_room ON my_room.id = mine.phong_id
  JOIN public.khu_tro k ON k.id = my_room.khu_tro_id
  JOIN public.phong_tro r ON r.khu_tro_id = k.id
  JOIN public.hop_dong peer ON peer.phong_id = r.id AND peer.trang_thai = 'hieu_luc'
  JOIN public.nguoi_dung u ON u.id = peer.nguoi_thue_id AND u.dang_hoat_dong AND u.vai_tro = 'nguoi_thue'
  WHERE mine.nguoi_thue_id = p_nguoi_thue AND mine.trang_thai = 'hieu_luc' AND u.id <> p_nguoi_thue;
$$;

CREATE OR REPLACE FUNCTION public.co_the_xem_luong_nguoi_thue(p_luong_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.vai_tro_hien_tai() = 'nguoi_thue' AND EXISTS (
    SELECT 1 FROM public.doi_tac_tin_nhan(auth.uid()) peer WHERE peer.luong_id = p_luong_id
  );
$$;
REVOKE ALL ON FUNCTION public.co_the_xem_luong_nguoi_thue(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.co_the_xem_luong_nguoi_thue(uuid) TO authenticated;

DROP POLICY IF EXISTS tin_nhan_xem ON public.tin_nhan;
CREATE POLICY tin_nhan_xem ON public.tin_nhan FOR SELECT TO authenticated
  USING (public.vai_tro_hien_tai() IS NOT NULL
    AND (nguoi_gui_id = auth.uid() OR nguoi_nhan_ids @> ARRAY[auth.uid()])
    AND (kenh <> 'nguoi_thue' OR public.co_the_xem_luong_nguoi_thue(luong_id)));

COMMIT;
