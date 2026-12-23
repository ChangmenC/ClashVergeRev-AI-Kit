import { describe, expect, it } from 'vitest'

import {
  buildAlertAuditEvent,
  buildConnAuditEvent,
  buildVpnStateEvent,
  getLocalDateStamp,
  getTrafficLogFilePath,
  isLoopbackOnly,
  joinLogPath,
  LEGACY_TRAFFIC_LOG_DIR,
  loadCustomLogDir,
  loadRecorderEnabled,
  normalizeLogDir,
  resolveDefaultTrafficLogDir,
  saveCustomLogDir,
  saveRecorderEnabled,
  TRAFFIC_LOG_DIR,
} from './traffic-audit-log'
import { classifyTrafficConnection } from './traffic-lens'

const makeConn = (
  id: string,
  meta: Partial<IConnectionsItem['metadata']>,
  chains: string[],
  rule = 'Match',
): IConnectionsItem => ({
  id,
  metadata: {
    network: 'tcp',
    type: 'TUN',
    sourceIP: '198.18.0.1',
    destinationIP: '142.250.72.206',
    sourcePort: '50000',
    destinationPort: '443',
    host: '',
    process: 'claude.exe',
    processPath: 'C:\\tools\\claude.exe',
    ...meta,
  },
  upload: 1024,
  download: 2048,
  start: '2026-12-21T10:00:00.000Z',
  chains,
  rule,
  rulePayload: '',
})

