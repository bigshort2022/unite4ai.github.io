export function installRecoveryService(): Promise<
  | { label: string; plistPath: string; reaperPath: string; appDir: string }
  | { label: string; servicePath: string; timerPath: string; reaperPath: string; appDir: string }
>;
export function uninstallRecoveryService(): Promise<void>;
