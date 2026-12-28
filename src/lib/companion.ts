export type CompanionAnimalId = "pug" | "cat" | "corgi" | "bunny" | "red-panda";

export type CompanionHatId =
  | "none"
  | "sprout"
  | "beanie"
  | "headphones"
  | "grad-cap"
  | "wizard"
  | "crown";

export type CompanionBackgroundId =
  | "meadow"
  | "sakura"
  | "desk"
  | "night-camp"
  | "snow-cabin"
  | "boardwalk";

export interface CompanionProfileState {
  displayName: string;
  streakDays: number;
  lastCheckInDate: string | null;
  claimedDates: string[];
  bonusXp: number;
  spentCoins: number;
  unlockedAnimals: CompanionAnimalId[];
  unlockedHats: CompanionHatId[];
  unlockedBackgrounds: CompanionBackgroundId[];
  equippedAnimal: CompanionAnimalId;
  equippedHat: CompanionHatId;
  equippedBackground: CompanionBackgroundId;
}

export interface CompanionItemMeta<T extends string> {
  id: T;
  name: string;
  description: string;
  cost: number;
}

export const COMPANION_STORAGE_KEY = "puggynote.companionProfile.v1";
export const COMPANION_CHANGED_EVENT = "puggynote-companion-changed";

export const DAILY_CHECKIN_REWARDS = [25, 35, 45, 60, 75, 95, 120] as const;

export const COMPANION_ANIMALS: ReadonlyArray<CompanionItemMeta<CompanionAnimalId>> = [
  { id: "pug", name: "Pug", description: "Loyal desk buddy from day one.", cost: 0 },
  { id: "cat", name: "Calico Cat", description: "Quiet purrs and soft tail flicks.", cost: 120 },
  { id: "corgi", name: "Corgi", description: "Short legs, big study energy.", cost: 220 },
  { id: "bunny", name: "Bunny", description: "Hoppy ears that wiggle while reading.", cost: 320 },
  { id: "red-panda", name: "Red Panda", description: "Fluffy striped tail for cozy sessions.", cost: 450 },
];

export const COMPANION_HATS: ReadonlyArray<CompanionItemMeta<CompanionHatId>> = [
  { id: "none", name: "No Hat", description: "Natural ears out in the breeze.", cost: 0 },
  { id: "sprout", name: "Sprout Leaf", description: "Tiny growing leaf for fresh notes.", cost: 60 },
  { id: "beanie", name: "Cozy Beanie", description: "Warm knit cap matched to your theme.", cost: 100 },
  { id: "headphones", name: "Study Headphones", description: "Locks in focus on loud days.", cost: 150 },
  { id: "grad-cap", name: "Graduation Cap", description: "Ready for exam week wins.", cost: 200 },
  { id: "wizard", name: "Wizard Hat", description: "Star-trimmed hat for deep magic.", cost: 300 },
  { id: "crown", name: "Tiny Crown", description: "Golden crown for top scholars.", cost: 420 },
];

export const COMPANION_BACKGROUNDS: ReadonlyArray<CompanionItemMeta<CompanionBackgroundId>> = [
  { id: "meadow", name: "Sunny Meadow", description: "Pixel grass breeze with wildflowers.", cost: 0 },
  { id: "sakura", name: "Sakura Park", description: "Blossom trees, stone path, and falling petals.", cost: 140 },
  { id: "desk", name: "Cozy Study Desk", description: "Oak study desk, warm lamp glow, and steaming mug.", cost: 200 },
  { id: "night-camp", name: "Starry Night Camp", description: "Canvas tent, glowing campfire, and starry pines.", cost: 260 },
  { id: "snow-cabin", name: "Snowy Pine Cabin", description: "Warm log cabin, snowy trail, and drifting flakes.", cost: 340 },
  { id: "boardwalk", name: "Ocean Boardwalk", description: "Sunlit pier planks and sparkling ocean surf.", cost: 400 },
];

export const COMPANION_RANK_TIERS = [
  { name: "Desk Rookie", minXp: 0 },
  { name: "Note Keeper", minXp: 80 },
  { name: "Study Crafter", minXp: 200 },
  { name: "Page Scholar", minXp: 380 },
  { name: "Master Archivist", minXp: 650 },
  { name: "Meadow Legend", minXp: 1050 },
] as const;

export const DEFAULT_COMPANION_PROFILE: CompanionProfileState = {
  displayName: "",
  streakDays: 0,
  lastCheckInDate: null,
  claimedDates: [],
  bonusXp: 0,
  spentCoins: 0,
  unlockedAnimals: ["pug"],
  unlockedHats: ["none"],
  unlockedBackgrounds: ["meadow"],
  equippedAnimal: "pug",
  equippedHat: "none",
  equippedBackground: "meadow",
};

const VALID_ANIMALS = new Set<CompanionAnimalId>(COMPANION_ANIMALS.map((a) => a.id));
const VALID_HATS = new Set<CompanionHatId>(COMPANION_HATS.map((h) => h.id));
const VALID_BACKGROUNDS = new Set<CompanionBackgroundId>(COMPANION_BACKGROUNDS.map((b) => b.id));