describe('traffic-audit-log helpers', () => {
  it('formats local date stamps and daily JSONL file path', () => {
    const d = new Date(2026, 0, 5, 9, 30, 0)
    expect(getLocalDateStamp(d)).toBe('2026-01-05')
    expect(getTrafficLogFilePath(d)).toBe(
      `${TRAFFIC_LOG_DIR}\\traffic-2026-01-05.jsonl`,
    )
  })

  it('defaults recorder to enabled and persists toggle', () => {
    const store = new Map<string, string>()
    const mockStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v)
      },
    }
    expect(loadRecorderEnabled(mockStorage)).toBe(true)
    saveRecorderEnabled(false, mockStorage)
    expect(loadRecorderEnabled(mockStorage)).toBe(false)
    saveRecorderEnabled(true, mockStorage)
    expect(loadRecorderEnabled(mockStorage)).toBe(true)
  })

  it('identifies loopback-only connections accurately', () => {
    expect(
      isLoopbackOnly(
        classifyTrafficConnection(
          makeConn('1', { host: '', destinationIP: '127.0.0.1' }, ['DIRECT']),
          true,
        ),
      ),
    ).toBe(true)
    expect(
      isLoopbackOnly(
        classifyTrafficConnection(
          makeConn('2', { host: 'localhost', destinationIP: '' }, ['DIRECT']),
          true,
        ),
      ),
    ).toBe(true)
    expect(
      isLoopbackOnly(
        classifyTrafficConnection(
          makeConn('3', { host: 'api.anthropic.com', destinationIP: '1.2.3.4' }, ['US01-ATT', '🤖 AI 专用']),
          true,
        ),
      ),
    ).toBe(false)
  })

  it('builds structured vpn_state, conn, and alert events', () => {
    const vpn = buildVpnStateEvent({
      ts: '2026-12-21T10:00:00.000Z',
      mode: 'rule',
      tun: true,
      sysProxy: true,
      groups: { '🤖 AI 专用': 'US01-ATT', '🎯 漏网之鱼': '🤖 AI 专用' },
    })
    expect(vpn).toMatchObject({
      type: 'vpn_state',
      mode: 'rule',
      tun: true,
      sysProxy: true,
      groups: { '🤖 AI 专用': 'US01-ATT', '🎯 漏网之鱼': '🤖 AI 专用' },
    })

    const c = classifyTrafficConnection(
      makeConn('4', { host: 'api.anthropic.com' }, ['DIRECT'], 'GEOIP'),
      false,
    )
    const connEv = buildConnAuditEvent(c, 'closed', '2026-12-21T10:01:00.000Z')
    expect(connEv).toMatchObject({
      type: 'conn',
      status: 'closed',
      process: 'claude.exe',
      host: 'api.anthropic.com',
      groupId: 'claude',
      routeType: 'direct',
      totalBytes: 3072,
      isAiRisk: true,
    })

    const alertEv = buildAlertAuditEvent(c, 'ai_risk', '2026-12-21T10:00:05.000Z')
    expect(alertEv).toMatchObject({
      type: 'alert',
      alertKind: 'ai_risk',
      process: 'claude.exe',
      host: 'api.anthropic.com',
      routeType: 'direct',
    })
  })

  it('normalizes, joins, and formats custom log paths for Windows and POSIX', () => {
    expect(normalizeLogDir('  D:\\Logs\\Clash\\  ')).toBe('D:\\Logs\\Clash')
    expect(normalizeLogDir('D:\\')).toBe('D:\\')
    expect(normalizeLogDir('/var/log/clash/')).toBe('/var/log/clash')
    expect(normalizeLogDir('/')).toBe('/')
    expect(normalizeLogDir('   ')).toBe('')

    expect(joinLogPath('C:\\Users\\Alice\\clash-traffic-logs\\', 'traffic-2026-01-05.jsonl')).toBe(
      'C:\\Users\\Alice\\clash-traffic-logs\\traffic-2026-01-05.jsonl',
    )
    expect(joinLogPath('D:\\', 'traffic-2026-01-05.jsonl')).toBe(
      'D:\\traffic-2026-01-05.jsonl',
    )
    expect(joinLogPath('/home/alice/clash-traffic-logs', 'traffic-2026-01-05.jsonl')).toBe(
      '/home/alice/clash-traffic-logs/traffic-2026-01-05.jsonl',
    )

    const d = new Date(2026, 0, 5, 9, 30, 0)
    expect(getTrafficLogFilePath(d, 'E:\\my-logs\\')).toBe(
      'E:\\my-logs\\traffic-2026-01-05.jsonl',
    )
    expect(getTrafficLogFilePath(d, '/tmp/clash-logs/')).toBe(
      '/tmp/clash-logs/traffic-2026-01-05.jsonl',
    )
  })

  it('persists and clears custom log dir overrides', () => {
    const store = new Map<string, string>()
    const mockStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v)
      },
      removeItem: (k: string) => {
        store.delete(k)
      },
    }
    expect(loadCustomLogDir(mockStorage)).toBe('')
    saveCustomLogDir('E:\\AuditLogs\\', mockStorage)
    expect(loadCustomLogDir(mockStorage)).toBe('E:\\AuditLogs')
    saveCustomLogDir(null, mockStorage)
    expect(loadCustomLogDir(mockStorage)).toBe('')
    saveCustomLogDir('   ', mockStorage)
    expect(loadCustomLogDir(mockStorage)).toBe('')
  })

  it('resolves log dir in priority order: custom -> legacy -> home -> appdata', async () => {
    // 1. Custom dir wins over everything
    const rCustom = await resolveDefaultTrafficLogDir({
      getCustomDir: () => 'E:\\CustomLogs\\',
      pathExists: async () => true,
      getHomeDir: async () => 'C:\\Users\\Alice',
      getAppDataDir: async () => 'C:\\Users\\Alice\\AppData\\Roaming\\clash',
    })
    expect(rCustom).toEqual({ dir: 'E:\\CustomLogs', source: 'custom' })

    // 2. Existing legacy D: dir is preserved seamlessly
    const rLegacy = await resolveDefaultTrafficLogDir({
      getCustomDir: () => '',
      pathExists: async (p) => p === LEGACY_TRAFFIC_LOG_DIR,
      getHomeDir: async () => 'C:\\Users\\Alice',
      getAppDataDir: async () => 'C:\\Users\\Alice\\AppData\\Roaming\\clash',
    })
    expect(rLegacy).toEqual({ dir: LEGACY_TRAFFIC_LOG_DIR, source: 'legacy' })

    // 3. Missing legacy dir falls back to <home>\clash-traffic-logs
    const rHome = await resolveDefaultTrafficLogDir({
      getCustomDir: () => '',
      pathExists: async () => false,
      getHomeDir: async () => 'C:\\Users\\Alice\\',
      getAppDataDir: async () => 'C:\\Users\\Alice\\AppData\\Roaming\\clash',
    })
    expect(rHome).toEqual({
      dir: 'C:\\Users\\Alice\\clash-traffic-logs',
      source: 'home',
    })

    // 4. Failing homeDir falls back to <appData>\traffic-logs
    const rAppData = await resolveDefaultTrafficLogDir({
      getCustomDir: () => '',
      pathExists: async () => false,
      getHomeDir: async () => {
        throw new Error('no home')
      },
      getAppDataDir: async () => 'C:\\Users\\Alice\\AppData\\Roaming\\clash\\',
    })
    expect(rAppData).toEqual({
      dir: 'C:\\Users\\Alice\\AppData\\Roaming\\clash\\traffic-logs',
      source: 'appdata',
    })
  })
})
