import type { ClassifiedConnection } from './traffic-lens'

export const LEGACY_TRAFFIC_LOG_DIR = 'D:\\AIhuancun\\Gemini\\temp\\traffic-logs'
export const TRAFFIC_LOG_DIR = LEGACY_TRAFFIC_LOG_DIR
export const TRAFFIC_RECORDER_STORAGE_KEY =
  'clash-verge:traffic-lens:recorder:v1'
export const TRAFFIC_LOG_DIR_STORAGE_KEY =
  'clash-verge:traffic-lens:log-dir:v1'

export type TrafficLogDirSource = 'custom' | 'legacy' | 'home' | 'appdata'

export interface ResolvedTrafficLogDir {
  dir: string
  source: TrafficLogDirSource
}

export function normalizeLogDir(dir: string): string {
  const trimmed = dir.trim()
  if (!trimmed) return ''
  // Preserve Windows drive root like "D:\" and POSIX root "/"
  if (/^[A-Za-z]:[\\/]+$/.test(trimmed)) {
    return `${trimmed[0]}:\\`
  }
  if (/^\/+$/.test(trimmed)) {
    return '/'
  }
  return trimmed.replace(/[\\/]+$/, '')
}

export function joinLogPath(dir: string, fileName: string): string {
  const cleanDir = normalizeLogDir(dir)
  if (!cleanDir) return fileName
  const sep = cleanDir.includes('\\') || /^[A-Za-z]:/.test(cleanDir) ? '\\' : '/'
  const cleanFile = fileName.replace(/^[\\/]+/, '')
  if (cleanDir.endsWith('\\') || cleanDir.endsWith('/')) {
    return `${cleanDir}${cleanFile}`
  }
  return `${cleanDir}${sep}${cleanFile}`
}

