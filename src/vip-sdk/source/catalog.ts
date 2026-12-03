// Single source of truth for VIP levels, prices and privileges.
// Pure data with no imports, so the same file can be copied to a server or another client.

export const VIP_PERIOD_DAYS = 30;

export type VipLevelInfo = { level: number; price: number; privilegeCount: number };

/** Price is in coins for VIP_PERIOD_DAYS days. privilegeCount = how many EXTRA_PRIVILEGES (in order) the level unlocks. */
export const VIP_LEVELS: readonly VipLevelInfo[] = [
  { level: 1, price: 800_000, privilegeCount: 3 },
  { level: 2, price: 2_000_000, privilegeCount: 4 },
  { level: 3, price: 5_000_000, privilegeCount: 6 },
  { level: 4, price: 10_000_000, privilegeCount: 8 },
  { level: 5, price: 18_000_000, privilegeCount: 10 },
  { level: 6, price: 30_000_000, privilegeCount: 12 },
];

/** Visual privileges every VIP level has; only the artwork changes per level. */
export const CORE_PRIVILEGES = [
  { key: "title", label: "لقب VIP" },
  { key: "frame", label: "الإطار الحصري" },
  { key: "card", label: "بطاقة مميزة" },
  { key: "entry_bar", label: "شريط الدخول" },
  { key: "chat_bubble", label: "فقاعة الدردشة" },
  { key: "colored_name", label: "الاسم الملون" },
  { key: "entrance", label: "الدخولية" },
] as const;

/** Functional privileges, unlocked in this order as the level rises. */
export const EXTRA_PRIVILEGES = [
  { key: "birthday_gift", label: "هدية عيد ميلاد" },
  { key: "room_priority", label: "الأولوية في الغرفة" },
  { key: "privilege_gift", label: "هدية الامتياز" },
  { key: "block_stranger_calls", label: "رفض اتصال الغرباء" },
  { key: "store_discount", label: "خصم المتجر" },
  { key: "stealth", label: "خلسة غامضة" },
  { key: "kick_guard", label: "الوقاية من الطرد" },
  { key: "gif_background", label: "خلفية GIF" },
  { key: "gif_avatar", label: "صورة GIF رمزية" },
  { key: "rename", label: "تعديل الاسم" },
  { key: "server_megaphone", label: "بوق الخادم" },
  { key: "anti_ban", label: "مضاد للحظر" },
] as const;

export type CorePrivilegeKey = (typeof CORE_PRIVILEGES)[number]["key"];
export type ExtraPrivilegeKey = (typeof EXTRA_PRIVILEGES)[number]["key"];
export type PrivilegeKey = CorePrivilegeKey | ExtraPrivilegeKey;

export function vipLevelInfo(level: number): VipLevelInfo | undefined {
  return VIP_LEVELS.find((l) => l.level === level);
}

/** Lowest level that grants the privilege (1 for every core privilege). */
export function privilegeMinLevel(key: PrivilegeKey): number {
  const index = EXTRA_PRIVILEGES.findIndex((p) => p.key === key);
  if (index < 0) return 1;
  return VIP_LEVELS.find((l) => l.privilegeCount > index)?.level ?? VIP_LEVELS.length;
}

/** True when a member at `level` (0 = not VIP) may use the privilege. Call this wherever the app enforces a privilege. */
export function hasPrivilege(level: number, key: PrivilegeKey): boolean {
  return level >= 1 && level >= privilegeMinLevel(key);
}

export function privilegesForLevel(level: number): PrivilegeKey[] {
  return [...CORE_PRIVILEGES, ...EXTRA_PRIVILEGES].map((p) => p.key).filter((key) => hasPrivilege(level, key));
}
