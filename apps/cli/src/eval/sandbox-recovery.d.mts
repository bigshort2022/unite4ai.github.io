export interface SandboxLeaseInput {
  docker: string;
  endpoint: string;
  name: string;
  token: string;
  ownerPid: number;
}
export function createLease(input: SandboxLeaseInput, directory?: string): Promise<{ path: string; daemonId: string }>;
export function retireLease(path: string): Promise<void>;
export function matchesDockerDaemon(input: { docker: string; endpoint: string; daemonId: string }): Promise<boolean>;
export function sweepLeases(directory?: string): Promise<{ scanned: number; active: number; removed: number; deferred: number; invalid: number }>;
