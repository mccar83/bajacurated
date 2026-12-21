// Baja Curated — avisos por correo de reservas a JP y Richard.
// La llama pg_cron cada 5 minutos con el header x-notify-secret (bc_payment_config.notify_secret).
// 1) Depósito pagado: avisa una vez por grupo cuando deposit_status = 'paid' y notified_paid_at es null.
// 2) Reserva sin pagar: si a los 30 min de creada no hay depósito pagado, avisa una vez (notified_new_at).
// Destinatarios: bc_payment_config.notify_emails (separados por coma). Envío con Resend.
// Es el único lugar que avisa al equipo de un pago (bc-pagos ya no manda nada).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.95.0";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});
const PANEL = "https://bajacurated.com/panel/";
const UNPAID_AFTER_MIN = 30;
const COLS =
  "id, booking_ref, group_ref, tour_id, vehicle_id, booking_date, start_time, end_time, client_name, client_email, client_phone, num_guests, total_price, deposit_amount, deposit_status, status, notes, concierge_name, property_name, payment_mode, created_at";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

async function config(key: string) {
  const { data } = await admin.from("bc_payment_config").select("value").eq("key", key).maybeSingle();
  return data?.value as string | undefined;
}

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
const usd = (n: number) => `US$${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const DIAS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
function fecha(d: string) {
  const [y, m, day] = d.split("-").map(Number);
  const dow = new Date(Date.UTC(y, m - 1, day)).getUTCDay();
  return `${DIAS[dow]} ${day} ${MESES[m - 1]} ${y}`;
}
const hora = (t: string | null) => String(t || "").slice(0, 5);
const keyOf = (r: any) => r.group_ref || r.booking_ref;
const round2 = (n: number) => Math.round(n * 100) / 100;

function groupRows(rows: any[]) {
  const m = new Map<string, any[]>();
  for (const r of rows) m.set(keyOf(r), [...(m.get(keyOf(r)) || []), r]);
  return m;
}

// Marca el grupo como avisado antes de enviar, para que dos corridas no manden el mismo correo.
async function claim(rows: any[], col: "notified_new_at" | "notified_paid_at") {
  const r = rows[0];
  const q = admin.from("bc_bookings").update({ [col]: new Date().toISOString() }).is(col, null);
  const { data } = r.group_ref
    ? await q.eq("group_ref", r.group_ref).select("id")
    : await q.eq("booking_ref", r.booking_ref).select("id");
  return (data || []).map((x: any) => x.id) as string[];
}
async function unclaim(ids: string[], col: string) {
  if (ids.length) await admin.from("bc_bookings").update({ [col]: null }).in("id", ids);
}

async function send(to: string[], subject: string, html: string) {
  const key = Deno.env.get("RESEND_API_KEY");
  const fromRaw = Deno.env.get("RESEND_FROM_EMAIL") || "";
  const addr = (fromRaw.match(/<([^>]+)>/)?.[1] || fromRaw).trim();
  if (!key || !addr) throw new Error("resend_not_configured");
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: `Baja Curated <${addr}>`, to, subject, html }),
  });
  if (!res.ok) throw new Error(`resend_${res.status}: ${(await res.text()).slice(0, 300)}`);
}

async function buildEmail(rows: any[], kind: "paid" | "unpaid") {
  const r = rows[0];
  const [{ data: tour }, { data: vehicles }] = await Promise.all([
    admin.from("bc_tours").select("name").eq("id", r.tour_id).maybeSingle(),
    admin.from("bc_vehicles").select("id, name").in("id", rows.map((x) => x.vehicle_id).filter(Boolean)),
  ]);
  const vname = new Map((vehicles || []).map((v: any) => [v.id, v.name]));
  const total = round2(rows.reduce((s, x) => s + Number(x.total_price || 0), 0));
  // bc-pagos guarda en CADA fila el depósito total del grupo, así que se toma el mayor y nunca se suma.
  // (Sumarlo fue lo que dio US$820 en el primer aviso de la reserva de Peter Hill.)
  const deposit = round2(Math.max(0, ...rows.map((x) => Number(x.deposit_amount || 0))));
  const tourName = tour?.name || "Tour";
  const test = r.payment_mode === "test" ? "[PRUEBA] " : "";
  const phone = String(r.client_phone || "").replace(/\D/g, "");
  const nVeh = rows.length;

  const subject =
    kind === "paid"
      ? `${test}✅ Reserva pagada · ${tourName} · ${fecha(r.booking_date)} ${hora(r.start_time)} · ${r.client_name} · ${nVeh} veh.`
      : `${test}⏳ Reserva SIN PAGAR · ${tourName} · ${fecha(r.booking_date)} ${hora(r.start_time)} · ${r.client_name}`;

  const intro =
    kind === "paid"
      ? `<p style="margin:0 0 12px">Entró el depósito de <b>${usd(deposit)}</b>. La reserva ya es firme.</p>`
      : `<p style="margin:0 0 12px">Este cliente reservó hace más de ${UNPAID_AFTER_MIN} minutos y <b>no ha pagado el depósito</b>. Vale la pena escribirle hoy.</p>`;

  const row = (k: string, v: string) =>
    `<tr><td style="padding:4px 12px 4px 0;color:#666;white-space:nowrap">${k}</td><td style="padding:4px 0">${v}</td></tr>`;

  const html = `<div style="font-family:-apple-system,Segoe UI,Arial,sans-serif;font-size:15px;color:#111;max-width:560px">
