import type { UserStatus } from "../types/user";
import { appTokens } from "./design-system";

export const STATUS_OPTIONS: { value: UserStatus; label: string }[] = [
  { value: "active", label: "Active" },
  { value: "on_leave", label: "On leave" },
  { value: "onboarding", label: "Onboarding" },
  { value: "exited", label: "Exited" },
];

// Custom {bg, color} pairs, not antd's preset Tag color="green"/"orange"/
// "blue" strings - those presets measured only ~3.0-3.4:1 for their own
// text-on-background pairing when audited, below the 4.5:1 floor for small
// bold text. The *Strong design tokens exist specifically for this: the
// same hue, deepened enough to pass against its own pale tint.
export const STATUS_COLORS: Record<string, { bg: string; color: string }> = {
  active: { bg: `${appTokens.success}17`, color: appTokens.successStrong },
  on_leave: { bg: `${appTokens.warning}17`, color: appTokens.warningStrong },
  onboarding: { bg: `${appTokens.primary}17`, color: appTokens.infoStrong },
  exited: { bg: appTokens.surfaceMuted, color: appTokens.textTertiary },
};
