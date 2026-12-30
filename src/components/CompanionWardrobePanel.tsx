"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ThemeId } from "@/types/notes";
import {
  COMPANION_ANIMALS,
  COMPANION_BACKGROUNDS,
  COMPANION_HATS,
  DAILY_CHECKIN_REWARDS,
  claimDailyCheckIn,
  getNextCheckInPreview,
  saveCompanionProfile,
  type CompanionAnimalId,
  type CompanionBackgroundId,
  type CompanionHatId,
  type CompanionProfileState,
} from "@/lib/companion";
import {
  CoinAmount,
  CompanionSceneBackdrop,
  CompanionSprite,
  PixelCoinIcon,
  PixelHatPreview,
  type MeadowMood,
  type MeadowWeather,
} from "@/components/CompanionArt";
import {
  CompanionForegroundLayer,
  CompanionMiddleGroundProps,
} from "@/components/CompanionSceneLayers";
import {
  CheckGlyph,
  CrownGlyph,
  ImageGlyph,
  PawGlyph,
} from "@/components/icons/UiGlyphs";
import { spawnClickRipple } from "@/lib/motion";

type ShopCategory = "animals" | "hats" | "backgrounds";

const WARDROBE_TABS = [
  { id: "animals", label: "Pets", Icon: PawGlyph },
  { id: "hats", label: "Hats", Icon: CrownGlyph },
  { id: "backgrounds", label: "Scenes", Icon: ImageGlyph },
] as const;

function themeToMood(theme: ThemeId): MeadowMood {
  switch (theme) {
    case "sepia":
      return "sunset";
    case "slate":
      return "twilight";
    case "dark":
      return "night";
    default:
      return "day";
  }
}

