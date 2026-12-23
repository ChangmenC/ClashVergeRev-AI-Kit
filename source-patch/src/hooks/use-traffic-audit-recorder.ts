import { appDataDir, homeDir } from '@tauri-apps/api/path'
import { exists, mkdir, writeFile } from '@tauri-apps/plugin-fs'
import { useCallback, useEffect, useSyncExternalStore } from 'react'

import { useConnectionData } from '@/hooks/use-connection-data'
import { useVerge } from '@/hooks/use-verge'
import {
  useClashConfigData,
  useProxiesData,
} from '@/providers/app-data-context'
import {
  buildAlertAuditEvent,
  buildConnAuditEvent,
  buildVpnStateEvent,
  getTrafficLogFilePath,
  isLoopbackOnly,
  joinLogPath,
  loadCustomLogDir,
  loadRecorderEnabled,
  normalizeLogDir,
  resolveDefaultTrafficLogDir,
  saveCustomLogDir,
  saveRecorderEnabled,
  TRAFFIC_LOG_DIR,
  type TrafficLogDirSource,
} from '@/utils/traffic-audit-log'
import {
  classifyTrafficConnection,
  type ClassifiedConnection,
} from '@/utils/traffic-lens'

const FLUSH_INTERVAL_MS = 5_000
const FLUSH_BATCH_SIZE = 50
const MAX_PENDING_LINES = 2_000
const HEARTBEAT_MS = 15 * 60 * 1_000
const MILESTONE_BYTES = 100 * 1024 * 1024

const PRIORITY_GROUPS = [
  '🤖 AI 专用',
  '🎬 流媒体',
  '🌐 通用代理',
  '📥 海外下载',
  '🎯 漏网之鱼',
]

export interface TrafficAuditStatus {
  enabled: boolean
  recordedCount: number
  pendingCount: number
  logDir: string
  logDirSource: TrafficLogDirSource
  isCustomLogDir: boolean
  todayFilePath: string
  lastFlushAt: number
  lastError: string
}

interface TrackedConn {
  conn: ClassifiedConnection
  logged30s: boolean
  lastLoggedMilestoneMB: number
  loggedAiRisk: boolean
  loggedLargeAlert: boolean
}

type Listener = () => void

const initialCustomDir = loadCustomLogDir()
let activeLogDir = initialCustomDir || TRAFFIC_LOG_DIR
let activeLogDirSource: TrafficLogDirSource = initialCustomDir
  ? 'custom'
  : 'legacy'
let dirResolved = Boolean(initialCustomDir)
let dirResolvePromise: Promise<string> | null = null

let state: TrafficAuditStatus = {
  enabled: loadRecorderEnabled(),
  recordedCount: 0,
  pendingCount: 0,
  logDir: activeLogDir,
  logDirSource: activeLogDirSource,
  isCustomLogDir: Boolean(initialCustomDir),
  todayFilePath: getTrafficLogFilePath(new Date(), activeLogDir),
  lastFlushAt: 0,
  lastError: '',
}

let pendingLines: string[] = []
let dirEnsured = false
let flushing = false
let lastStateSig = ''
let lastStateLoggedAt = 0
const trackedActive = new Map<string, TrackedConn>()
const listeners = new Set<Listener>()
const textEncoder = new TextEncoder()

const emit = () => {
  listeners.forEach((listener) => listener())
}

const updateState = (patch: Partial<TrafficAuditStatus>) => {
  state = { ...state, ...patch }
  emit()
}

const subscribe = (listener: Listener) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

const getSnapshot = () => state

async function ensureActiveLogDir(): Promise<string> {
  if (dirResolved) return activeLogDir
  if (dirResolvePromise) return dirResolvePromise

  dirResolvePromise = resolveDefaultTrafficLogDir({
    getCustomDir: loadCustomLogDir,
    pathExists: (p) => exists(p),
    getHomeDir: () => homeDir(),
    getAppDataDir: () => appDataDir(),
  })
    .then((resolved) => {
      activeLogDir = resolved.dir
      activeLogDirSource = resolved.source
      dirResolved = true
      updateState({
        logDir: activeLogDir,
        logDirSource: activeLogDirSource,
        isCustomLogDir: activeLogDirSource === 'custom',
        todayFilePath: getTrafficLogFilePath(new Date(), activeLogDir),
      })
      return activeLogDir
    })
    .finally(() => {
      dirResolvePromise = null
    })

  return dirResolvePromise
}

