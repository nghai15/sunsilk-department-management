BEGIN;

DROP FUNCTION IF EXISTS public.thong_bao_cua_phong();
CREATE OR REPLACE FUNCTION public.thong_bao_cua_phong(p_luong_id uuid DEFAULT NULL)
RETURNS TABLE(id uuid, luong_id uuid, tieu_de text, noi_dung text, duong_dan text, tao_luc timestamptz, doc_luc timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT n.id, coalesce(active_contract.id,r.id), n.tieu_de::text, n.noi_dung,
    CASE WHEN issue.id IS NOT NULL THEN '/issue-management/'||issue.id ELSE n.duong_dan END,
    n.tao_luc,n.doc_luc
  FROM public.thong_bao n
  LEFT JOIN public.yeu_cau_hop_dong request ON request.id=public.uuid_an_toan(n.du_lieu->>'yeu_cau_id')
  LEFT JOIN public.su_co issue ON issue.id=public.uuid_an_toan(n.du_lieu->>'su_co_id')
  LEFT JOIN public.thanh_toan payment ON payment.id=public.uuid_an_toan(n.du_lieu->>'thanh_toan_id')
  LEFT JOIN public.hoa_don invoice ON invoice.id=coalesce(public.uuid_an_toan(n.du_lieu->>'hoa_don_id'),payment.hoa_don_id)
  LEFT JOIN public.hop_dong contract ON contract.id=coalesce(request.hop_dong_id,public.uuid_an_toan(n.du_lieu->>'hop_dong_id'))
  JOIN public.phong_tro r ON r.id=coalesce(issue.phong_id,invoice.phong_id,contract.phong_id)
  JOIN public.khu_tro k ON k.id=r.khu_tro_id AND k.chu_tro_id=auth.uid()
  LEFT JOIN public.hop_dong active_contract ON active_contract.phong_id=r.id AND active_contract.trang_thai='hieu_luc'
    AND EXISTS (SELECT 1 FROM public.nguoi_dung u WHERE u.id=active_contract.nguoi_thue_id AND u.dang_hoat_dong AND u.vai_tro='nguoi_thue')
  WHERE public.vai_tro_hien_tai()='chu_tro' AND n.nguoi_nhan_id=auth.uid()
    AND ((p_luong_id IS NULL AND n.doc_luc IS NULL) OR coalesce(active_contract.id,r.id)=p_luong_id)
    AND NOT (n.du_lieu @> '{"tin_nhan":true}')
  ORDER BY n.tao_luc DESC,n.id DESC;
$$;
REVOKE ALL ON FUNCTION public.thong_bao_cua_phong(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.thong_bao_cua_phong(uuid) TO authenticated;

COMMIT;