export function CompanionWardrobePanel({
  profile,
  pawCoins,
  theme,
  onProfileChange,
  onClaimedBonus,
}: {
  profile: CompanionProfileState;
  pawCoins: number;
  theme: ThemeId;
  onProfileChange: (next: CompanionProfileState) => void;
  onClaimedBonus?: (rewardXp: number, streakDays: number) => void;
}) {
  const [category, setCategory] = useState<ShopCategory>("animals");
  const tabRefs = useRef<Record<ShopCategory, HTMLButtonElement | null>>({
    animals: null,
    hats: null,
    backgrounds: null,
  });
  const [previewWeather, setPreviewWeather] = useState<MeadowWeather>("clear");
  const [nameDraft, setNameDraft] = useState(profile.displayName);
  const [shopError, setShopError] = useState<{
    category: ShopCategory;
    itemId: string;
    missing: number;
    target: "buddy" | "hat" | "scene";
  } | null>(null);
  const [previewTick, setPreviewTick] = useState(0);
  const [previewNote, setPreviewNote] = useState<string | null>(null);
  const [previewCheer, setPreviewCheer] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const noteTimerRef = useRef<number | null>(null);
  const cheerTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReducedMotion(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    return () => {
      if (noteTimerRef.current !== null) window.clearTimeout(noteTimerRef.current);
      if (cheerTimerRef.current !== null) window.clearTimeout(cheerTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (reducedMotion) return;
    const id = window.setInterval(() => {
      if (document.hidden) return;
      setPreviewTick((t) => (t + 1) % 24);
    }, 460);
    return () => window.clearInterval(id);
  }, [reducedMotion]);

  const handlePreviewPropInteract = useCallback((ev: { message: string; cheer?: boolean }) => {
    setPreviewNote(ev.message);
    if (noteTimerRef.current !== null) window.clearTimeout(noteTimerRef.current);
    noteTimerRef.current = window.setTimeout(() => {
      setPreviewNote(null);
      noteTimerRef.current = null;
    }, 2400);

    if (ev.cheer && !reducedMotion) {
      setPreviewCheer(true);
      if (cheerTimerRef.current !== null) window.clearTimeout(cheerTimerRef.current);
      cheerTimerRef.current = window.setTimeout(() => {
        setPreviewCheer(false);
        cheerTimerRef.current = null;
      }, 1500);
    } else if (!ev.cheer) {
      setPreviewCheer(false);
      if (cheerTimerRef.current !== null) {
        window.clearTimeout(cheerTimerRef.current);
        cheerTimerRef.current = null;
      }
    }
  }, [reducedMotion]);

  const checkIn = getNextCheckInPreview(profile);
  const mood = themeToMood(theme);
  const isNight = mood === "night" || mood === "twilight";

  const commitName = () => {
    const trimmed = nameDraft.trim().slice(0, 32);
    if (trimmed === profile.displayName) return;
    const next = saveCompanionProfile({ ...profile, displayName: trimmed });
    onProfileChange(next);
  };

  const handleClaim = () => {
    const result = claimDailyCheckIn(profile);
    if (result.alreadyClaimed) return;
    const saved = saveCompanionProfile(result.nextProfile);
    onProfileChange(saved);
    onClaimedBonus?.(result.rewardXp, result.streakDays);
  };

  const handleSelectAnimal = (id: CompanionAnimalId, cost: number) => {
    setShopError(null);
    if (profile.unlockedAnimals.includes(id)) {
      const next = saveCompanionProfile({ ...profile, equippedAnimal: id });
      onProfileChange(next);
      return;
    }
    if (pawCoins < cost) {
      setShopError({ category: "animals", itemId: id, missing: cost - pawCoins, target: "buddy" });
      return;
    }
    const next = saveCompanionProfile({
      ...profile,
      spentCoins: profile.spentCoins + cost,
      unlockedAnimals: [...profile.unlockedAnimals, id],
      equippedAnimal: id,
    });
    onProfileChange(next);
  };

  const handleSelectHat = (id: CompanionHatId, cost: number) => {
    setShopError(null);
    if (profile.unlockedHats.includes(id)) {
      const next = saveCompanionProfile({ ...profile, equippedHat: id });
      onProfileChange(next);
      return;
    }
    if (pawCoins < cost) {
      setShopError({ category: "hats", itemId: id, missing: cost - pawCoins, target: "hat" });
      return;
    }
    const next = saveCompanionProfile({
      ...profile,
      spentCoins: profile.spentCoins + cost,
      unlockedHats: [...profile.unlockedHats, id],
      equippedHat: id,
    });
    onProfileChange(next);
  };

  const handleSelectBackground = (id: CompanionBackgroundId, cost: number) => {
    setShopError(null);
    if (profile.unlockedBackgrounds.includes(id)) {
      const next = saveCompanionProfile({ ...profile, equippedBackground: id });
      onProfileChange(next);
      return;
    }
    if (pawCoins < cost) {
      setShopError({ category: "backgrounds", itemId: id, missing: cost - pawCoins, target: "scene" });
      return;
    }
    const next = saveCompanionProfile({
      ...profile,
      spentCoins: profile.spentCoins + cost,
      unlockedBackgrounds: [...profile.unlockedBackgrounds, id],
      equippedBackground: id,
    });
    onProfileChange(next);
  };

  return (
    <section aria-label="Companion profile and wardrobe" className="space-y-6">
      {/* Local Profile & 7-Day Daily Check-In */}
      <div
        className="space-y-4 rounded-2xl border p-4 sm:p-5"
        style={{
          backgroundColor: "var(--bg-elevated)",
          borderColor: "var(--border-subtle)",
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[16px] font-bold text-[var(--text-primary)]">
              Daily Check-In
            </h2>
            <p className="text-[12.5px] text-[var(--text-secondary)]">
              Earn daily XP and{" "}
              <PixelCoinIcon size={14} className="-translate-y-[1px]" />
              <span className="sr-only">coins</span>
            </p>
          </div>
          <span
            className="inline-flex min-h-[34px] items-center rounded-full border px-3.5 text-[12.5px] font-bold tabular-nums"
            style={{
              borderColor: "var(--accent)",
              backgroundColor: "var(--surface-selected)",
              color: "var(--accent)",
            }}
          >
            <CoinAmount amount={pawCoins} size={18} animated />
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
          <div className="space-y-1">
            <label
              htmlFor="companion-display-name"
              className="block text-[12.5px] font-semibold text-[var(--text-secondary)]"
            >
              Display Name
            </label>
            <input
              id="companion-display-name"
              type="text"
              maxLength={32}
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              onBlur={commitName}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.currentTarget.blur();
                }
              }}
              placeholder="Your study name (optional)"
              className="min-h-[44px] w-full rounded-xl border px-3.5 text-[14px] text-[var(--text-primary)]"
              style={{
                backgroundColor: "var(--bg-canvas)",
                borderColor: "var(--border-control)",
              }}
            />
          </div>

          <button
            type="button"
            disabled={checkIn.claimedToday}
            onClick={(e) => {
              spawnClickRipple(e);
              handleClaim();
            }}
            className="ui-press ui-ripple-host flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-xl px-5 text-[13.5px] font-semibold disabled:cursor-default disabled:opacity-70"
            style={{
              backgroundColor: checkIn.claimedToday ? "var(--bg-chrome)" : "var(--accent)",
              color: checkIn.claimedToday ? "var(--text-secondary)" : "var(--accent-fg)",
              border: checkIn.claimedToday ? "1px solid var(--border-subtle)" : "none",
            }}
          >
            {checkIn.claimedToday ? (
              <>
                <CheckGlyph size={14} />
                <span>Claimed Today (Day {checkIn.nextStreak})</span>
              </>
            ) : (
              <span>Claim Day {checkIn.dayInCycle} (+{checkIn.rewardXp} XP)</span>
            )}
          </button>
        </div>

        {/* 7-day check-in streak ladder */}
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
          {DAILY_CHECKIN_REWARDS.map((reward, idx) => {
            const dayNum = idx + 1;
            const claimed = checkIn.claimedToday
              ? dayNum <= checkIn.dayInCycle
              : dayNum < checkIn.dayInCycle;
            const isToday = !checkIn.claimedToday && dayNum === checkIn.dayInCycle;
            return (
              <div
                key={dayNum}
                className="flex flex-col items-center justify-center rounded-xl border px-2 py-2.5 text-center"
                style={{
                  borderColor: isToday || claimed ? "var(--accent)" : "var(--border-subtle)",
                  backgroundColor: claimed
                    ? "var(--surface-selected)"
                    : isToday
                      ? "var(--bg-canvas)"
                      : "var(--bg-chrome)",
                }}
              >
                <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                  Day {dayNum}
                </span>
                <span
                  className="mt-0.5 text-[13px] font-bold tabular-nums"
                  style={{
                    color: claimed || isToday ? "var(--accent)" : "var(--text-primary)",
                  }}
                >
                  {claimed ? "Done" : <CoinAmount amount={reward} prefix="+" size={13} />}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Live Pixel Preview Stage */}
      <div
        className="overflow-hidden rounded-2xl border"
        style={{
          backgroundColor: "var(--bg-elevated)",
          borderColor: "var(--border-subtle)",
        }}
      >
        <div className="relative h-40 w-full overflow-hidden sm:h-48">
          <CompanionSceneBackdrop
            background={profile.equippedBackground}
            meadowMood={mood}
            meadowWeather={previewWeather}
            isNightSky={isNight}
            reducedMotion={reducedMotion}
            suspended={false}
            isRunning={false}
            phase="init"
            bloomCount={3}
          />
          <CompanionMiddleGroundProps
            background={profile.equippedBackground}
            isNightSky={isNight}
            reducedMotion={reducedMotion}
            suspended={false}
            isRunning={false}
            phase="init"
            bloomCount={3}
            interactive={true}
            avoidCenter={true}
            scale={2}
            onInteract={handlePreviewPropInteract}
          />
          <div className="pointer-events-none absolute inset-x-0 bottom-1 z-10 flex justify-center">
            <CompanionSprite
              animal={profile.equippedAnimal}
              hat={profile.equippedHat}
              pose="sit"
              idleTick={previewTick}
              hovered={false}
              reducedMotion={reducedMotion}
              mood={previewCheer ? "cheering" : "idle"}
              behavior={
                previewCheer
                  ? "cheer"
                  : (["idle", "behavior-a", "behavior-b", "behavior-c", "cheer"] as const)[
                      Math.floor(previewTick / 5) % 5
                    ]
              }
              behaviorFrame={previewTick % 2}
              width={96}
              height={104}
            />
          </div>
          <CompanionForegroundLayer
            background={profile.equippedBackground}
            isNightSky={isNight}
            meadowWeather={previewWeather}
            reducedMotion={reducedMotion}
            suspended={false}
            isRunning={false}
            phase="init"
          />
          <span className="sr-only" role="status" aria-live="polite">
            {previewNote ?? ""}
          </span>
          {previewNote && (
            <span
              aria-hidden="true"
              className="pug-pixel-bubble pug-bubble-pop pointer-events-none absolute right-3 bottom-3 z-20 px-2.5 py-1 font-mono text-[11px] font-semibold"
            >
              {previewNote}
            </span>
          )}
          <div className="absolute top-3 left-3 z-20 flex items-center gap-1.5">
            {(
              [
                { id: "clear", label: "Clear" },
                { id: "rain", label: "Rain" },
                { id: "warm", label: "Sun" },
              ] as const
            ).map((opt) => {
              const active = previewWeather === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setPreviewWeather(opt.id)}
                  className="min-h-[32px] cursor-pointer rounded-lg border px-2.5 text-[11.5px] font-semibold"
                  style={{
                    backgroundColor: active
                      ? "rgba(22, 22, 24, 0.85)"
                      : "rgba(22, 22, 24, 0.52)",
                    borderColor: active ? "#f4be5e" : "rgba(255,255,255,0.28)",
                    color: "#ffffff",
                  }}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Wardrobe & Shop Filter Pills */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div role="tablist" aria-label="Companion wardrobe categories" className="flex flex-wrap gap-2">
            {WARDROBE_TABS.map(({ id, label, Icon }, index) => {
              const active = category === id;
              return (
                <button
                  key={id}
                  ref={(el) => {
                    tabRefs.current[id] = el;
                  }}
                  id={`wardrobe-tab-${id}`}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-controls={`wardrobe-panel-${id}`}
                  tabIndex={active ? 0 : -1}
                  onClick={() => {
                    setCategory(id);
                    setShopError(null);
                  }}
                  onKeyDown={(e) => {
                    const last = WARDROBE_TABS.length - 1;
                    let nextIdx: number | null = null;
                    if (e.key === "ArrowRight") nextIdx = index === last ? 0 : index + 1;
                    else if (e.key === "ArrowLeft") nextIdx = index === 0 ? last : index - 1;
                    else if (e.key === "Home") nextIdx = 0;
                    else if (e.key === "End") nextIdx = last;
                    if (nextIdx === null) return;
                    e.preventDefault();
                    const nextTab = WARDROBE_TABS[nextIdx];
                    setCategory(nextTab.id);
                    setShopError(null);
                    tabRefs.current[nextTab.id]?.focus();
                  }}
                  className="ui-press inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border px-4 text-[13.5px] font-semibold transition-colors"
                  style={{
                    borderColor: active ? "var(--accent)" : "var(--border-subtle)",
                    backgroundColor: active ? "var(--surface-selected)" : "var(--bg-elevated)",
                    color: active ? "var(--accent)" : "var(--text-primary)",
                  }}
                >
                  <Icon size={15} />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div
          role="tabpanel"
          id={`wardrobe-panel-${category}`}
          aria-labelledby={`wardrobe-tab-${category}`}
        >
        {category === "animals" && (
          <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {COMPANION_ANIMALS.map((item) => {
              const unlocked = profile.unlockedAnimals.includes(item.id);
              const equipped = profile.equippedAnimal === item.id;
              const isCardError =
                shopError?.category === "animals" && shopError.itemId === item.id;
              return (
                <div key={item.id} className="flex flex-col gap-1.5">
                  <button
                    type="button"
                    aria-describedby={
                      isCardError ? `shop-error-animals-${item.id}` : undefined
                    }
                    onClick={(e) => {
                      spawnClickRipple(e);
                      handleSelectAnimal(item.id, item.cost);
                    }}
                    className="ui-press flex w-full cursor-pointer items-center gap-3.5 rounded-2xl border p-3.5 text-left transition-colors hover:bg-[var(--surface-hover)]"
                    style={{
                      borderColor: isCardError
                        ? "var(--danger)"
                        : equipped
                          ? "var(--accent)"
                          : "var(--border-subtle)",
                      backgroundColor: equipped ? "var(--surface-selected)" : "var(--bg-elevated)",
                    }}
                  >
                    <div
                      className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border"
                      style={{
                        backgroundColor: "#f3eee4",
                        borderColor: "var(--border-subtle)",
                      }}
                    >
                      <CompanionSprite
                        animal={item.id}
                        hat={equipped ? profile.equippedHat : "none"}
                        pose="sit"
                        idleTick={0}
                        width={52}
                        height={54}
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-[14.5px] font-bold text-[var(--text-primary)]">{item.name}</p>
                      <p className="mt-0.5 text-[12px] text-[var(--text-secondary)]">
                        {item.description}
                      </p>
                      <p
                        className="mt-1.5 text-[12px] font-bold tabular-nums"
                        style={{ color: equipped || !unlocked ? "var(--accent)" : "var(--text-secondary)" }}
                      >
                        {equipped ? (
                          "Equipped"
                        ) : unlocked ? (
                          "Tap to equip"
                        ) : (
                          <CoinAmount amount={item.cost} size={15} />
                        )}
                      </p>
                    </div>
                  </button>
                  {isCardError && shopError && (
                    <p
                      id={`shop-error-${shopError.category}-${shopError.itemId}`}
                      role="alert"
                      className="flex flex-wrap items-center gap-1 rounded-xl border px-3 py-2 text-[12.5px] font-medium"
                      style={{
                        borderColor: "var(--danger)",
                        backgroundColor: "var(--bg-elevated)",
                        color: "var(--danger)",
                      }}
                    >
                      <span>Need</span>
                      <CoinAmount amount={shopError.missing} size={14} className="font-bold" />
                      <span>more to unlock this {shopError.target}.</span>
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {category === "hats" && (
          <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {COMPANION_HATS.map((item) => {
              const unlocked = profile.unlockedHats.includes(item.id);
              const equipped = profile.equippedHat === item.id;
              const isCardError =
                shopError?.category === "hats" && shopError.itemId === item.id;
              return (
                <div key={item.id} className="flex flex-col gap-1.5">
                  <button
                    type="button"
                    aria-describedby={
                      isCardError ? `shop-error-hats-${item.id}` : undefined
                    }
                    onClick={(e) => {
                      spawnClickRipple(e);
                      handleSelectHat(item.id, item.cost);
                    }}
                    className="ui-press flex w-full cursor-pointer items-center gap-3.5 rounded-2xl border p-3.5 text-left transition-colors hover:bg-[var(--surface-hover)]"
                    style={{
                      borderColor: isCardError
                        ? "var(--danger)"
                        : equipped
                          ? "var(--accent)"
                          : "var(--border-subtle)",
                      backgroundColor: equipped ? "var(--surface-selected)" : "var(--bg-elevated)",
                    }}
                  >
                    <div
                      className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border"
                      style={{
                        backgroundColor: "#f3eee4",
                        borderColor: "var(--border-subtle)",
                      }}
                    >
                      <PixelHatPreview hat={item.id} size={46} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-[14.5px] font-bold text-[var(--text-primary)]">{item.name}</p>
                      <p className="mt-0.5 text-[12px] text-[var(--text-secondary)]">
                        {item.description}
                      </p>
                      <p
                        className="mt-1.5 text-[12px] font-bold tabular-nums"
                        style={{ color: equipped || !unlocked ? "var(--accent)" : "var(--text-secondary)" }}
                      >
                        {equipped ? (
                          "Equipped"
                        ) : unlocked ? (
                          "Tap to equip"
                        ) : (
                          <CoinAmount amount={item.cost} size={15} />
                        )}
                      </p>
                    </div>
                  </button>
                  {isCardError && shopError && (
                    <p
                      id={`shop-error-${shopError.category}-${shopError.itemId}`}
                      role="alert"
                      className="flex flex-wrap items-center gap-1 rounded-xl border px-3 py-2 text-[12.5px] font-medium"
                      style={{
                        borderColor: "var(--danger)",
                        backgroundColor: "var(--bg-elevated)",
                        color: "var(--danger)",
                      }}
                    >
                      <span>Need</span>
                      <CoinAmount amount={shopError.missing} size={14} className="font-bold" />
                      <span>more to unlock this {shopError.target}.</span>
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {category === "backgrounds" && (
          <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2">
            {COMPANION_BACKGROUNDS.map((item) => {
              const unlocked = profile.unlockedBackgrounds.includes(item.id);
              const equipped = profile.equippedBackground === item.id;
              const isCardError =
                shopError?.category === "backgrounds" && shopError.itemId === item.id;
              return (
                <div key={item.id} className="flex flex-col gap-1.5">
                  <button
                    type="button"
                    aria-describedby={
                      isCardError ? `shop-error-backgrounds-${item.id}` : undefined
                    }
                    onClick={(e) => {
                      spawnClickRipple(e);
                      handleSelectBackground(item.id, item.cost);
                    }}
                    className="ui-press w-full overflow-hidden rounded-2xl border text-left transition-colors hover:bg-[var(--surface-hover)]"
                    style={{
                      borderColor: isCardError
                        ? "var(--danger)"
                        : equipped
                          ? "var(--accent)"
                          : "var(--border-subtle)",
                      backgroundColor: equipped ? "var(--surface-selected)" : "var(--bg-elevated)",
                    }}
                  >
                    <div className="relative h-24 w-full overflow-hidden">
                      <CompanionSceneBackdrop
                        background={item.id}
                        meadowMood={item.id === "night-camp" ? "night" : "day"}
                        meadowWeather="clear"
                        isNightSky={item.id === "night-camp"}
                        reducedMotion={true}
                        suspended={true}
                        isRunning={false}
                        phase="init"
                        bloomCount={2}
                        compact={true}
                      />
                      <CompanionForegroundLayer
                        background={item.id}
                        isNightSky={item.id === "night-camp"}
                        meadowWeather="clear"
                        reducedMotion={true}
                        suspended={true}
                        isRunning={false}
                        phase="init"
                        compact={true}
                      />
                    </div>
                    <div className="flex items-center justify-between gap-3 px-4 py-3">
                      <div className="min-w-0">
                        <p className="text-[14.5px] font-bold text-[var(--text-primary)]">
                          {item.name}
                        </p>
                        <p className="text-[12px] text-[var(--text-secondary)]">
                          {item.description}
                        </p>
                      </div>
                      <span
                        className="shrink-0 text-[12px] font-bold tabular-nums"
                        style={{ color: equipped || !unlocked ? "var(--accent)" : "var(--text-secondary)" }}
                      >
                        {equipped ? (
                          "Equipped"
                        ) : unlocked ? (
                          "Equip"
                        ) : (
                          <CoinAmount amount={item.cost} size={15} />
                        )}
                      </span>
                    </div>
                  </button>
                  {isCardError && shopError && (
                    <p
                      id={`shop-error-${shopError.category}-${shopError.itemId}`}
                      role="alert"
                      className="flex flex-wrap items-center gap-1 rounded-xl border px-3 py-2 text-[12.5px] font-medium"
                      style={{
                        borderColor: "var(--danger)",
                        backgroundColor: "var(--bg-elevated)",
                        color: "var(--danger)",
                      }}
                    >
                      <span>Need</span>
                      <CoinAmount amount={shopError.missing} size={14} className="font-bold" />
                      <span>more to unlock this {shopError.target}.</span>
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
        </div>
      </div>
    </section>
  );
}
