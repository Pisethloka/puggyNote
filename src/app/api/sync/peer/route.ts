import { NextRequest, NextResponse } from "next/server";
import { buildBackupZipBuffer, mergeFromZipBuffer } from "@/lib/backup-zip";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function validatePrivatePeerBase(raw: string): string {
  const cleaned = raw.trim().replace(/\/+$/, "");
  const withProto = /^https?:\/\//i.test(cleaned) ? cleaned : `http://${cleaned}`;
  const url = new URL(withProto);
  if (url.protocol !== "http:") {
    throw new Error("Wi-Fi sync expects a local http:// peer address.");
  }
  const host = url.hostname;
  const m = host.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (!m) {
    throw new Error("Enter a local Wi-Fi IPv4 address (e.g. 192.168.1.42:45821).");
  }
  const [a, b] = [Number(m[1]), Number(m[2])];
  const isPrivate =
    a === 10 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    a === 127;
  if (!isPrivate) {
    throw new Error("Wi-Fi sync only connects to private LAN IP addresses.");
  }
  const port = url.port || "45821";
  return `http://${host}:${port}`;
}

export async function POST(request: NextRequest) {
  let body: { peerUrl?: string; pin?: string } = {};
  try {
    body = (await request.json()) as { peerUrl?: string; pin?: string };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const pin = (body.pin ?? "").trim();
  if (!/^\d{6}$/.test(pin)) {
    return NextResponse.json(
      { error: "Enter the 6-digit numeric PIN shown on the peer device." },
      { status: 400 }
    );
  }

  let base: string;
  try {
    base = validatePrivatePeerBase(body.peerUrl ?? "");
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Invalid peer URL." },
      { status: 400 }
    );
  }

  try {
    const pullRes = await fetch(`${base}/api/sync/export?pin=${encodeURIComponent(pin)}`);
    if (pullRes.status === 401) {
      return NextResponse.json({ error: "Incorrect 6-digit sync PIN." }, { status: 403 });
    }
    if (!pullRes.ok) {
      return NextResponse.json(
        { error: `Peer export failed (${pullRes.status}).` },
        { status: 502 }
      );
    }
    const peerBytes = Buffer.from(await pullRes.arrayBuffer());
    const stats = await mergeFromZipBuffer(peerBytes);

    const myZip = await buildBackupZipBuffer();
    const form = new FormData();
    form.append("file", new Blob([new Uint8Array(myZip)], { type: "application/zip" }), "sync.zip");
    const pushRes = await fetch(`${base}/api/sync/merge?pin=${encodeURIComponent(pin)}`, {
      method: "POST",
      body: form,
    });
    if (!pushRes.ok) {
      return NextResponse.json(
        { error: `Merged peer notes, but push failed (${pushRes.status}).` },
        { status: 502 }
      );
    }

    return NextResponse.json(stats, { status: 200 });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Could not reach peer over Wi-Fi.",
      },
      { status: 502 }
    );
  }
}
