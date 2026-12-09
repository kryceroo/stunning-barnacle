import type { ComplianceIssue } from "@/lib/compliance";

export type ActionState = { error?: string; message?: string; issues?: ComplianceIssue[] } | undefined;
