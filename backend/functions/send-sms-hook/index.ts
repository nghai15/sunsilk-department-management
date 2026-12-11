import { Webhook } from "npm:standardwebhooks@1.0.0";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const fail = (status: number, message: string) => json(status, { error: { http_code: status, message } });

Deno.serve(async (req) => {
  const secret = Deno.env.get("SEND_SMS_HOOK_SECRET")?.replace("v1,whsec_", "");
  const relayUrl = Deno.env.get("EMAIL_RELAY_URL");
  const relaySecret = Deno.env.get("EMAIL_RELAY_SECRET");
  if (!secret || !relayUrl || !relaySecret) return fail(503, "Máy chủ chưa cấu hình gửi mã.");

  const raw = await req.text();
  let payload: { user?: { email?: string; phone?: string }; sms?: { otp?: string } };
  try {
    payload = new Webhook(secret).verify(raw, Object.fromEntries(req.headers)) as typeof payload;
  } catch {
    return fail(401, "Chữ ký không hợp lệ.");
  }

  const otp = payload.sms?.otp ?? "";
  const email = (payload.user?.email ?? "").trim();
  if (!/^\d{6}$/.test(otp)) return fail(400, "Mã không hợp lệ.");
  if (!email) return fail(422, "Tài khoản chưa có email.");

  const last4 = (payload.user?.phone ?? "").slice(-4);
  const body = `Sunsilk: ${otp} là mã xác thực của bạn.\n\nMã dùng để đặt lại mật khẩu cho tài khoản có số điện thoại kết thúc bằng ${last4}. Mã chỉ có hiệu lực trong thời gian ngắn.\n\nKhông chia sẻ mã này cho bất kỳ ai. Nếu bạn không yêu cầu, hãy bỏ qua email này.`;

  try {
    const res = await fetch(relayUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ secret: relaySecret, to: email, subject: `Sunsilk: mã xác thực ${otp}`, body }),
      signal: AbortSignal.timeout(4500),
    });
    const result = await res.json().catch(() => ({}));
    if (result.ok === true) return json(200, {});
    console.error("relay error:", result.error ?? res.status);
    return fail(502, result.error === "daily_limit" ? "Đã hết hạn mức gửi email hôm nay." : "Không gửi được email.");
  } catch {
    console.error("relay unreachable");
    return fail(502, "Không gửi được email.");
  }
});