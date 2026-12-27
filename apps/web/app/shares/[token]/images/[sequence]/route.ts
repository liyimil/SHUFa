import { buildShareApiUrl } from "../../../../../lib/share";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ token: string; sequence: string }> },
) {
  const headers = {
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
  };
  const unavailable = (status = 404) => new Response(null, { status, headers });
  const { token, sequence } = await params;
  if (!/^[A-Za-z0-9_-]{40,60}$/.test(token) || !/^[1-9]\d{0,9}$/.test(sequence))
    return unavailable();
  const share = buildShareApiUrl(
    process.env.API_BASE_URL ?? "http://localhost:3001",
    token,
  );
  try {
    const response = await fetch(`${share}/images/${sequence}`, {
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(15000)]),
    });
    if (
      response.status !== 200 ||
      response.headers.get("content-type") !== "image/jpeg" ||
      !response.body
    ) {
      await response.body?.cancel();
      return unavailable(response.status === 404 ? 404 : 502);
    }
    return new Response(response.body, {
      headers: { ...headers, "Content-Type": "image/jpeg" },
    });
  } catch {
    return unavailable(502);
  }
}
