"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import type { WorkspaceData } from "@/types/notes";
import {
  loadCloudSyncConfig,
  runCloudSyncNow,
  saveCloudSyncConfig,
  type CloudSyncConfig,
  type CloudSyncMode,
} from "@/lib/cloud-sync";
import {
  CloseGlyph,
  CopyGlyph,
  DownloadGlyph,
  SyncGlyph,
  UploadGlyph,
  WifiSyncGlyph,
} from "@/components/icons/UiGlyphs";

interface SyncSessionInfo {
  active: boolean;
  pin: string | null;
  ip: string | null;
  port: number | null;
  portalUrl: string | null;
}

interface SyncMergeResponse {
  importedFolders: number;
  importedNotes: number;
  updatedNotes: number;
  importedTasks: number;
  importedAttachments: number;
  workspace: WorkspaceData;
}

interface SyncDialogProps {
  onMerged: (workspace: WorkspaceData) => void;
  onClose: () => void;
}

export function SyncDialog({ onMerged, onClose }: SyncDialogProps) {
  const [session, setSession] = useState<SyncSessionInfo>({
    active: false,
    pin: null,
    ip: null,
    port: null,
    portalUrl: null,
  });
  const [sessionBusy, setSessionBusy] = useState(true);
  const [peerUrl, setPeerUrl] = useState("");
  const [peerPin, setPeerPin] = useState("");
  const [syncingPeer, setSyncingPeer] = useState(false);
  const [mergingZip, setMergingZip] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [activeTab, setActiveTab] = useState<"lan" | "cloud">("lan");
  const [cloudConfig, setCloudConfig] = useState<CloudSyncConfig>(() =>
    loadCloudSyncConfig()
  );
  const [cloudBusy, setCloudBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const startSession = useCallback(async () => {
    setSessionBusy(true);
    setErrorMessage(null);
    try {
      const res = await fetch("/api/sync/session", { method: "POST" });
      const data = (await res.json()) as SyncSessionInfo & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Could not start Wi-Fi sync server.");
      }
      setSession(data);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not start Wi-Fi sync."
      );
    } finally {
      setSessionBusy(false);
    }
  }, []);

  const stopSession = useCallback(async () => {
    setSessionBusy(true);
    try {
      const res = await fetch("/api/sync/session", { method: "DELETE" });
      if (res.ok) {
        const data = (await res.json()) as SyncSessionInfo;
        setSession(data);
      }
    } catch {
      // Ignore cleanup error on close
    } finally {
      setSessionBusy(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/sync/session", { method: "POST" })
      .then(async (res) => {
        const data = (await res.json()) as SyncSessionInfo & { error?: string };
        if (!res.ok) throw new Error(data.error || "Could not start Wi-Fi sync.");
        if (active) setSession(data);
      })
      .catch((err) => {
        if (active) {
          setErrorMessage(
            err instanceof Error ? err.message : "Could not start Wi-Fi sync."
          );
        }
      })
      .finally(() => {
        if (active) setSessionBusy(false);
      });
    return () => {
      active = false;
      void fetch("/api/sync/session", { method: "DELETE" }).catch(() => {});
    };
  }, []);

  const handleCopyAddress = async () => {
    if (!session.portalUrl) return;
    try {
      await navigator.clipboard.writeText(
        `${session.portalUrl} (PIN: ${session.pin ?? ""})`
      );
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      // Clipboard may be blocked on insecure origins
    }
  };

  const handlePeerSync = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!peerUrl.trim() || !/^\d{6}$/.test(peerPin.trim())) {
      setErrorMessage("Enter a local IP address and the 6-digit PIN from the peer.");
      return;
    }
    setSyncingPeer(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await fetch("/api/sync/peer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          peerUrl: peerUrl.trim(),
          pin: peerPin.trim(),
        }),
      });
      const data = (await res.json()) as SyncMergeResponse & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Peer Wi-Fi sync failed.");
      }
      onMerged(data.workspace);
      setStatusMessage(
        `Synced both devices: +${data.importedNotes} new notes, ${data.updatedNotes} updated notes, +${data.importedFolders} folders.`
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Peer sync failed.");
    } finally {
      setSyncingPeer(false);
    }
  };

  const handleManualZipMerge = async (file: File) => {
    setMergingZip(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/sync/merge", {
        method: "POST",
        body: form,
      });
      const data = (await res.json()) as SyncMergeResponse & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Could not merge ZIP archive.");
      }
      onMerged(data.workspace);
      setStatusMessage(
        `Merged ZIP: +${data.importedNotes} new notes, ${data.updatedNotes} updated notes.`
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not merge ZIP archive."
      );
    } finally {
      setMergingZip(false);
    }
  };

  const handleCloudSyncSaveAndRun = async (e: React.FormEvent) => {
    e.preventDefault();
    setCloudBusy(true);
    setErrorMessage(null);
    setStatusMessage(null);
    const toSave: CloudSyncConfig = {
      ...cloudConfig,
      enabled: true,
      lastError: null,
    };
    saveCloudSyncConfig(toSave);
    setCloudConfig(toSave);
    try {
      const result = await runCloudSyncNow(toSave);
      setCloudConfig(result.config);
      if (result.workspace) onMerged(result.workspace);
      setStatusMessage(result.summary);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Cloud sync failed.";
      const failed: CloudSyncConfig = { ...toSave, lastError: msg };
      saveCloudSyncConfig(failed);
      setCloudConfig(failed);
      setErrorMessage(msg);
    } finally {
      setCloudBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: "rgba(10, 12, 16, 0.56)" }}
      role="dialog"
      aria-modal="true"
      aria-label="Sync and Cloud Backup"
    >
      <div
        className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl border p-4 shadow-2xl"
        style={{
          backgroundColor: "var(--bg-elevated)",
          borderColor: "var(--border-subtle)",
          color: "var(--text-primary)",
        }}
      >
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <WifiSyncGlyph size={18} className="text-[var(--accent)]" />
            <h2 className="text-base font-semibold">Sync Devices</h2>
          </div>
          <button
            type="button"
            onClick={() => {
              void stopSession();
              onClose();
            }}
            aria-label="Close Wi-Fi Sync"
            className="flex h-11 w-11 items-center justify-center rounded-xl"
            style={{ color: "var(--text-secondary)" }}
          >
            <CloseGlyph size={16} />
          </button>
        </div>

        {/* Tab switcher: Local Wi-Fi vs Auto Cloud / Background */}
        <div
          className="mb-3 grid grid-cols-2 gap-1 rounded-xl border p-1"
          style={{
            backgroundColor: "var(--bg-canvas)",
            borderColor: "var(--border-subtle)",
          }}
        >
          {(
            [
              { id: "lan", label: "Local Wi-Fi" },
              { id: "cloud", label: "Auto Cloud / Background" },
            ] as const
          ).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setActiveTab(tab.id);
                  setErrorMessage(null);
                  setStatusMessage(null);
                }}
                className="min-h-[38px] rounded-lg border text-xs font-semibold transition-colors"
                style={{
                  borderColor: active ? "var(--accent)" : "transparent",
                  backgroundColor: active
                    ? "var(--surface-selected)"
                    : "transparent",
                  color: active ? "var(--accent)" : "var(--text-secondary)",
                }}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {activeTab === "cloud" ? (
          <form onSubmit={handleCloudSyncSaveAndRun} className="space-y-3">
            <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
              Automatically sync your tablet, phone, and PC in the background using newest-wins merge via any WebDAV cloud (Nextcloud, Koofr, Synology, InfiniCLOUD) or a remembered home Wi-Fi peer.
            </p>

            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: "webdav", label: "WebDAV Cloud" },
                  { id: "peer", label: "Home Wi-Fi Peer" },
                ] as Array<{ id: CloudSyncMode; label: string }>
              ).map((m) => {
                const active = cloudConfig.mode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      setCloudConfig((prev) => {
                        const next = { ...prev, mode: m.id };
                        saveCloudSyncConfig(next);
                        return next;
                      })
                    }
                    className="min-h-[38px] rounded-xl border text-xs font-semibold"
                    style={{
                      borderColor: active ? "var(--accent)" : "var(--border-subtle)",
                      backgroundColor: active
                        ? "var(--surface-selected)"
                        : "var(--bg-canvas)",
                      color: active ? "var(--accent)" : "var(--text-secondary)",
                    }}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>

            {cloudConfig.mode === "webdav" ? (
              <div
                className="space-y-2 rounded-xl border p-3"
                style={{
                  backgroundColor: "var(--bg-canvas)",
                  borderColor: "var(--border-subtle)",
                }}
              >
                <input
                  type="url"
                  value={cloudConfig.webdavUrl}
                  onChange={(e) =>
                    setCloudConfig((prev) => ({ ...prev, webdavUrl: e.target.value }))
                  }
                  onBlur={() => saveCloudSyncConfig(cloudConfig)}
                  placeholder="https://cloud.example.com/dav/puggyNote"
                  aria-label="WebDAV folder URL"
                  className="min-h-[42px] w-full rounded-xl border px-3 text-xs outline-none"
                  style={{
                    backgroundColor: "var(--bg-elevated)",
                    borderColor: "var(--border-subtle)",
                    color: "var(--text-primary)",
                  }}
                />
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    value={cloudConfig.username}
                    onChange={(e) =>
                      setCloudConfig((prev) => ({ ...prev, username: e.target.value }))
                    }
                    onBlur={() => saveCloudSyncConfig(cloudConfig)}
                    placeholder="Username"
                    aria-label="WebDAV username"
                    className="min-h-[42px] rounded-xl border px-3 text-xs outline-none"
                    style={{
                      backgroundColor: "var(--bg-elevated)",
                      borderColor: "var(--border-subtle)",
                      color: "var(--text-primary)",
                    }}
                  />
                  <input
                    type="password"
                    value={cloudConfig.password}
                    onChange={(e) =>
                      setCloudConfig((prev) => ({ ...prev, password: e.target.value }))
                    }
                    onBlur={() => saveCloudSyncConfig(cloudConfig)}
                    placeholder="App password / token"
                    aria-label="WebDAV password or app token"
                    className="min-h-[42px] rounded-xl border px-3 text-xs outline-none"
                    style={{
                      backgroundColor: "var(--bg-elevated)",
                      borderColor: "var(--border-subtle)",
                      color: "var(--text-primary)",
                    }}
                  />
                </div>
              </div>
            ) : (
              <div
                className="grid grid-cols-1 gap-2 rounded-xl border p-3 sm:grid-cols-3"
                style={{
                  backgroundColor: "var(--bg-canvas)",
                  borderColor: "var(--border-subtle)",
                }}
              >
                <input
                  type="text"
                  value={cloudConfig.peerUrl}
                  onChange={(e) =>
                    setCloudConfig((prev) => ({ ...prev, peerUrl: e.target.value }))
                  }
                  onBlur={() => saveCloudSyncConfig(cloudConfig)}
                  placeholder="192.168.1.42:45821"
                  aria-label="Remembered peer IP address and port"
                  className="min-h-[42px] rounded-xl border px-3 text-xs outline-none sm:col-span-2"
                  style={{
                    backgroundColor: "var(--bg-elevated)",
                    borderColor: "var(--border-subtle)",
                    color: "var(--text-primary)",
                  }}
                />
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={cloudConfig.peerPin}
                  onChange={(e) =>
                    setCloudConfig((prev) => ({
                      ...prev,
                      peerPin: e.target.value.replace(/\D/g, "").slice(0, 6),
                    }))
                  }
                  onBlur={() => saveCloudSyncConfig(cloudConfig)}
                  placeholder="6-digit PIN"
                  aria-label="Remembered peer PIN"
                  className="min-h-[42px] rounded-xl border px-3 text-center font-mono text-sm tracking-widest outline-none"
                  style={{
                    backgroundColor: "var(--bg-elevated)",
                    borderColor: "var(--border-subtle)",
                    color: "var(--text-primary)",
                  }}
                />
              </div>
            )}

            <div
              className="space-y-2 rounded-xl border p-3 text-xs"
              style={{
                backgroundColor: "var(--bg-canvas)",
                borderColor: "var(--border-subtle)",
              }}
            >
              <label className="flex cursor-pointer items-center justify-between gap-2">
                <span>Enable background auto-sync</span>
                <input
                  type="checkbox"
                  checked={cloudConfig.enabled}
                  onChange={(e) => {
                    const next = { ...cloudConfig, enabled: e.target.checked };
                    setCloudConfig(next);
                    saveCloudSyncConfig(next);
                  }}
                  className="h-4 w-4 accent-[var(--accent)]"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between gap-2">
                <span>Auto-sync after note edits</span>
                <input
                  type="checkbox"
                  checked={cloudConfig.autoOnSave}
                  onChange={(e) => {
                    const next = { ...cloudConfig, autoOnSave: e.target.checked };
                    setCloudConfig(next);
                    saveCloudSyncConfig(next);
                  }}
                  className="h-4 w-4 accent-[var(--accent)]"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between gap-2">
                <span>Auto-sync when opening or resuming app</span>
                <input
                  type="checkbox"
                  checked={cloudConfig.autoOnResume}
                  onChange={(e) => {
                    const next = { ...cloudConfig, autoOnResume: e.target.checked };
                    setCloudConfig(next);
                    saveCloudSyncConfig(next);
                  }}
                  className="h-4 w-4 accent-[var(--accent)]"
                />
              </label>
            </div>

            {cloudConfig.lastSyncedAt && (
              <p className="text-[11px] text-[var(--text-secondary)]">
                Last sync: {new Date(cloudConfig.lastSyncedAt).toLocaleString()}
                {cloudConfig.lastSummary ? ` (${cloudConfig.lastSummary})` : ""}
              </p>
            )}

            <button
              type="submit"
              disabled={cloudBusy}
              className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl text-xs font-semibold disabled:opacity-50"
              style={{
                backgroundColor: "var(--accent)",
                color: "#ffffff",
              }}
            >
              <SyncGlyph size={14} />
              <span>{cloudBusy ? "Syncing..." : "Save & Sync Now"}</span>
            </button>
          </form>
        ) : (
          <>
        <p className="mb-3 text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
          Sync notes, handwriting, PDFs, and voice recordings offline over your home Wi-Fi using newest-wins conflict merge. Existing local notes are preserved.
        </p>

        {/* Host Section */}
        <section
          className="mb-3 rounded-xl border p-3"
          style={{
            backgroundColor: "var(--bg-canvas)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-[0.05em]">
              Share This Device
            </h3>
            <button
              type="button"
              onClick={session.active ? stopSession : startSession}
              disabled={sessionBusy}
              className="min-h-[36px] rounded-lg border px-2.5 text-xs font-semibold disabled:opacity-50"
              style={{
                borderColor: session.active ? "var(--accent)" : "var(--border-subtle)",
                backgroundColor: session.active ? "var(--surface-selected)" : "var(--bg-elevated)",
                color: session.active ? "var(--accent)" : "var(--text-primary)",
              }}
            >
              {sessionBusy ? "Updating..." : session.active ? "Stop Sharing" : "Start Sharing"}
            </button>
          </div>

          {session.active && session.portalUrl ? (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2" style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-elevated)" }}>
                <div className="min-w-0">
                  <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                    Wi-Fi Portal URL (open in PC browser)
                  </p>
                  <p className="truncate font-mono text-xs font-semibold">
                    {session.portalUrl}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleCopyAddress}
                  className="flex min-h-[38px] items-center gap-1 rounded-lg border px-2.5 text-xs font-medium"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  <CopyGlyph size={13} />
                  <span>{copiedUrl ? "Copied" : "Copy"}</span>
                </button>
              </div>

              <div className="flex items-center justify-between rounded-lg border px-3 py-2" style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-elevated)" }}>
                <span className="text-xs" style={{ color: "var(--text-secondary)" }}>
                  6-Digit Sync PIN
                </span>
                <span className="font-mono text-lg font-bold tracking-[0.18em] text-[var(--accent)]">
                  {session.pin}
                </span>
              </div>
            </div>
          ) : (
            <p className="text-xs" style={{ color: "var(--text-muted)" }}>
              Sharing is off. Tap Start Sharing to receive connections on this Wi-Fi.
            </p>
          )}
        </section>

        {/* Peer Connect Section */}
        <form
          onSubmit={handlePeerSync}
          className="mb-3 space-y-2.5 rounded-xl border p-3"
          style={{
            backgroundColor: "var(--bg-canvas)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <h3 className="text-xs font-semibold uppercase tracking-[0.05em]">
            Sync with Another puggyNote Device
          </h3>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <input
              type="text"
              value={peerUrl}
              onChange={(e) => setPeerUrl(e.target.value)}
              placeholder="192.168.1.42:45821"
              aria-label="Peer Wi-Fi IP address and port"
              className="min-h-[44px] rounded-xl border px-3 text-xs outline-none sm:col-span-2"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border-subtle)",
                color: "var(--text-primary)",
              }}
            />
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={peerPin}
              onChange={(e) => setPeerPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder="6-digit PIN"
              aria-label="Peer 6-digit PIN"
              className="min-h-[44px] rounded-xl border px-3 text-center font-mono text-sm tracking-widest outline-none"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border-subtle)",
                color: "var(--text-primary)",
              }}
            />
          </div>
          <button
            type="submit"
            disabled={syncingPeer}
            className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl text-xs font-semibold disabled:opacity-50"
            style={{
              backgroundColor: "var(--accent)",
              color: "#ffffff",
            }}
          >
            <SyncGlyph size={14} />
            <span>{syncingPeer ? "Syncing over Wi-Fi..." : "Sync Both Devices Now"}</span>
          </button>
        </form>

        {/* Manual ZIP fallback */}
        <div
          className="flex flex-wrap items-center gap-2 rounded-xl border p-3"
          style={{
            backgroundColor: "var(--bg-canvas)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".zip,application/zip"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void handleManualZipMerge(f);
            }}
          />
          <a
            href="/api/sync/export"
            download="puggynote-sync.zip"
            className="flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-medium"
            style={{
              borderColor: "var(--border-subtle)",
              backgroundColor: "var(--bg-elevated)",
            }}
          >
            <DownloadGlyph size={14} />
            <span>Download Sync ZIP</span>
          </a>
          <button
            type="button"
            disabled={mergingZip}
            onClick={() => fileInputRef.current?.click()}
            className="flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-medium disabled:opacity-50"
            style={{
              borderColor: "var(--border-subtle)",
              backgroundColor: "var(--bg-elevated)",
            }}
          >
            <UploadGlyph size={14} />
            <span>{mergingZip ? "Merging..." : "Merge Sync ZIP"}</span>
          </button>
        </div>
          </>
        )}

        {statusMessage && (
          <p
            role="status"
            className="mt-3 rounded-xl border px-3 py-2 text-xs font-medium"
            style={{
              borderColor: "var(--accent)",
              backgroundColor: "var(--surface-selected)",
              color: "var(--text-primary)",
            }}
          >
            {statusMessage}
          </p>
        )}

        {errorMessage && (
          <p
            role="alert"
            className="mt-3 rounded-xl border px-3 py-2 text-xs"
            style={{
              borderColor: "var(--danger)",
              backgroundColor: "var(--bg-canvas)",
              color: "var(--danger)",
            }}
          >
            {errorMessage}
          </p>
        )}
      </div>
    </div>
  );
}
