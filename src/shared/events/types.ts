/**
 * Unified application event name protocol (`<domain>:<event-name>`).
 * Concrete event emitters and listeners are introduced on demand in feature tasks.
 */
export type AppEventName =
  | 'app:settings-changed'
  | 'app:theme-changed'
  | 'app:language-changed'
  | 'app:density-changed'
  | 'app:effects-changed'
  | 'monitor:snapshot'
  | 'frp:status-changed'
  | 'clipboard:changed';

export interface AppEventEnvelope<TPayload = unknown> {
  readonly event: AppEventName;
  readonly timestampMs: number;
  readonly payload: TPayload;
}
