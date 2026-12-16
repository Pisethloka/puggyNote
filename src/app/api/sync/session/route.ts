import os from "node:os";
import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface WebSyncSession {
  active: boolean;
  pin: string | null;
  ip: string | null;
  port: number | null;
  portalUrl: string | null;
}

declare global {
  var __puggyWebSyncSession: WebSyncSession | undefined;
}

function getLocalLanIp(): string {
  const nets = os.networkInterfaces();
  for (const list of Object.values(nets)) {
    if (!list) continue;
    for (const item of list) {
      if (item.family === "IPv4" && !item.internal) {
        return item.address;
      }
    }
  }
  return "127.0.0.1";
}

function currentSession(): WebSyncSession {
  return (
    globalThis.__puggyWebSyncSession ?? {
      active: false,
      pin: null,
      ip: null,
      port: null,
      portalUrl: null,
    }
  );
}

export async function GET() {
  return NextResponse.json(currentSession(), { status: 200 });
}

export async function POST(request: NextRequest) {
  const existing = currentSession();
  if (existing.active) {
    return NextResponse.json(existing, { status: 200 });
  }

  const ip = getLocalLanIp();
  const parsedPort = Number(request.nextUrl.port || (request.nextUrl.protocol === "https:" ? 443 : 3000));
  const port = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 3000;
  const pin = String(crypto.randomInt(100000, 999999));

  const session: WebSyncSession = {
    active: true,
    pin,
    ip,
    port,
    portalUrl: `http://${ip}:${port}/api/sync/export`,
  };
  globalThis.__puggyWebSyncSession = session;
  return NextResponse.json(session, { status: 200 });
}

export async function DELETE() {
  const empty: WebSyncSession = {
    active: false,
    pin: null,
    ip: null,
    port: null,
    portalUrl: null,
  };
  globalThis.__puggyWebSyncSession = empty;
  return NextResponse.json(empty, { status: 200 });
}
