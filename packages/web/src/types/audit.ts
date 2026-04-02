export type AuditLog = {
  id: string;
  username?: string;
  action: string;
  target?: string;
  outcome: "success" | "failure" | "blocked";
  ipAddress?: string;
  details?: Record<string, unknown>;
  createdAt: string;
};

export type AuditLogResponse = {
  logs: AuditLog[];
};