export function getLocalDateStamp(now = new Date()): string {
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function getTrafficLogFilePath(
  now = new Date(),
  dir = TRAFFIC_LOG_DIR,
): string {
  const baseDir = normalizeLogDir(dir) || TRAFFIC_LOG_DIR
  return joinLogPath(baseDir, `traffic-${getLocalDateStamp(now)}.jsonl`)
}

export function loadCustomLogDir(
  storage?: Pick<Storage, 'getItem'>,
): string {
  const store =
    storage ??
    (typeof window !== 'undefined' && window.localStorage
      ? window.localStorage
      : undefined)
  if (!store) return ''
  try {
    return normalizeLogDir(store.getItem(TRAFFIC_LOG_DIR_STORAGE_KEY) ?? '')
  } catch {
    return ''
  }
}

export function saveCustomLogDir(
  dir: string | null,
  storage?: Pick<Storage, 'setItem' | 'removeItem'>,
): void {
  const store =
    storage ??
    (typeof window !== 'undefined' && window.localStorage
      ? window.localStorage
      : undefined)
  if (!store) return
  try {
    const clean = dir ? normalizeLogDir(dir) : ''
    if (!clean) {
      store.removeItem(TRAFFIC_LOG_DIR_STORAGE_KEY)
    } else {
      store.setItem(TRAFFIC_LOG_DIR_STORAGE_KEY, clean)
    }
  } catch {
    // ignore storage quota errors
  }
}

export async function resolveDefaultTrafficLogDir(deps: {
  getCustomDir?: () => string
  pathExists: (path: string) => Promise<boolean>
  getHomeDir: () => Promise<string>
  getAppDataDir: () => Promise<string>
}): Promise<ResolvedTrafficLogDir> {
  const custom = normalizeLogDir(
    deps.getCustomDir ? deps.getCustomDir() : loadCustomLogDir(),
  )
  if (custom) {
    return { dir: custom, source: 'custom' }
  }

  const legacyExists = await deps
    .pathExists(LEGACY_TRAFFIC_LOG_DIR)
    .catch(() => false)
  if (legacyExists) {
    return { dir: LEGACY_TRAFFIC_LOG_DIR, source: 'legacy' }
  }

  const home = normalizeLogDir(await deps.getHomeDir().catch(() => ''))
  if (home) {
    return { dir: joinLogPath(home, 'clash-traffic-logs'), source: 'home' }
  }

  const appData = normalizeLogDir(await deps.getAppDataDir().catch(() => ''))
  if (appData) {
    return { dir: joinLogPath(appData, 'traffic-logs'), source: 'appdata' }
  }

  return { dir: LEGACY_TRAFFIC_LOG_DIR, source: 'legacy' }
}

export function loadRecorderEnabled(
  storage?: Pick<Storage, 'getItem'>,
): boolean {
  const store =
    storage ??
    (typeof window !== 'undefined' && window.localStorage
      ? window.localStorage
      : undefined)
  if (!store) return true
  try {
    const raw = store.getItem(TRAFFIC_RECORDER_STORAGE_KEY)
    if (raw === 'false' || raw === '0') return false
    return true
  } catch {
    return true
  }
}

export function saveRecorderEnabled(
  enabled: boolean,
  storage?: Pick<Storage, 'setItem'>,
): void {
  const store =
    storage ??
    (typeof window !== 'undefined' && window.localStorage
      ? window.localStorage
      : undefined)
  if (!store) return
  try {
    store.setItem(TRAFFIC_RECORDER_STORAGE_KEY, enabled ? 'true' : 'false')
  } catch {
    // ignore storage quota errors
  }
}

export function isLoopbackOnly(c: ClassifiedConnection): boolean {
  const h = c.host.trim().toLowerCase()
  const ip = c.destinationIP.trim().toLowerCase()
  if (h === 'localhost' || h === '127.0.0.1' || h === '::1') return true
  if (!h && (ip === '127.0.0.1' || ip === '::1' || ip.startsWith('127.'))) {
    return true
  }
  return false
}

export interface VpnStateEvent {
  type: 'vpn_state'
  ts: string
  mode: string
  tun: boolean
  sysProxy: boolean
  groups: Record<string, string>
}

export function buildVpnStateEvent(opts: {
  ts: string
  mode: string
  tun: boolean
  sysProxy: boolean
  groups: Record<string, string>
}): VpnStateEvent {
  return {
    type: 'vpn_state',
    ts: opts.ts,
    mode: opts.mode,
    tun: opts.tun,
    sysProxy: opts.sysProxy,
    groups: opts.groups,
  }
}

export type ConnAuditStatus = 'closed' | 'active_30s' | 'active_large'

export interface ConnAuditEvent {
  type: 'conn'
  status: ConnAuditStatus
  ts: string
  id: string
  process: string
  processPath: string
  host: string
  ip: string
  port: string
  net: string
  groupId: string
  routeType: string
  rule: string
  rulePayload: string
  exitNode: string
  strategyGroup: string
  chains: string[]
  upload: number
  download: number
  totalBytes: number
  durationMs: number
  isFallback: boolean
  isAiRisk: boolean
  isLargeLongConn: boolean
}

export function buildConnAuditEvent(
  c: ClassifiedConnection,
  status: ConnAuditStatus,
  ts: string,
): ConnAuditEvent {
  return {
    type: 'conn',
    status,
    ts,
    id: c.id,
    process: c.process,
    processPath: c.processPath,
    host: c.host,
    ip: c.destinationIP,
    port: c.destinationPort,
    net: c.network,
    groupId: c.groupId,
    routeType: c.routeType,
    rule: c.rule,
    rulePayload: c.rulePayload,
    exitNode: c.exitNode,
    strategyGroup: c.strategyGroup,
    chains: c.chains,
    upload: c.upload,
    download: c.download,
    totalBytes: c.totalBytes,
    durationMs: c.durationMs,
    isFallback: c.isFallback,
    isAiRisk: c.isAiRisk,
    isLargeLongConn: c.isLargeLongConn,
  }
}

export interface AlertAuditEvent {
  type: 'alert'
  alertKind: 'ai_risk' | 'large_long'
  ts: string
  id: string
  process: string
  host: string
  ip: string
  port: string
  groupId: string
  routeType: string
  rule: string
  rulePayload: string
  exitNode: string
  strategyGroup: string
  chains: string[]
  totalBytes: number
  durationMs: number
}

export function buildAlertAuditEvent(
  c: ClassifiedConnection,
  alertKind: 'ai_risk' | 'large_long',
  ts: string,
): AlertAuditEvent {
  return {
    type: 'alert',
    alertKind,
    ts,
    id: c.id,
    process: c.process,
    host: c.host,
    ip: c.destinationIP,
    port: c.destinationPort,
    groupId: c.groupId,
    routeType: c.routeType,
    rule: c.rule,
    rulePayload: c.rulePayload,
    exitNode: c.exitNode,
    strategyGroup: c.strategyGroup,
    chains: c.chains,
    totalBytes: c.totalBytes,
    durationMs: c.durationMs,
  }
}