${intro}
<table style="border-collapse:collapse">
${row("Tour", esc(tourName))}
${row("Fecha", `${esc(fecha(r.booking_date))}, ${esc(hora(r.start_time))}${r.end_time ? `–${esc(hora(r.end_time))}` : ""}`)}
${row("Vehículos", esc(rows.map((x) => vname.get(x.vehicle_id) || "—").join(", ")))}
${row("Personas", esc(r.num_guests))}
${row("Cliente", esc(r.client_name))}
${row("Teléfono", phone ? `<a href="https://wa.me/${phone}">+${esc(phone)} (WhatsApp)</a>` : "—")}
${row("Correo", r.client_email ? `<a href="mailto:${esc(r.client_email)}">${esc(r.client_email)}</a>` : "—")}
${r.concierge_name ? row("Concierge", esc(`${r.concierge_name}${r.property_name ? ` · ${r.property_name}` : ""}`)) : ""}
${row("Total", usd(total))}
${kind === "paid" ? row("Depósito", usd(deposit)) + row("Saldo en sitio", usd(round2(total - deposit))) : ""}
${row("Referencia", esc(keyOf(r)))}
</table>
${r.notes ? `<p style="margin:12px 0 0"><b>Notas del cliente:</b> ${esc(r.notes)}</p>` : ""}
<p style="margin:16px 0 0"><a href="${PANEL}">Abrir el panel de reservas</a></p>
</div>`;
  return { subject, html };
}

async function notifyKind(rows: any[], kind: "paid" | "unpaid", to: string[], col: "notified_new_at" | "notified_paid_at", dryRun: boolean) {
  const out: any[] = [];
  for (const [key, group] of groupRows(rows)) {
    if (dryRun) {
      const { subject, html } = await buildEmail(group, kind);
      out.push({ kind, key, subject, html });
      continue;
    }
    const ids = await claim(group, col);
    if (!ids.length) continue;
    try {
      const { subject, html } = await buildEmail(group, kind);
      await send(to, subject, html);
      // Si ya está pagada, no tiene caso mandar después el aviso de "sin pagar".
      if (kind === "paid") await admin.from("bc_bookings").update({ notified_new_at: new Date().toISOString() }).in("id", ids).is("notified_new_at", null);
      out.push(`${kind}:${key}`);
    } catch (e) {
      console.error("bc-notify", key, e);
      await unclaim(ids, col);
      out.push(`error:${kind}:${key}:${String(e).slice(0, 200)}`);
    }
  }
  return out;
}

Deno.serve(async (req) => {
  const secret = await config("notify_secret");
  if (!secret || req.headers.get("x-notify-secret") !== secret) return json({ error: "unauthorized" }, 401);

  const to = String((await config("notify_emails")) || "").split(",").map((s) => s.trim()).filter(Boolean);
  if (!to.length) return json({ error: "no_recipients" }, 500);

  // Vista previa sin enviar ni marcar nada: {"preview_group": "GRP-..."} arma el correo de "pagada" de ese grupo.
  const body = await req.json().catch(() => ({}));
  if (body?.preview_group) {
    const { data } = await admin.from("bc_bookings").select(COLS).eq("group_ref", String(body.preview_group));
    return json({ ok: true, preview: await notifyKind(data || [], "paid", to, "notified_paid_at", true) });
  }

  const { data: paid } = await admin
    .from("bc_bookings").select(COLS)
    .eq("deposit_status", "paid").is("notified_paid_at", null).neq("status", "cancelled");

  const cutoff = new Date(Date.now() - UNPAID_AFTER_MIN * 60_000).toISOString();
  const { data: unpaid } = await admin
    .from("bc_bookings").select(COLS)
    .is("notified_new_at", null).lt("created_at", cutoff).neq("status", "cancelled")
    .or("deposit_status.is.null,deposit_status.not.in.(paid,refunded)");

  const sent = [
    ...(await notifyKind(paid || [], "paid", to, "notified_paid_at", false)),
    ...(await notifyKind(unpaid || [], "unpaid", to, "notified_new_at", false)),
  ];
  return json({ ok: true, sent });
});