export function getAnimalLabel(id: CompanionAnimalId): string {
  return COMPANION_ANIMALS.find((a) => a.id === id)?.name ?? "Pug";
}

export function getLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getYesterdayDateKey(date: Date = new Date()): string {
  const prev = new Date(date.getFullYear(), date.getMonth(), date.getDate() - 1);
  return getLocalDateKey(prev);
}

function uniqueValid<T extends string>(
  raw: unknown,
  allowed: Set<T>,
  starter: T
): T[] {
  const out = new Set<T>([starter]);
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === "string" && allowed.has(item as T)) {
        out.add(item as T);
      }
    }
  }
  return Array.from(out);
}

export function normalizeCompanionProfile(input: unknown): CompanionProfileState {
  if (!input || typeof input !== "object") {
    return { ...DEFAULT_COMPANION_PROFILE };
  }
  const obj = input as Partial<CompanionProfileState>;
  const unlockedAnimals = uniqueValid(obj.unlockedAnimals, VALID_ANIMALS, "pug");
  const unlockedHats = uniqueValid(obj.unlockedHats, VALID_HATS, "none");
  const unlockedBackgrounds = uniqueValid(
    obj.unlockedBackgrounds,
    VALID_BACKGROUNDS,
    "meadow"
  );

  const equippedAnimal: CompanionAnimalId =
    typeof obj.equippedAnimal === "string" &&
    unlockedAnimals.includes(obj.equippedAnimal as CompanionAnimalId)
      ? (obj.equippedAnimal as CompanionAnimalId)
      : "pug";
  const equippedHat: CompanionHatId =
    typeof obj.equippedHat === "string" &&
    unlockedHats.includes(obj.equippedHat as CompanionHatId)
      ? (obj.equippedHat as CompanionHatId)
      : "none";
  const equippedBackground: CompanionBackgroundId =
    typeof obj.equippedBackground === "string" &&
    unlockedBackgrounds.includes(obj.equippedBackground as CompanionBackgroundId)
      ? (obj.equippedBackground as CompanionBackgroundId)
      : "meadow";

  const claimedDates = Array.isArray(obj.claimedDates)
    ? obj.claimedDates
        .filter((d): d is string => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d))
        .slice(-30)
    : [];

  return {
    displayName: typeof obj.displayName === "string" ? obj.displayName.slice(0, 32) : "",
    streakDays:
      typeof obj.streakDays === "number" && Number.isFinite(obj.streakDays)
        ? Math.max(0, Math.floor(obj.streakDays))
        : 0,
    lastCheckInDate:
      typeof obj.lastCheckInDate === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test(obj.lastCheckInDate)
        ? obj.lastCheckInDate
        : null,
    claimedDates,
    bonusXp:
      typeof obj.bonusXp === "number" && Number.isFinite(obj.bonusXp)
        ? Math.max(0, Math.floor(obj.bonusXp))
        : 0,
    spentCoins:
      typeof obj.spentCoins === "number" && Number.isFinite(obj.spentCoins)
        ? Math.max(0, Math.floor(obj.spentCoins))
        : 0,
    unlockedAnimals,
    unlockedHats,
    unlockedBackgrounds,
    equippedAnimal,
    equippedHat,
    equippedBackground,
  };
}

export function parseCompanionProfile(raw: string | null | undefined): CompanionProfileState {
  if (!raw) return { ...DEFAULT_COMPANION_PROFILE };
  try {
    return normalizeCompanionProfile(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_COMPANION_PROFILE };
  }
}

export function canClaimDailyCheckIn(
  profile: CompanionProfileState,
  todayKey: string = getLocalDateKey()
): boolean {
  return profile.lastCheckInDate !== todayKey;
}

export function getNextCheckInPreview(
  profile: CompanionProfileState,
  now: Date = new Date()
): {
  todayKey: string;
  claimedToday: boolean;
  nextStreak: number;
  dayInCycle: number;
  rewardXp: number;
} {
  const todayKey = getLocalDateKey(now);
  const yesterdayKey = getYesterdayDateKey(now);
  const claimedToday = profile.lastCheckInDate === todayKey;

  if (claimedToday) {
    const streak = Math.max(1, profile.streakDays);
    const dayInCycle = ((streak - 1) % DAILY_CHECKIN_REWARDS.length) + 1;
    return {
      todayKey,
      claimedToday: true,
      nextStreak: streak,
      dayInCycle,
      rewardXp: DAILY_CHECKIN_REWARDS[dayInCycle - 1],
    };
  }

  const continuesStreak = profile.lastCheckInDate === yesterdayKey;
  const nextStreak = continuesStreak ? profile.streakDays + 1 : 1;
  const dayInCycle = ((nextStreak - 1) % DAILY_CHECKIN_REWARDS.length) + 1;
  return {
    todayKey,
    claimedToday: false,
    nextStreak,
    dayInCycle,
    rewardXp: DAILY_CHECKIN_REWARDS[dayInCycle - 1],
  };
}