function enqueueLine(payload: unknown) {
  pendingLines.push(JSON.stringify(payload))
  if (pendingLines.length > MAX_PENDING_LINES) {
    pendingLines = pendingLines.slice(pendingLines.length - MAX_PENDING_LINES)
  }
  updateState({
    pendingCount: pendingLines.length,
    todayFilePath: getTrafficLogFilePath(new Date(), activeLogDir),
  })
}

async function flushPendingLines(): Promise<void> {
  if (flushing || pendingLines.length === 0) return
  flushing = true
  const batch = pendingLines.slice()
  pendingLines = []
  const dir = await ensureActiveLogDir()
  const filePath = getTrafficLogFilePath(new Date(), dir)

  try {
    if (!dirEnsured) {
      await mkdir(dir, { recursive: true })
      dirEnsured = true
    }
    const chunk = batch.join('\n') + '\n'
    await writeFile(filePath, textEncoder.encode(chunk), {
      append: true,
      create: true,
    })
    updateState({
      recordedCount: state.recordedCount + batch.length,
      pendingCount: pendingLines.length,
      logDir: dir,
      logDirSource: activeLogDirSource,
      isCustomLogDir: activeLogDirSource === 'custom',
      todayFilePath: filePath,
      lastFlushAt: Date.now(),
      lastError: '',
    })
  } catch (err) {
    if (!state.isCustomLogDir) {
      try {
        const appData = normalizeLogDir(await appDataDir())
        const fallbackDir = appData ? joinLogPath(appData, 'traffic-logs') : ''
        if (fallbackDir && fallbackDir !== dir) {
          const fallbackFilePath = getTrafficLogFilePath(
            new Date(),
            fallbackDir,
          )
          await mkdir(fallbackDir, { recursive: true })
          const chunk = batch.join('\n') + '\n'
          await writeFile(fallbackFilePath, textEncoder.encode(chunk), {
            append: true,
            create: true,
          })
          activeLogDir = fallbackDir
          activeLogDirSource = 'appdata'
          dirEnsured = true
          updateState({
            recordedCount: state.recordedCount + batch.length,
            pendingCount: pendingLines.length,
            logDir: fallbackDir,
            logDirSource: 'appdata',
            isCustomLogDir: false,
            todayFilePath: fallbackFilePath,
            lastFlushAt: Date.now(),
            lastError: '',
          })
          return
        }
      } catch {
        // fall through to report error below
      }
    }
    // Re-queue failed batch (capped) so transient disk issues don't drop data
    pendingLines = [...batch, ...pendingLines].slice(-MAX_PENDING_LINES)
    updateState({
      pendingCount: pendingLines.length,
      todayFilePath: filePath,
      lastError: err instanceof Error ? err.message : String(err),
    })
  } finally {
    flushing = false
  }
}

function setRecorderEnabledImpl(next: boolean) {
  saveRecorderEnabled(next)
  if (!next) {
    void flushPendingLines()
  }
  updateState({
    enabled: next,
    todayFilePath: getTrafficLogFilePath(new Date(), activeLogDir),
  })
}

async function setCustomLogDirImpl(nextDir: string): Promise<string> {
  const clean = normalizeLogDir(nextDir)
  if (!clean) {
    return resetLogDirImpl()
  }
  await flushPendingLines().catch(() => {})
  saveCustomLogDir(clean)
  activeLogDir = clean
  activeLogDirSource = 'custom'
  dirResolved = true
  dirEnsured = false
  updateState({
    logDir: activeLogDir,
    logDirSource: 'custom',
    isCustomLogDir: true,
    todayFilePath: getTrafficLogFilePath(new Date(), activeLogDir),
    lastError: '',
  })
  return activeLogDir
}

async function resetLogDirImpl(): Promise<string> {
  await flushPendingLines().catch(() => {})
  saveCustomLogDir(null)
  dirResolved = false
  dirEnsured = false
  const resolved = await ensureActiveLogDir()
  updateState({ lastError: '' })
  return resolved
}

export const useTrafficAuditStatus = () => {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
  const setRecorderEnabled = useCallback((next: boolean) => {
    setRecorderEnabledImpl(next)
  }, [])
  const flushNow = useCallback(async () => {
    await flushPendingLines()
  }, [])
  const setCustomLogDir = useCallback(async (dir: string) => {
    return setCustomLogDirImpl(dir)
  }, [])
  const resetLogDir = useCallback(async () => {
    return resetLogDirImpl()
  }, [])

  return {
    ...snapshot,
    setRecorderEnabled,
    flushNow,
    setCustomLogDir,
    resetLogDir,
  }
}

