import { adminClient } from "../_shared/supabase.ts";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });

const TTL_MS = 10 * 60 * 1000, COOLDOWN_MS = 60 * 1000, MAX_PER_HOUR = 5, MAX_TRIES = 5;
const PURPOSE: Record<string, "doi_email" | "doi_mat_khau"> = {
  email_request: "doi_email", email_confirm: "doi_email",
  password_request: "doi_mat_khau", password_confirm: "doi_mat_khau",
};
type Admin = ReturnType<typeof adminClient>;

async function hash(...parts: string[]) {
  const data = new TextEncoder().encode(parts.join("|"));
  const buf = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, "0")).join("");
}
const newCode = () => String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, "0");
function normalizeEmail(value: unknown) {
  const email = typeof value === "string" ? value.trim().toLowerCase() : "";
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : "";
}

async function sendMail(to: string, subject: string, body: string) {
  const url = Deno.env.get("EMAIL_RELAY_URL"), secret = Deno.env.get("EMAIL_RELAY_SECRET");
  if (!url || !secret) return false;
  try {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ secret, to, subject, body }), signal: AbortSignal.timeout(15000) });
    const result = await res.json().catch(() => ({}));
    if (result.ok === true) return true;
    console.error("relay error:", result.error ?? res.status);
  } catch { console.error("relay unreachable"); }
  return false;
}

async function issueCode(admin: Admin, userId: string, purpose: string, email: string) {
  const now = Date.now();
  await admin.from("ma_otp_email").delete().lt("tao_luc", new Date(now - 86_400_000).toISOString());
  const { data: recent } = await admin.from("ma_otp_email").select("tao_luc").eq("nguoi_dung_id", userId)
    .gte("tao_luc", new Date(now - 3_600_000).toISOString()).order("tao_luc", { ascending: false });
  if ((recent?.length ?? 0) >= MAX_PER_HOUR) return json({ error: "Bạn đã yêu cầu mã quá nhiều lần. Vui lòng thử lại sau 1 giờ." }, 429);
  if (recent?.[0] && now - new Date(recent[0].tao_luc).getTime() < COOLDOWN_MS) return json({ error: "Vui lòng chờ khoảng 1 phút rồi gửi lại mã." }, 429);
  const code = newCode();
  await admin.from("ma_otp_email").update({ da_dung: true }).eq("nguoi_dung_id", userId).eq("muc_dich", purpose).eq("da_dung", false);
  const inserted = await admin.from("ma_otp_email")
    .insert({ nguoi_dung_id: userId, muc_dich: purpose, email, ma_bam: await hash(userId, purpose, email, code), het_han: new Date(now + TTL_MS).toISOString() })
    .select("id").single();
  if (inserted.error || !inserted.data) return json({ error: "Không tạo được mã. Vui lòng thử lại." }, 500);
  const action = purpose === "doi_email" ? "đổi email" : "đặt mật khẩu mới";
  const sent = await sendMail(email, `Sunsilk: mã xác thực ${code}`,
    `Sunsilk: ${code} là mã xác thực để ${action} cho tài khoản của bạn.\n\nMã có hiệu lực trong 10 phút. Không chia sẻ mã này cho bất kỳ ai. Nếu bạn không yêu cầu, hãy bỏ qua email này.`);
  if (!sent) {
    await admin.from("ma_otp_email").delete().eq("id", inserted.data.id);
    return json({ error: "Chưa gửi được email. Vui lòng thử lại sau." }, 502);
  }
  return json({ sent: true });
}

// Trả về chuỗi lỗi nếu sai, null nếu đúng (và đã đánh dấu mã đã dùng).
async function verifyCode(admin: Admin, userId: string, purpose: string, email: string, code: string) {
  if (!/^\d{6}$/.test(code)) return "Mã gồm đúng 6 chữ số.";
  const { data: row } = await admin.from("ma_otp_email").select("id,ma_bam,het_han,so_lan_thu")
    .eq("nguoi_dung_id", userId).eq("muc_dich", purpose).eq("email", email).eq("da_dung", false)
    .order("tao_luc", { ascending: false }).limit(1).maybeSingle();
  if (!row || new Date(row.het_han).getTime() < Date.now()) return "Mã đã hết hạn hoặc chưa được gửi. Hãy gửi mã mới.";
  if (row.so_lan_thu >= MAX_TRIES) return "Bạn đã nhập sai quá nhiều lần. Hãy gửi mã mới.";
  if (await hash(userId, purpose, email, code) !== row.ma_bam) {
    await admin.from("ma_otp_email").update({ so_lan_thu: row.so_lan_thu + 1 }).eq("id", row.id);
    return "Mã không đúng.";
  }
  const used = await admin.from("ma_otp_email").update({ da_dung: true }).eq("id", row.id).eq("da_dung", false).select("id");
  return used.data?.length ? null : "Mã đã được dùng. Hãy gửi mã mới.";
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers });
  if (req.method !== "POST") return json({ error: "Phương thức không hợp lệ." }, 405);
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "Vui lòng đăng nhập." }, 401);
  const admin = adminClient();
  const { data: auth, error: authError } = await admin.auth.getUser(token);
  if (authError || !auth.user) return json({ error: "Phiên đăng nhập không hợp lệ." }, 401);
  const user = auth.user;
  const { data: profile } = await admin.from("nguoi_dung").select("dang_hoat_dong").eq("id", user.id).single();
  if (!profile?.dang_hoat_dong) return json({ error: "Tài khoản không còn hoạt động." }, 403);
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: "Dữ liệu không hợp lệ." }, 400); }
  const action = String(body.action ?? "");
  const purpose = PURPOSE[action];
  if (!purpose) return json({ error: "Thao tác không hợp lệ." }, 400);
  const code = typeof body.code === "string" ? body.code.trim() : "";
  const current = (user.email ?? "").toLowerCase();

  try {
    if (action === "email_request") {
      const email = normalizeEmail(body.email);
      if (!email) return json({ error: "Email không hợp lệ." }, 400);
      if (email === current) return json({ error: "Đây đang là email hiện tại của bạn." }, 400);
      return await issueCode(admin, user.id, purpose, email);
    }
    if (action === "email_confirm") {
      const email = normalizeEmail(body.email);
      if (!email) return json({ error: "Email không hợp lệ." }, 400);
      const failure = await verifyCode(admin, user.id, purpose, email, code);
      if (failure) return json({ error: failure }, 400);
      const { error } = await admin.auth.admin.updateUserById(user.id, { email, email_confirm: true });
      if (error) return json({ error: "Không đổi được email. Email có thể đã được tài khoản khác sử dụng." }, 409);
      return json({ email });
    }
    if (action === "password_request") {
      if (!current) return json({ error: "Tài khoản chưa có email. Hãy thêm email ở mục Email trước." }, 400);
      return await issueCode(admin, user.id, purpose, current);
    }
    // password_confirm
    const password = typeof body.password === "string" ? body.password : "";
    if (password.length < 8 || password.length > 72) return json({ error: "Mật khẩu cần từ 8 đến 72 ký tự." }, 400);
    if (!current) return json({ error: "Tài khoản chưa có email." }, 400);
    const failure = await verifyCode(admin, user.id, purpose, current, code);
    if (failure) return json({ error: failure }, 400);
    const { error } = await admin.auth.admin.updateUserById(user.id, { password });
    if (error) return json({ error: "Không đổi được mật khẩu. Hãy chọn mật khẩu mới đủ mạnh và khác mật khẩu cũ." }, 400);
    return json({ ok: true });
  } catch {
    return json({ error: "Không xử lý được yêu cầu. Vui lòng thử lại." }, 500);
  }
});