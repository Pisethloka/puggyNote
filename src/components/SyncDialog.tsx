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
  const copiedTimerRef = useRef<number | null>(null);
  const tabRefs = useRef<Record<"lan" | "cloud", HTMLButtonElement | null>>({
    lan: null,
    cloud: null,
  });
  const mountedRef = useRef(true);
  const activeTabRef = useRef<"lan" | "cloud">("lan");

  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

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

  const handleClose = useCallback(() => {
    onClose();
  }, [onClose]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        handleClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleClose]);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    fetch("/api/sync/session", { method: "POST", signal: controller.signal })
      .then(async (res) => {
        const data = (await res.json()) as SyncSessionInfo & { error?: string };
        if (!res.ok) throw new Error(data.error || "Could not start Wi-Fi sync.");
        if (active && mountedRef.current) setSession(data);
      })
      .catch((err) => {
        if (!active || controller.signal.aborted || !mountedRef.current) return;
        setErrorMessage(
          err instanceof Error ? err.message : "Could not start Wi-Fi sync."
        );
      })
      .finally(() => {
        if (active && mountedRef.current) setSessionBusy(false);
      });
    return () => {
      active = false;
      controller.abort();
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
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
      copiedTimerRef.current = window.setTimeout(() => {
        setCopiedUrl(false);
        copiedTimerRef.current = null;
      }, 1800);
    } catch {
      // Clipboard may be blocked
    }
  };

  const handlePeerSync = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!peerUrl.trim() || !/^\d{6}$/.test(peerPin.trim())) {
      setErrorMessage("Enter a local IP address and the 6-digit PIN from the other device.");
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
    const attemptTab = activeTabRef.current;
    setCloudBusy(true);
    setErrorMessage(null);
    setStatusMessage(null);
    const pending: CloudSyncConfig = {
      ...cloudConfig,
      lastError: null,
    };
    try {
      const result = await runCloudSyncNow(pending);
      const enabledConfig: CloudSyncConfig = { ...result.config, enabled: true };
      saveCloudSyncConfig(enabledConfig);
      if (!mountedRef.current) return;
      setCloudConfig(enabledConfig);
      if (result.workspace) onMerged(result.workspace);
      if (activeTabRef.current === attemptTab) {
        setStatusMessage(result.summary);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Cloud sync failed.";
      const failed: CloudSyncConfig = { ...pending, enabled: false, lastError: msg };
      saveCloudSyncConfig(failed);
      if (!mountedRef.current) return;
      setCloudConfig(failed);
      if (activeTabRef.current === attemptTab) {
        setErrorMessage(msg);
      }
    } finally {
      if (mountedRef.current) setCloudBusy(false);
    }
  };

  const handleDisableCloud = () => {
    const next: CloudSyncConfig = { ...cloudConfig, enabled: false };
    saveCloudSyncConfig(next);
    setCloudConfig(next);
    setStatusMessage("Auto sync paused.");
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: "rgba(10, 12, 16, 0.56)" }}
      role="dialog"
      aria-modal="true"
      aria-label="Sync devices"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div
        className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl border p-5 shadow-2xl"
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
            onClick={handleClose}
            aria-label="Close sync dialog"
            className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl hover:bg-[var(--surface-hover)]"
            style={{ color: "var(--text-secondary)" }}
          >
            <CloseGlyph size={16} />
          </button>
        </div>

        <div
          role="tablist"
          aria-label="Sync methods"
          className="mb-3 grid grid-cols-2 gap-1 rounded-xl border p-1"
          style={{
            backgroundColor: "var(--bg-canvas)",
            borderColor: "var(--border-subtle)",
          }}
        >
          {(
            [
              { id: "lan", label: "Local Wi-Fi" },
              { id: "cloud", label: "Auto Cloud" },
            ] as const
          ).map((tab, idx, arr) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  tabRefs.current[tab.id] = el;
                }}
                type="button"
                role="tab"
                id={`sync-tab-${tab.id}`}
                aria-selected={active}
                aria-controls={`sync-panel-${tab.id}`}
                tabIndex={active ? 0 : -1}
                onClick={() => {
                  setActiveTab(tab.id);
                  setErrorMessage(null);
                  setStatusMessage(null);
                }}
                onKeyDown={(e) => {
                  let nextIdx: number | null = null;
                  if (e.key === "ArrowRight") nextIdx = (idx + 1) % arr.length;
                  else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + arr.length) % arr.length;
                  else if (e.key === "Home") nextIdx = 0;
                  else if (e.key === "End") nextIdx = arr.length - 1;
                  if (nextIdx === null) return;
                  e.preventDefault();
                  const next = arr[nextIdx].id;
                  setActiveTab(next);
                  setErrorMessage(null);
                  setStatusMessage(null);
                  tabRefs.current[next]?.focus();
                }}
                className="min-h-[40px] cursor-pointer rounded-lg border text-xs font-semibold transition-colors"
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
          <div role="tabpanel" id="sync-panel-cloud" aria-labelledby="sync-tab-cloud">
            <form onSubmit={handleCloudSyncSaveAndRun} className="space-y-3">
              <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                Keep notes synced through a WebDAV folder (Nextcloud, Koofr, Box) or a saved Wi-Fi peer address.
              </p>

              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: "webdav", label: "WebDAV Cloud" },
                    { id: "peer", label: "Saved Wi-Fi Peer" },
                  ] as Array<{ id: CloudSyncMode; label: string }>
                ).map((mode) => {
                  const selected = cloudConfig.mode === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() =>
                        setCloudConfig((prev) => ({ ...prev, mode: mode.id }))
                      }
                      className="min-h-[44px] cursor-pointer rounded-xl border px-3 text-xs font-semibold"
                      style={{
                        borderColor: selected ? "var(--accent)" : "var(--border-subtle)",
                        backgroundColor: selected
                          ? "var(--surface-selected)"
                          : "var(--bg-canvas)",
                        color: selected ? "var(--accent)" : "var(--text-primary)",
                      }}
                    >
                      {mode.label}
                    </button>
                  );
                })}
              </div>

              {cloudConfig.mode === "webdav" ? (
                <div
                  className="space-y-2.5 rounded-xl border p-3"
                  style={{
                    backgroundColor: "var(--bg-canvas)",
                    borderColor: "var(--border-subtle)",
                  }}
                >
                  <label className="block text-xs font-semibold">
                    WebDAV Folder URL
                    <input
                      type="url"
                      value={cloudConfig.webdavUrl}
                      onChange={(e) =>
                        setCloudConfig((prev) => ({ ...prev, webdavUrl: e.target.value }))
                      }
                      placeholder="https://cloud.example.com/remote.php/webdav/puggyNote"
                      className="mt-1 min-h-[44px] w-full rounded-xl border px-3 text-xs font-normal focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[var(--accent)]"
                      style={{
                        backgroundColor: "var(--bg-elevated)",
                        borderColor: "var(--border-subtle)",
                        color: "var(--text-primary)",
                      }}
                    />
                  </label>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <label className="block text-xs font-semibold">
                      Username
                      <input
                        type="text"
                        value={cloudConfig.username}
                        onChange={(e) =>
                          setCloudConfig((prev) => ({ ...prev, username: e.target.value }))
                        }
                        placeholder="Optional"
                        className="mt-1 min-h-[44px] w-full rounded-xl border px-3 text-xs font-normal focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[var(--accent)]"
                        style={{
                          backgroundColor: "var(--bg-elevated)",
                          borderColor: "var(--border-subtle)",
                          color: "var(--text-primary)",
                        }}
                      />
                    </label>
                    <label className="block text-xs font-semibold">
                      App Password
                      <input
                        type="password"
                        value={cloudConfig.password}
                        onChange={(e) =>
                          setCloudConfig((prev) => ({ ...prev, password: e.target.value }))
                        }
                        placeholder="Optional"
                        className="mt-1 min-h-[44px] w-full rounded-xl border px-3 text-xs font-normal focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[var(--accent)]"
                        style={{
                          backgroundColor: "var(--bg-elevated)",
                          borderColor: "var(--border-subtle)",
                          color: "var(--text-primary)",
                        }}
                      />
                    </label>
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
                    placeholder="192.168.1.42:45821"
                    aria-label="Saved peer IP address and port"
                    className="min-h-[44px] rounded-xl border px-3 text-xs focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[var(--accent)] sm:col-span-2"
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
                    placeholder="PIN"
                    aria-label="Saved peer 6-digit PIN"
                    className="min-h-[44px] rounded-xl border px-3 text-center font-mono text-sm tracking-widest focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[var(--accent)]"
                    style={{
                      backgroundColor: "var(--bg-elevated)",
                      borderColor: "var(--border-subtle)",
                      color: "var(--text-primary)",
                    }}
                  />
                </div>
              )}

              <label
                className="flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-xl border px-3 text-xs font-medium"
                style={{
                  backgroundColor: "var(--bg-canvas)",
                  borderColor: "var(--border-subtle)",
                }}
              >
                <input
                  type="checkbox"
                  checked={cloudConfig.autoOnResume}
                  onChange={(e) =>
                    setCloudConfig((prev) => ({ ...prev, autoOnResume: e.target.checked }))
                  }
                  className="h-4 w-4 accent-[var(--accent)]"
                />
                <span>Sync automatically when returning to puggyNote</span>
              </label>

              <div className="flex flex-wrap gap-2">
                <button
                  type="submit"
                  disabled={cloudBusy}
                  className="flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-semibold disabled:opacity-50"
                  style={{
                    backgroundColor: "var(--accent)",
                    color: "var(--accent-fg)",
                  }}
                >
                  <SyncGlyph size={14} />
                  <span>{cloudBusy ? "Syncing..." : "Save & Sync Now"}</span>
                </button>
                {cloudConfig.enabled && (
                  <button
                    type="button"
                    onClick={handleDisableCloud}
                    className="min-h-[44px] cursor-pointer rounded-xl border px-3.5 text-xs font-semibold hover:bg-[var(--surface-hover)]"
                    style={{
                      borderColor: "var(--border-subtle)",
                      color: "var(--text-secondary)",
                    }}
                  >
                    Pause
                  </button>
                )}
              </div>

              <p className="text-[11px]" style={{ color: "var(--text-secondary)" }}>
                Passwords and PINs are kept in memory for this session only.
              </p>

              {cloudConfig.lastSyncedAt && (
                <p className="text-[11.5px]" style={{ color: "var(--text-secondary)" }}>
                  Last synced: {new Date(cloudConfig.lastSyncedAt).toLocaleString()}
                  {cloudConfig.lastSummary ? ` (${cloudConfig.lastSummary})` : ""}
                </p>
              )}
            </form>
          </div>
        ) : (
          <div role="tabpanel" id="sync-panel-lan" aria-labelledby="sync-tab-lan" className="space-y-3">
            <section
              className="rounded-xl border p-3"
              style={{
                backgroundColor: "var(--bg-canvas)",
                borderColor: "var(--border-subtle)",
              }}
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-[0.05em]">
                  Share This PC on Wi-Fi
                </h3>
                <button
                  type="button"
                  disabled={sessionBusy}
                  onClick={() => void (session.active ? stopSession() : startSession())}
                  className="min-h-[40px] cursor-pointer rounded-lg border px-3 text-[11.5px] font-medium hover:bg-[var(--surface-hover)]"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  {session.active ? "Stop Sharing" : "Start Sharing"}
                </button>
              </div>

              {session.active && session.ip && session.port ? (
                <div className="space-y-2 text-xs">
                  <p style={{ color: "var(--text-secondary)" }}>
                    On your tablet or phone, open Sync Devices and enter this address and PIN:
                  </p>
                  <div
                    className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2 font-mono text-xs"
                    style={{
                      backgroundColor: "var(--bg-elevated)",
                      borderColor: "var(--border-subtle)",
                    }}
                  >
                    <span className="truncate font-semibold">
                      {session.ip}:{session.port}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopyAddress()}
                      className="flex min-h-[38px] shrink-0 cursor-pointer items-center gap-1 rounded px-2.5 text-[11px] font-sans font-medium"
                      style={{ color: "var(--accent)" }}
                    >
                      <CopyGlyph size={12} />
                      <span>{copiedUrl ? "Copied" : "Copy"}</span>
                    </button>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span style={{ color: "var(--text-secondary)" }}>6-digit PIN</span>
                    <span
                      className="rounded-lg border px-3 py-1 font-mono text-sm font-bold tracking-[0.2em]"
                      style={{
                        borderColor: "var(--accent)",
                        backgroundColor: "var(--surface-selected)",
                        color: "var(--accent)",
                      }}
                    >
                      {session.pin}
                    </span>
                  </div>
                </div>
              ) : (
                <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                  Sharing is off. Click Start Sharing to connect your phone or tablet on this Wi-Fi.
                </p>
              )}
            </section>

            <form
              onSubmit={handlePeerSync}
              className="space-y-2.5 rounded-xl border p-3"
              style={{
                backgroundColor: "var(--bg-canvas)",
                borderColor: "var(--border-subtle)",
              }}
            >
              <h3 className="text-xs font-semibold uppercase tracking-[0.05em]">
                Connect to Another Device
              </h3>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <input
                  type="text"
                  value={peerUrl}
                  onChange={(e) => setPeerUrl(e.target.value)}
                  placeholder="192.168.1.42:45821"
                  aria-label="Peer Wi-Fi IP address and port"
                  className="min-h-[44px] rounded-xl border px-3 text-xs focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[var(--accent)] sm:col-span-2"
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
                  className="min-h-[44px] rounded-xl border px-3 text-center font-mono text-sm tracking-widest focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[var(--accent)]"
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
                className="flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl text-xs font-semibold disabled:opacity-50"
                style={{
                  backgroundColor: "var(--accent)",
                  color: "var(--accent-fg)",
                }}
              >
                <SyncGlyph size={14} />
                <span>{syncingPeer ? "Syncing over Wi-Fi..." : "Sync Both Devices Now"}</span>
              </button>
            </form>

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
                className="flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-medium hover:bg-[var(--surface-hover)]"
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
                className="flex min-h-[42px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-medium hover:bg-[var(--surface-hover)] disabled:opacity-50"
                style={{
                  borderColor: "var(--border-subtle)",
                  backgroundColor: "var(--bg-elevated)",
                }}
              >
                <UploadGlyph size={14} />
                <span>{mergingZip ? "Merging..." : "Merge Sync ZIP"}</span>
              </button>
            </div>
          </div>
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
