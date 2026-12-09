import { readFileByKey } from "@/server/storage";
import { getViewer } from "@/server/session";

/** Serve an uploaded file only to signed-in users of the school that owns it. */
export async function GET(_req: Request, ctx: { params: Promise<{ key: string[] }> }) {
  const { key } = await ctx.params;
  const k = key.join("/");
  const v = await getViewer();
  if (!v) return new Response("Unauthorized", { status: 401 });
  const owner = k.split("/")[0];
  if (!v.roles.includes("super_admin") && v.school?.id !== owner) return new Response("Not found", { status: 404 });
  const f = await readFileByKey(k);
  if (!f) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(f.data), {
    headers: { "content-type": f.mime, "cache-control": "private, max-age=86400", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'" },
  });
}
