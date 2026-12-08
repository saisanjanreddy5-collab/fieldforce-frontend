import dayjs from "dayjs";
import type { ExpenseClaim, ExpenseType } from "../types/expense";

// A higher-value claim needs two approvals: after the first approver says
// yes it is still "pending" - now waiting on the second approver.
export function awaitingSecondApproval(c: ExpenseClaim): boolean {
  return c.status === "pending" && c.approverDecision === "approved" && c.secondApproverId !== null && c.secondApproverDecision === null;
}

// Who the claim is waiting on right now (null once it's decided).
export function currentApproverLabel(c: ExpenseClaim): string | null {
  if (c.status !== "pending") return null;
  if (awaitingSecondApproval(c)) return c.secondApproverName ?? "Any Admin";
  return c.approverName ?? "Any Admin";
}

// The toast after approving / rejecting - says so when the claim still has
// a second approval to go, so it doesn't look like the approval was lost.
export function expenseDecisionMessage(updated: ExpenseClaim, decision: "approved" | "rejected"): string {
  if (decision === "approved" && awaitingSecondApproval(updated)) {
    return `Approved - now waiting for ${updated.secondApproverName ?? "a second approver"}'s approval`;
  }
  return `Claim ${decision}`;
}

const UNIT_SUFFIX: Record<ExpenseType["limitUnit"], string> = {
  trip: "/ trip",
  km: "/ km",
  night: "/ night",
  day: "/ day",
  meeting: "/ meeting",
  month: "/ month",
};

export function limitUnitSuffix(unit: ExpenseType["limitUnit"]): string {
  return UNIT_SUFFIX[unit];
}

export function formatExpenseDate(date: string): string {
  return dayjs(date).format("D MMM");
}
