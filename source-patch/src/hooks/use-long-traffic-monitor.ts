import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react'

import { useConnectionData } from '@/hooks/use-connection-data'
import { showNotice } from '@/services/notice-service'
import parseTraffic from '@/utils/parse-traffic'
import {
  classifyTrafficConnection,
  formatDuration,
} from '@/utils/traffic-lens'

export interface LongTrafficAlertRecord {
  id: string
  process: string
  targetAddr: string
  groupLabel: string
  strategyGroup: string
  exitNode: string
  totalBytes: number
  durationMs: number
  isFallback: boolean
  active: boolean
  triggeredAt: number
}

const MAX_ALERTS = 50
const TOAST_COOLDOWN_MS = 5 * 60 * 1000

type Listener = () => void

let alertsState: LongTrafficAlertRecord[] = []
const alertedConnIds = new Set<string>()
const toastCooldownByTarget = new Map<string, number>()
const listeners = new Set<Listener>()

const emit = () => {
  listeners.forEach((listener) => listener())
}

const subscribe = (listener: Listener) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

const getSnapshot = () => alertsState

const clearAllAlerts = () => {
  if (alertsState.length === 0) return
  alertsState = []
  emit()
}

const dismissSingleAlert = (id: string) => {
  const next = alertsState.filter((item) => item.id !== id)
  if (next.length === alertsState.length) return
  alertsState = next
  emit()
}

export const useLongTrafficAlerts = () => {
  const alerts = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
  const alertedIds = useMemo(
    () => new Set(alerts.map((item) => item.id)),
    [alerts],
  )
  const clearAlerts = useCallback(() => {
    clearAllAlerts()
  }, [])
  const dismissAlert = useCallback((id: string) => {
    dismissSingleAlert(id)
  }, [])

  return { alerts, alertedIds, clearAlerts, dismissAlert }
}

export const useLongTrafficMonitor = () => {
  const {
    response: { data: connData },
  } = useConnectionData({ enabled: true })

  useEffect(() => {
    const activeConnections = connData?.activeConnections ?? []
    const now = Date.now()
    const activeIds = new Set<string>()
    const nextById = new Map<string, LongTrafficAlertRecord>()
    for (const prev of alertsState) {
      nextById.set(prev.id, prev)
    }

    let changed = false

    for (const item of activeConnections) {
      const c = classifyTrafficConnection(item, true, now)
      activeIds.add(c.id)
      if (!c.isLargeLongConn) continue

      const existing = nextById.get(c.id)
      if (existing) {
        if (
          existing.totalBytes !== c.totalBytes ||
          !existing.active ||
          Math.abs(existing.durationMs - c.durationMs) >= 1000
        ) {
          nextById.set(c.id, {
            ...existing,
            totalBytes: c.totalBytes,
            durationMs: c.durationMs,
            exitNode: c.exitNode,
            strategyGroup: c.strategyGroup,
            active: true,
          })
          changed = true
        }
      } else {
        nextById.set(c.id, {
          id: c.id,
          process: c.process,
          targetAddr: c.targetAddr,
          groupLabel: c.groupLabel,
          strategyGroup: c.strategyGroup,
          exitNode: c.exitNode,
          totalBytes: c.totalBytes,
          durationMs: c.durationMs,
          isFallback: c.isFallback,
          active: true,
          triggeredAt: now,
        })
        changed = true
      }

      if (!alertedConnIds.has(c.id)) {
        alertedConnIds.add(c.id)
        const targetKey = `${c.process.toLowerCase()}|${c.targetAddr.toLowerCase()}`
        const lastToastAt = toastCooldownByTarget.get(targetKey) ?? 0
        if (now - lastToastAt >= TOAST_COOLDOWN_MS) {
          toastCooldownByTarget.set(targetKey, now)
          const routeLabel = c.strategyGroup || c.exitNode || '代理'
          const procLabel = c.process || '未知进程'
          const msg = `大流量长连接提醒：[${routeLabel}] ${procLabel} → ${c.targetAddr} 已持续 ${formatDuration(c.durationMs)}，流量 ${parseTraffic(c.totalBytes)}，建议到「透 视」检查分流`
          showNotice.warning(msg, 12000)
          try {
            if (
              typeof Notification !== 'undefined' &&
              Notification.permission === 'granted'
            ) {
              new Notification('Clash Verge 大流量长连接提醒', { body: msg })
            }
          } catch {
            // ignore system notification errors
          }
        }
      }
    }

    for (const [id, rec] of nextById.entries()) {
      if (rec.active && !activeIds.has(id)) {
        nextById.set(id, { ...rec, active: false })
        changed = true
      }
    }

    if (!changed) return

    alertsState = [...nextById.values()]
      .sort((a, b) => b.triggeredAt - a.triggeredAt)
      .slice(0, MAX_ALERTS)
    emit()
  }, [connData])
}
