# Desktop Integration Architecture (TASK-013)

This document defines the unified public desktop interaction architecture covering **Commands**, **Shortcuts**, **System Tray**, **Autostart**, **Single Instance**, **Notifications**, **Background Task Center**, and **Application Exit Coordination**.

## 1. Command Registry & Palette

- **Registry**: `src/shared/commands/commandRegistry.ts` (`CommandRegistry`, singleton `commandRegistry`).
- **Core Wiring**: `src/app/commands/registerCoreCommands.ts` registers implemented application, navigation, appearance, workspace, notification, and task commands, plus clearly labeled unimplemented module commands (`implemented: false`, `reservedForTask`).
- **Command Palette**: `src/components/commands/CommandPalette.tsx` (`Ctrl+Shift+P` or `Ctrl+K` / Sidebar search) renders searchable commands, recent usage ordering, shortcut labels, disabled availability reasons, and confirmation dialogs when `requiresConfirmation` is true.

## 2. Unified Shortcut System

- **Three Scopes**:
  - `global`: Registered on Windows via Rust `tauri-plugin-global-shortcut` (`src-tauri/src/core/shortcuts/mod.rs`). Only implemented commands are registered by default (`Ctrl+Alt+M` to wake main window; future module shortcuts remain disabled & reserved).
  - `application`: Dispatched cleanly in `DesktopIntegrationProvider` while the app is focused (`Ctrl+,`, `Ctrl+Shift+P`, `Ctrl+K`, `Ctrl+B`, `Ctrl+Alt+I`, `Ctrl+J`, `Ctrl+Shift+T`, `Ctrl+Shift+N`, `Ctrl+Alt+T`).
  - `context`: Active only when the target `ShortcutContextScope` is on the scope stack and target is not an editable field or `HotkeyRecorder`.
- **Conflict & Rollback**:
  - Windows reserved shortcuts (`Ctrl+Alt+Delete`, `Alt+F4`, `Alt+Tab`, `Super+L`, etc.) are blocked by both frontend (`src/shared/shortcuts/shortcutUtils.ts`) and Rust backend.
  - Internal conflicts prompt replacement (`ShortcutsSettingsPanel`).
  - If OS registration fails in Windows (for example occupied by another app), `shortcut_update_global` rolls back to the previous working binding, persists the rolled-back state, returns `reverted: true`, and surfaces the real OS error reason in Settings and StatusBar.
- **Recorder**: `src/components/shortcuts/HotkeyRecorder.tsx` registers capture-phase listeners only while actively recording, pauses app shortcut dispatching via `useShortcutStore.setRecording`, ignores `repeat` and IME `isComposing`, and tears down listeners on `Esc`, blur, or unmount.

## 3. System Tray, Autostart, Single Instance & Exit Coordination

- **Single Instance**: `tauri-plugin-single-instance` is registered first in `src-tauri/src/core/lifecycle/mod.rs`, sanitizes CLI arguments, wakes and focuses `main`, and emits `app:single-instance-activated`.
- **Autostart**: Wrapped cleanly in `src-tauri/src/platform/windows/autostart.rs` via `tauri-plugin-autostart` (user-scope Windows startup, never elevated). `autostart_get_status` reads real OS registration and surfaces `mismatch` if OS state diverges from saved preference.
- **System Tray**: `src-tauri/src/core/tray/mod.rs` manages a single native tray icon with localized menus (`zh-CN`, `zh-TW`, `en-US`) rebuilt automatically when locale changes (`core::locale::broadcast_locale_state`). Left click / double click wakes `main`.
- **Close / Exit Coordination**: Main window `CloseRequested` intercepts close events cleanly:
  - `minimize-to-tray` (when tray active and no active background tasks) hides the window to tray.
  - `ask` or `activeTaskCount > 0` emits `app:exit-confirmation-requested` so `ExitConfirmationDialog` lets the user choose Minimize to Tray, Exit / Force Exit, or Cancel.
  - `request_clean_exit` cancels active cooperative tasks with timeout before calling `app.exit(0)`.

## 4. Notification System & Center

- **Channels**: Toast (`toastManager`), In-App History (`useNotificationStore` + `NotificationCenterDrawer`), and Windows Native Toast (`tauri-plugin-notification` via `core::notifications::notification_send_native` with fallback when unsupported).
- **Routing, DND & Hygiene**:
  - `sanitizeNotificationText` and Rust `core::notifications` mask `password=`, `token=`, `api_key=`, `secret=`, and `Bearer` credentials before persistence or OS emission.
  - `isDndActive` supports `off`, `on`, and overnight `scheduled` hours (`dndStartHour`..`dndEndHour`).
  - Group deduplication increments `count` within `dedupeWindowMs`, rate limiting prevents toast floods, and `pruneNotificationRecords` enforces `retentionDays`.

## 5. Background Task & Service Center

- **Task State Machine**: `src-tauri/src/core/tasks/mod.rs` and `src/stores/useTaskStore.ts` track finite cooperative tasks (`queued`, `running`, `pausing`, `paused`, `cancelling`, `cancelled`, `completed`, `failed`, `interrupted`) and long-running `ServiceStatusSnapshot` records.
- **Honest Progress & Linkage**: `getTaskProgressPercent` returns `null` for `indeterminate` tasks so percentages are never fabricated. Terminal transitions emit at most one completion/failure notification respecting user settings.
