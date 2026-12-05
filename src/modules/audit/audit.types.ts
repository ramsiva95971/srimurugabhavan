export type AuditAction =
  | 'AUTH_LOGIN_SUCCESS'
  | 'AUTH_LOGIN_FAILED'
  | 'AUTH_LOGOUT'
  | 'AUTH_TOKEN_REFRESH'
  | 'AUTH_TOKEN_REUSE_DETECTED'
  | 'FOOD_ITEM_CREATE'
  | 'FOOD_ITEM_UPDATE'
  | 'FOOD_ITEM_UNIT_UPDATE'
  | 'MEAL_SESSION_CREATE'
  | 'MEAL_SESSION_CLOSE'
  | 'MEAL_SESSION_REOPEN'
  | 'FOOD_ENTRY_CREATE'
  | 'FOOD_ENTRY_UPDATE';

export interface CreateAuditLogInput {
  actorId?: string | null;
  actorEmail?: string | null;
  action: AuditAction | string;
  entityType: string;
  entityId: string;
  requestId?: string;
  beforeData?: unknown;
  afterData?: unknown;
  ipAddress?: string | null;
  userAgent?: string | null;
}
