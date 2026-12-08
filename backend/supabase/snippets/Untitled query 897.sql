UPDATE storage.buckets SET allowed_mime_types = ARRAY['image/jpeg','image/png','image/webp','application/pdf'] WHERE id = 'hop-dong-goc';
CREATE OR REPLACE FUNCTION public.kiem_tra_anh_hop_dong() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE p text;
BEGIN
 IF cardinality(NEW.anh_hop_dong)>10 THEN RAISE EXCEPTION 'Tối đa 10 file hợp đồng'; END IF;
 IF TG_OP='INSERT' OR NEW.anh_hop_dong IS DISTINCT FROM OLD.anh_hop_dong THEN
  FOREACH p IN ARRAY NEW.anh_hop_dong LOOP
   IF p IS NULL OR split_part(p,'/',1)<>NEW.id::text OR p !~* '\.(jpg|jpeg|png|webp|pdf)$' OR NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='hop-dong-goc' AND name=p) THEN RAISE EXCEPTION 'File hợp đồng không hợp lệ'; END IF;
  END LOOP;
 END IF;
 RETURN NEW;
END $$;