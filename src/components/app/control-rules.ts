export const canAdmin = (roles: readonly string[]) => roles.includes('admin');
export const canRecharge = (roles: readonly string[]) => roles.includes('admin') || roles.includes('recharge_agent');
export const canHost = (roles: readonly string[]) => roles.includes('admin') || roles.includes('host');
export const canCreateAgency = (roles: readonly string[]) => roles.includes('admin') || roles.includes('bd');
const versionParts = (value: string | number): number[] => {
  const clean = String(value ?? '0').trim().replace(/^v/i, '').split(/[+-]/, 1)[0] ?? '0';
  return clean.split('.').slice(0, 3).map(part => {
    const match = part.match(/^[0-9]+/);
    return match ? Number(match[0]) : 0;
  });
};

export const compareAppVersions = (current: string | number, minimum: string | number): number => {
  const a = versionParts(current);
  const b = versionParts(minimum);
  for (let i = 0; i < 3; i++) {
    const difference = (a[i] ?? 0) - (b[i] ?? 0);
    if (difference !== 0) return difference > 0 ? 1 : -1;
  }
  return 0;
};

export const requiresUpdate = (current: string | number, minimum: string | number, forced: boolean) =>
  forced && compareAppVersions(current, minimum) < 0;
export const validTransfer = (amount: number, balance: number) => Number.isSafeInteger(amount) && amount > 0 && amount <= balance;