export function claimDailyCheckIn(
  profile: CompanionProfileState,
  now: Date = new Date()
): {
  nextProfile: CompanionProfileState;
  rewardXp: number;
  streakDays: number;
  dayInCycle: number;
  alreadyClaimed: boolean;
} {
  const preview = getNextCheckInPreview(profile, now);
  if (preview.claimedToday) {
    return {
      nextProfile: profile,
      rewardXp: 0,
      streakDays: preview.nextStreak,
      dayInCycle: preview.dayInCycle,
      alreadyClaimed: true,
    };
  }

  const nextDates = profile.claimedDates.includes(preview.todayKey)
    ? profile.claimedDates
    : [...profile.claimedDates.slice(-29), preview.todayKey];

  return {
    nextProfile: {
      ...profile,
      streakDays: preview.nextStreak,
      lastCheckInDate: preview.todayKey,
      claimedDates: nextDates,
      bonusXp: profile.bonusXp + preview.rewardXp,
    },
    rewardXp: preview.rewardXp,
    streakDays: preview.nextStreak,
    dayInCycle: preview.dayInCycle,
    alreadyClaimed: false,
  };
}

export interface CompanionEconomySummary {
  workspaceXp: number;
  bonusXp: number;
  totalXp: number;
  pawCoins: number;
  level: number;
  rankTitle: string;
  nextLevelXp: number | null;
  progressPct: number;
}

export function computeCompanionEconomy(
  counts: {
    notesCount: number;
    foldersCount: number;
    weeklyFocusMinutes: number;
    completedTasksCount: number;
  },
  profile: CompanionProfileState
): CompanionEconomySummary {
  const workspaceXp =
    counts.notesCount * 10 +
    counts.foldersCount * 15 +
    counts.weeklyFocusMinutes * 2 +
    counts.completedTasksCount * 5;
  const totalXp = workspaceXp + profile.bonusXp;
  const pawCoins = Math.max(0, totalXp - profile.spentCoins);

  let tierIdx = 0;
  for (let i = 0; i < COMPANION_RANK_TIERS.length; i += 1) {
    if (totalXp >= COMPANION_RANK_TIERS[i].minXp) tierIdx = i;
  }
  const current = COMPANION_RANK_TIERS[tierIdx];
  const next = COMPANION_RANK_TIERS[tierIdx + 1] ?? null;
  const progressPct = next
    ? Math.min(100, Math.round(((totalXp - current.minXp) / (next.minXp - current.minXp)) * 100))
    : 100;

  return {
    workspaceXp,
    bonusXp: profile.bonusXp,
    totalXp,
    pawCoins,
    level: tierIdx + 1,
    rankTitle: current.name,
    nextLevelXp: next ? next.minXp : null,
    progressPct,
  };
}

export function loadCompanionProfile(): CompanionProfileState {
  if (typeof window === "undefined") return { ...DEFAULT_COMPANION_PROFILE };
  try {
    return parseCompanionProfile(window.localStorage.getItem(COMPANION_STORAGE_KEY));
  } catch {
    return { ...DEFAULT_COMPANION_PROFILE };
  }
}

export function saveCompanionProfile(
  nextInput: CompanionProfileState,
  options?: { syncServer?: boolean }
): CompanionProfileState {
  const next = normalizeCompanionProfile(nextInput);
  if (typeof window === "undefined") return next;
  try {
    window.localStorage.setItem(COMPANION_STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(COMPANION_CHANGED_EVENT, { detail: next }));
  } catch {
    // Ignore storage errors in restricted WebViews
  }
  if (options?.syncServer !== false) {
    void fetch("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ companionProfile: next }),
    }).catch(() => {
      // Offline localStorage copy stays intact
    });
  }
  return next;
}

export function hydrateCompanionProfileFromServer(
  raw: string | null | undefined
): CompanionProfileState {
  const local = loadCompanionProfile();
  if (!raw) return local;
  const server = parseCompanionProfile(raw);
  // Prefer whichever profile has more progress so offline claims never get overwritten
  const serverScore =
    server.bonusXp +
    server.spentCoins +
    server.unlockedAnimals.length +
    server.unlockedHats.length +
    server.unlockedBackgrounds.length +
    (server.displayName ? 1 : 0);
  const localScore =
    local.bonusXp +
    local.spentCoins +
    local.unlockedAnimals.length +
    local.unlockedHats.length +
    local.unlockedBackgrounds.length +
    (local.displayName ? 1 : 0);
  const winner = serverScore >= localScore ? server : local;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(COMPANION_STORAGE_KEY, JSON.stringify(winner));
      window.dispatchEvent(new CustomEvent(COMPANION_CHANGED_EVENT, { detail: winner }));
    } catch {
      // Ignore storage errors
    }
  }
  return winner;
}