export const useTrafficAuditRecorder = () => {
  const status = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
  const enabled = status.enabled
  const {
    response: { data: connData },
  } = useConnectionData({ enabled })
  const { clashConfig } = useClashConfigData()
  const { proxyView } = useProxiesData(enabled)
  const { verge } = useVerge()

  // Resolve default log directory immediately on mount & flush periodically
  useEffect(() => {
    void ensureActiveLogDir()
    const timer = window.setInterval(() => {
      if (pendingLines.length > 0) {
        void flushPendingLines()
      }
    }, FLUSH_INTERVAL_MS)

    const onBeforeUnload = () => {
      void flushPendingLines()
    }
    window.addEventListener('beforeunload', onBeforeUnload)

    return () => {
      window.clearInterval(timer)
      window.removeEventListener('beforeunload', onBeforeUnload)
    }
  }, [])

  // VPN state & strategy group selection tracking
  useEffect(() => {
    if (!enabled) return
    const now = Date.now()
    const groups: Record<string, string> = {}
    const rawGroups = proxyView?.groups ?? []
    for (const name of PRIORITY_GROUPS) {
      const hit = rawGroups.find((g) => g.name === name)
      if (hit?.now) groups[name] = hit.now
    }
    for (const g of rawGroups) {
      if (g.name && g.now && !(g.name in groups) && /selector/i.test(g.type)) {
        groups[g.name] = g.now
      }
    }

    const mode = String(clashConfig?.mode ?? 'rule').toLowerCase()
    const tun = Boolean(verge?.enable_tun_mode)
    const sysProxy = Boolean(verge?.enable_system_proxy)
    const sig = JSON.stringify({ mode, tun, sysProxy, groups })

    if (sig !== lastStateSig || now - lastStateLoggedAt >= HEARTBEAT_MS) {
      lastStateSig = sig
      lastStateLoggedAt = now
      enqueueLine(
        buildVpnStateEvent({
          ts: new Date(now).toISOString(),
          mode,
          tun,
          sysProxy,
          groups,
        }),
      )
    }
  }, [enabled, clashConfig, proxyView, verge])

  // Connection lifecycle tracking (active 30s, 100MB milestones, alerts, final closed record)
  useEffect(() => {
    if (!enabled) return
    const activeList = connData?.activeConnections ?? []
    const now = Date.now()
    const nowIso = new Date(now).toISOString()
    const seenIds = new Set<string>()

    for (const item of activeList) {
      const c = classifyTrafficConnection(item, true, now)
      if (isLoopbackOnly(c) && !c.isAiRisk) continue
      seenIds.add(c.id)

      let entry = trackedActive.get(c.id)
      if (!entry) {
        entry = {
          conn: c,
          logged30s: false,
          lastLoggedMilestoneMB: 0,
          loggedAiRisk: false,
          loggedLargeAlert: false,
        }
        trackedActive.set(c.id, entry)
      } else {
        entry.conn = c
      }

      if (c.isAiRisk && !entry.loggedAiRisk) {
        entry.loggedAiRisk = true
        enqueueLine(buildAlertAuditEvent(c, 'ai_risk', nowIso))
      }
      if (c.isLargeLongConn && !entry.loggedLargeAlert) {
        entry.loggedLargeAlert = true
        enqueueLine(buildAlertAuditEvent(c, 'large_long', nowIso))
      }
      if (c.durationMs >= 30_000 && !entry.logged30s) {
        entry.logged30s = true
        enqueueLine(buildConnAuditEvent(c, 'active_30s', nowIso))
      }
      const milestone = Math.floor(c.totalBytes / MILESTONE_BYTES)
      if (milestone > entry.lastLoggedMilestoneMB) {
        entry.lastLoggedMilestoneMB = milestone
        enqueueLine(buildConnAuditEvent(c, 'active_large', nowIso))
      }
    }

    for (const [id, entry] of trackedActive.entries()) {
      if (seenIds.has(id)) continue
      const c = entry.conn
      const startMs = c.start ? Date.parse(c.start) : Number.NaN
      const finalDurationMs = Number.isFinite(startMs)
        ? Math.max(c.durationMs, Math.max(0, now - startMs))
        : c.durationMs
      enqueueLine(
        buildConnAuditEvent(
          { ...c, active: false, durationMs: finalDurationMs },
          'closed',
          nowIso,
        ),
      )
      trackedActive.delete(id)
    }

    if (pendingLines.length >= FLUSH_BATCH_SIZE) {
      void flushPendingLines()
    }
  }, [enabled, connData])
}
