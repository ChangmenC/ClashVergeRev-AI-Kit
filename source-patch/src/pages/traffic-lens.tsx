import {
  AddRounded,
  DeleteOutlineRounded,
  FolderOpenRounded,
  PauseRounded,
  PlayArrowRounded,
  TuneRounded,
} from '@mui/icons-material'
import {
  Alert,
  alpha,
  Box,
  Button,
  ButtonGroup,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  ListSubheader,
  MenuItem,
  Paper,
  Select,
  Stack,
  Switch,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tabs,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material'
import { writeText } from '@tauri-apps/plugin-clipboard-manager'
import { open as openDialog } from '@tauri-apps/plugin-dialog'
import { useLockFn } from 'ahooks'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { closeConnection } from 'tauri-plugin-mihomo-api'

import { BaseEmpty, BasePage } from '@/components/base'
import { useConnectionData } from '@/hooks/use-connection-data'
import { useLongTrafficAlerts } from '@/hooks/use-long-traffic-monitor'
import { useTrafficAuditStatus } from '@/hooks/use-traffic-audit-recorder'
import { useVisibility } from '@/hooks/use-visibility'
import {
  useAppRefreshers,
  useClashConfigData,
  useProxiesData,
} from '@/providers/app-data-context'
import {
  patchClashMode,
  readProfileFile,
  saveProfileFile,
  switchProxyNode,
} from '@/services/cmds'
import { showNotice } from '@/services/notice-service'
import parseTraffic from '@/utils/parse-traffic'
import {
  classifyTrafficConnection,
  DEFAULT_FAILOVER_CONFIG,
  DEFAULT_PROCESS_SWITCHES,
  DEFAULT_TRAFFIC_LENS_FILTERS,
  extractRootDomain,
  formatDuration,
  loadTrafficLensFilters,
  matchesProcessName,
  matchesRule,
  mergeProcessSwitches,
  parseFailoverConfig,
  parseProcessSwitches,
  parseTrafficLensRules,
  PRESET_GROUPS,
  removeTrafficLensRule,
  saveFailoverConfigToScript,
  saveProcessSwitchesToScript,
  saveTrafficLensFilters,
  upsertTrafficLensRule,
  type ClassifiedConnection,
  type ProcessProxySwitch,
  type TrafficIssueFilter,
  type TrafficLensFailoverConfig,
  type TrafficRouteType,
  type TrafficRuleMatchType,
} from '@/utils/traffic-lens'

const AI_GROUP_IDS = new Set(['antigravity', 'claude', 'codex'])

const PREFERRED_STRATEGY_GROUPS = [
  '🤖 AI 专用',
  '🎬 流媒体',
  '📥 海外下载',
  '🌐 通用代理',
  '🎯 漏网之鱼',
]

const DEFAULT_PROC_SET = new Set(
  DEFAULT_PROCESS_SWITCHES.map((s) => s.process.toLowerCase()),
)

type RouteFilter = 'all' | TrafficRouteType
type ScopeFilter = 'all' | 'active'
type ViewTab = 'connections' | 'processes'

interface QuickRuleCtx {
  host: string
  destinationIP: string
  process: string
  label: string
}

const TrafficLensPage = () => {
  const pageVisible = useVisibility()
  const initialFilters = useMemo(() => loadTrafficLensFilters(), [])
  const [viewTab, setViewTab] = useState<ViewTab>(initialFilters.viewTab)
  const [paused, setPaused] = useState(false)
  const [selectedGroup, setSelectedGroup] = useState<string>(
    initialFilters.selectedGroup,
  )
  const [routeFilter, setRouteFilter] = useState<RouteFilter>(
    initialFilters.routeFilter,
  )
  const [scopeFilter, setScopeFilter] = useState<ScopeFilter>(
    initialFilters.scopeFilter,
  )
  const [issueFilter, setIssueFilter] = useState<TrafficIssueFilter>(
    initialFilters.issueFilter,
  )
  const [search, setSearch] = useState(initialFilters.search)

  useEffect(() => {
    saveTrafficLensFilters({
      viewTab,
      selectedGroup,
      routeFilter,
      scopeFilter,
      issueFilter,
      search,
    })
  }, [viewTab, selectedGroup, routeFilter, scopeFilter, issueFilter, search])

  const hasActiveFilters =
    selectedGroup !== 'all' ||
    routeFilter !== 'all' ||
    scopeFilter !== 'all' ||
    issueFilter !== 'all' ||
    search.trim().length > 0

  const resetFilters = () => {
    setSelectedGroup(DEFAULT_TRAFFIC_LENS_FILTERS.selectedGroup)
    setRouteFilter(DEFAULT_TRAFFIC_LENS_FILTERS.routeFilter)
    setScopeFilter(DEFAULT_TRAFFIC_LENS_FILTERS.scopeFilter)
    setIssueFilter(DEFAULT_TRAFFIC_LENS_FILTERS.issueFilter)
    setSearch(DEFAULT_TRAFFIC_LENS_FILTERS.search)
  }

  const [customRules, setCustomRules] = useState<string[]>([])
  const [savedSwitches, setSavedSwitches] = useState<ProcessProxySwitch[]>([])
  const [failoverConfig, setFailoverConfig] =
    useState<TrafficLensFailoverConfig>(DEFAULT_FAILOVER_CONFIG)
  const [highlightedProcess, setHighlightedProcess] = useState<string>('')
  const [newProcessName, setNewProcessName] = useState('')
  const [newProcessLabel, setNewProcessLabel] = useState('')

  const [rulesDialogOpen, setRulesDialogOpen] = useState(false)
  const [quickDialogOpen, setQuickDialogOpen] = useState(false)
  const [quickCtx, setQuickCtx] = useState<QuickRuleCtx | null>(null)
  const [qMatchType, setQMatchType] =
    useState<TrafficRuleMatchType>('DOMAIN-SUFFIX')
  const [qValue, setQValue] = useState('')
  const [qPolicy, setQPolicy] = useState('DIRECT')
  const [savingRule, setSavingRule] = useState(false)

  const {
    response: { data: connData },
    clearClosedConnections,
  } = useConnectionData({ enabled: pageVisible && !paused })
  const { alerts: largeLongAlerts, alertedIds, clearAlerts } =
    useLongTrafficAlerts()
  const auditStatus = useTrafficAuditStatus()
  const { proxyView } = useProxiesData(pageVisible)
  const { clashConfig } = useClashConfigData()
  const { refreshProxy, refreshClashConfig } = useAppRefreshers()

  const loadScriptData = useCallback(async () => {
    try {
      const content = await readProfileFile('Script')
      setCustomRules(parseTrafficLensRules(content))
      setSavedSwitches(parseProcessSwitches(content))
      setFailoverConfig(parseFailoverConfig(content))
    } catch {
      // ignore if Script profile isn't available yet
    }
  }, [])

  useEffect(() => {
    if (pageVisible) {
      void loadScriptData()
    }
  }, [pageVisible, loadScriptData])

  const processSwitches = useMemo(
    () => mergeProcessSwitches(savedSwitches),
    [savedSwitches],
  )

  const enabledProcessCount = useMemo(
    () => processSwitches.filter((sw) => sw.enabled).length,
    [processSwitches],
  )

  const allClassified = useMemo<ClassifiedConnection[]>(() => {
    const activeList = (connData?.activeConnections ?? []).map((item) =>
      classifyTrafficConnection(item, true),
    )
    const closedList = [...(connData?.closedConnections ?? [])]
      .reverse()
      .map((item) => classifyTrafficConnection(item, false))
    return [...activeList, ...closedList]
  }, [connData])

  const liveProcessCounts = useMemo(() => {
    const map = new Map<string, number>()
    for (const c of allClassified) {
      if (!c.active || !c.process) continue
      const key = c.process.toLowerCase()
      map.set(key, (map.get(key) ?? 0) + 1)
    }
    return map
  }, [allClassified])

  const detectedExtraProcesses = useMemo(() => {
    const known = new Set(processSwitches.map((s) => s.process.toLowerCase()))
    const found: string[] = []
    const seen = new Set<string>()
    for (const c of allClassified) {
      if (!c.process) continue
      const lower = c.process.toLowerCase()
      if (!known.has(lower) && !seen.has(lower)) {
        seen.add(lower)
        found.push(c.process)
      }
    }
    return found.slice(0, 12)
  }, [allClassified, processSwitches])

  const summary = useMemo(() => {
    const byGroup: Record<
      string,
      {
        total: number
        active: number
        proxy: number
        direct: number
        reject: number
        aiRisk: number
      }
    > = {}
    for (const g of PRESET_GROUPS) {
      byGroup[g.id] = {
        total: 0,
        active: 0,
        proxy: 0,
        direct: 0,
        reject: 0,
        aiRisk: 0,
      }
    }
    let activeCount = 0
    let proxyCount = 0
    let directCount = 0
    let rejectCount = 0
    let matchCount = 0
    let aiRiskCount = 0

    for (const c of allClassified) {
      const bucket = byGroup[c.groupId] ?? byGroup.other
      bucket.total += 1
      if (c.active) {
        bucket.active += 1
        activeCount += 1
      }
      if (c.isFallback) {
        matchCount += 1
      }
      if (c.isAiRisk) {
        bucket.aiRisk += 1
        aiRiskCount += 1
      }
      if (c.routeType === 'direct') {
        bucket.direct += 1
        directCount += 1
      } else if (c.routeType === 'reject') {
        bucket.reject += 1
        rejectCount += 1
      } else {
        bucket.proxy += 1
        proxyCount += 1
      }
    }

    return {
      byGroup,
      total: allClassified.length,
      activeCount,
      proxyCount,
      directCount,
      rejectCount,
      matchCount,
      aiRiskCount,
    }
  }, [allClassified])

  const largeLongCount = useMemo(() => {
    let count = 0
    for (const c of allClassified) {
      if (c.isLargeLongConn || alertedIds.has(c.id)) count += 1
    }
    return count || largeLongAlerts.length
  }, [allClassified, alertedIds, largeLongAlerts.length])

  const filteredConnections = useMemo(() => {
    const q = search.trim().toLowerCase()
    return allClassified
      .filter((c) => {
        if (scopeFilter === 'active' && !c.active) return false
        if (issueFilter === 'match' && !c.isFallback) return false
        if (issueFilter === 'ai_risk' && !c.isAiRisk) return false
        if (
          issueFilter === 'large_long' &&
          !c.isLargeLongConn &&
          !alertedIds.has(c.id)
        ) {
          return false
        }
        if (selectedGroup !== 'all' && c.groupId !== selectedGroup) return false
        if (routeFilter !== 'all' && c.routeType !== routeFilter) return false
        if (q) {
          const hay = [
            c.groupLabel,
            c.process,
            c.host,
            c.destinationIP,
            c.destinationPort,
            c.exitNode,
            c.strategyGroup,
            c.rule,
            c.rulePayload,
          ]
            .join(' ')
            .toLowerCase()
          if (!hay.includes(q)) return false
        }
        return true
      })
      .slice(0, 200)
  }, [
    allClassified,
    scopeFilter,
    issueFilter,
    alertedIds,
    selectedGroup,
    routeFilter,
    search,
  ])

  const selectorGroups = useMemo(() => {
    const groups = proxyView?.groups ?? []
    const preferred = PREFERRED_STRATEGY_GROUPS.map((name) =>
      groups.find((g) => g.name === name),
    ).filter((g): g is NonNullable<typeof g> => Boolean(g))
    if (preferred.length > 0) return preferred
    return groups.filter((g) => /selector/i.test(g.type)).slice(0, 4)
  }, [proxyView])

  const strategyGroupNames = useMemo(() => {
    const groupNames = (proxyView?.groups ?? []).map((g) => g.name)
    return [
      ...new Set([
        ...PREFERRED_STRATEGY_GROUPS.filter((n) => groupNames.includes(n)),
        ...groupNames,
      ]),
    ]
  }, [proxyView])

  const allNodeNames = useMemo(() => {
    const excluded = new Set([
      'DIRECT',
      'REJECT',
      'REJECT-DROP',
      'COMPATIBLE',
      'PASS',
      'GLOBAL',
      ...strategyGroupNames,
    ])
    const records = proxyView?.records ?? {}
    const names = Object.values(records)
      .map((r) => r.name)
      .filter((n) => n && !excluded.has(n))
    return [...new Set(names)]
  }, [proxyView, strategyGroupNames])

  const availablePolicies = useMemo(
    () => [...new Set(['DIRECT', ...strategyGroupNames, ...allNodeNames, 'REJECT'])],
    [strategyGroupNames, allNodeNames],
  )

  const resolveQuickPolicy = useCallback(
    (preferred: string) => {
      if (preferred === 'DIRECT' || preferred === 'REJECT') return preferred
      if (availablePolicies.includes(preferred)) return preferred
      return (
        availablePolicies.find((p) => p !== 'DIRECT' && p !== 'REJECT') ??
        'DIRECT'
      )
    },
    [availablePolicies],
  )

  const handleModeChange = useLockFn(
    async (mode: 'rule' | 'global' | 'direct') => {
      try {
        await patchClashMode(mode)
        await refreshClashConfig()
        showNotice.success(`已切换为 ${mode.toUpperCase()} 模式`)
      } catch (err) {
        showNotice.error(err instanceof Error ? err.message : String(err))
      }
    },
  )

  const handleSwitchGroup = useLockFn(
    async (groupName: string, proxyName: string) => {
      try {
        await switchProxyNode(groupName, proxyName, false)
        await refreshProxy()
        showNotice.success(`${groupName} → ${proxyName}`)
      } catch (err) {
        showNotice.error(err instanceof Error ? err.message : String(err))
      }
    },
  )

  const persistFailoverConfig = useLockFn(async (nextEnabled: boolean) => {
    setSavingRule(true)
    try {
      const content = await readProfileFile('Script')
      const nextContent = saveFailoverConfigToScript(content, {
        nonAiAutoFailover: nextEnabled,
      })
      const ok = await saveProfileFile('Script', nextContent)
      if (!ok) throw new Error('保存全局扩展脚本失败')
      setFailoverConfig({ nonAiAutoFailover: nextEnabled })
      await refreshProxy()
      showNotice.success(
        nextEnabled
          ? '已开启非 AI 自动容灾（通用代理/流媒体/海外下载断连自动切备；🤖 AI 专用始终手动锁死）'
          : '已关闭非 AI 自动容灾（所有分组恢复纯手动固定选节点）',
      )
    } catch (err) {
      showNotice.error(err instanceof Error ? err.message : String(err))
    } finally {
      setSavingRule(false)
    }
  })

  const closeMatchingActive = useCallback(
    async (matcher: (item: IConnectionsItem) => boolean) => {
      const activeList = connData?.activeConnections ?? []
      let closed = 0
      for (const item of activeList) {
        if (matcher(item)) {
          try {
            await closeConnection(item.id)
            closed += 1
          } catch {
            // ignore already-closed connection
          }
        }
      }
      return closed
    },
    [connData],
  )

  const applyRule = useLockFn(
    async (matchType: TrafficRuleMatchType, value: string, policy: string) => {
      setSavingRule(true)
      try {
        const content = await readProfileFile('Script')
        const { nextContent, rule, rules } = upsertTrafficLensRule(
          content,
          matchType,
          value,
          policy,
        )
        const ok = await saveProfileFile('Script', nextContent)
        if (!ok) throw new Error('保存全局扩展脚本失败')
        setCustomRules(rules)
        const closed = await closeMatchingActive((item) => matchesRule(item, rule))
        showNotice.success(
          closed > 0
            ? `已生效：${rule}（已断开 ${closed} 条旧连接）`
            : `已生效：${rule}`,
        )
        return true
      } catch (err) {
        showNotice.error(err instanceof Error ? err.message : String(err))
        return false
      } finally {
        setSavingRule(false)
      }
    },
  )

  const handleDeleteRule = useLockFn(async (index: number) => {
    setSavingRule(true)
    try {
      const content = await readProfileFile('Script')
      const { nextContent, removed, rules } = removeTrafficLensRule(
        content,
        index,
      )
      const ok = await saveProfileFile('Script', nextContent)
      if (!ok) throw new Error('保存全局扩展脚本失败')
      setCustomRules(rules)
      if (removed) {
        await closeMatchingActive((item) => matchesRule(item, removed))
      }
      showNotice.success(removed ? `已删除规则：${removed}` : '已删除规则')
    } catch (err) {
      showNotice.error(err instanceof Error ? err.message : String(err))
    } finally {
      setSavingRule(false)
    }
  })

  const persistSwitches = useLockFn(
    async (
      nextList: ProcessProxySwitch[],
      changedProcess?: string,
      closeConnections?: boolean,
      noticeText?: string,
    ) => {
      setSavingRule(true)
      try {
        const content = await readProfileFile('Script')
        const nextContent = saveProcessSwitchesToScript(content, nextList)
        const ok = await saveProfileFile('Script', nextContent)
        if (!ok) throw new Error('保存全局扩展脚本失败')
        setSavedSwitches(nextList)
        let closed = 0
        if (closeConnections && changedProcess) {
          closed = await closeMatchingActive((item) =>
            matchesProcessName(item, changedProcess),
          )
        }
        if (noticeText) {
          showNotice.success(
            closed > 0 ? `${noticeText}（已断开 ${closed} 条旧连接）` : noticeText,
          )
        }
      } catch (err) {
        showNotice.error(err instanceof Error ? err.message : String(err))
      } finally {
        setSavingRule(false)
      }
    },
  )

  const updateProcessSwitch = (
    procName: string,
    patch: Partial<ProcessProxySwitch>,
  ) => {
    const lower = procName.toLowerCase()
    const target = processSwitches.find((s) => s.process.toLowerCase() === lower)
    if (!target) return
    const nextItem: ProcessProxySwitch = { ...target, ...patch }
    const nextList = processSwitches.map((s) =>
      s.process.toLowerCase() === lower ? nextItem : s,
    )
    const shouldClose =
      patch.enabled !== undefined ||
      ((patch.policy !== undefined || patch.bypassCN !== undefined) &&
        nextItem.enabled)
    const msg =
      patch.enabled === true
        ? `已开启 ${nextItem.process} → ${nextItem.policy}`
        : patch.enabled === false
          ? `已关闭 ${nextItem.process} 专属开关（回到默认规则）`
          : `已更新 ${nextItem.process} → ${nextItem.policy}${nextItem.bypassCN ? ' (国内直连)' : ' (全部锁死)'}`
    void persistSwitches(nextList, nextItem.process, shouldClose, msg)
  }

  const addCustomProcess = (rawName: string, rawLabel = '') => {
    const proc = rawName.trim()
    if (!proc) return
    const lower = proc.toLowerCase()
    const exists = processSwitches.find((s) => s.process.toLowerCase() === lower)
    if (exists) {
      setHighlightedProcess(lower)
      setViewTab('processes')
      return
    }
    const isAiProcess = /antigravity|language_server|claude|codex|cursor|windsurf|gemini|copilot/i.test(
      proc,
    )
    const defaultPolicy = resolveQuickPolicy('🤖 AI 专用')
    const nextList: ProcessProxySwitch[] = [
      ...processSwitches,
      {
        process: proc,
        label: rawLabel.trim() || undefined,
        enabled: false,
        policy: defaultPolicy,
        bypassCN: !isAiProcess,
      },
    ]
    setNewProcessName('')
    setNewProcessLabel('')
    setHighlightedProcess(lower)
    setViewTab('processes')
    void persistSwitches(nextList, proc, false, `已添加进程 ${proc}（默认关闭）`)
  }

  const removeCustomProcess = (procName: string) => {
    const lower = procName.toLowerCase()
    const target = processSwitches.find((s) => s.process.toLowerCase() === lower)
    const nextList = processSwitches.filter(
      (s) => s.process.toLowerCase() !== lower,
    )
    void persistSwitches(
      nextList,
      procName,
      Boolean(target?.enabled),
      `已移除进程 ${procName}`,
    )
  }

  const openQuickDialog = (conn: ClassifiedConnection) => {
    const ctx: QuickRuleCtx = {
      host: conn.host,
      destinationIP: conn.destinationIP,
      process: conn.process,
      label: conn.groupLabel,
    }
    setQuickCtx(ctx)
    if (ctx.host) {
      setQMatchType('DOMAIN-SUFFIX')
      setQValue(extractRootDomain(ctx.host) || ctx.host)
    } else if (ctx.destinationIP) {
      setQMatchType('IP-CIDR')
      setQValue(ctx.destinationIP)
    } else {
      setQMatchType('PROCESS-NAME')
      setQValue(ctx.process)
    }
    setQPolicy('DIRECT')
    setQuickDialogOpen(true)
  }

  const openManualAddDialog = () => {
    setRulesDialogOpen(false)
    setQuickCtx(null)
    setQMatchType('DOMAIN-SUFFIX')
    setQValue('')
    setQPolicy('DIRECT')
    setQuickDialogOpen(true)
  }

  const renderPolicyMenuItems = (currentValue: string) => {
    const items: React.ReactNode[] = [
      <MenuItem key="DIRECT" value="DIRECT" sx={{ fontSize: 12 }}>
        DIRECT（直连，不走代理）
      </MenuItem>,
      <MenuItem key="REJECT" value="REJECT" sx={{ fontSize: 12 }}>
        REJECT（拦截）
      </MenuItem>,
    ]
    if (strategyGroupNames.length > 0) {
      items.push(
        <ListSubheader key="hdr-groups" sx={{ lineHeight: '28px', fontSize: 11 }}>
          策略组（手动固定选择，不自动切换）
        </ListSubheader>,
      )
      for (const g of strategyGroupNames) {
        items.push(
          <MenuItem key={`g-${g}`} value={g} sx={{ fontSize: 12 }}>
            {g}
          </MenuItem>,
        )
      }
    }
    if (allNodeNames.length > 0) {
      items.push(
        <ListSubheader key="hdr-nodes" sx={{ lineHeight: '28px', fontSize: 11 }}>
          锁定单个具体节点（防风控推荐）
        </ListSubheader>,
      )
      for (const n of allNodeNames) {
        items.push(
          <MenuItem key={`n-${n}`} value={n} sx={{ fontSize: 12 }}>
            {n}
          </MenuItem>,
        )
      }
    }
    if (currentValue && !availablePolicies.includes(currentValue)) {
      items.unshift(
        <MenuItem key={`missing-${currentValue}`} value={currentValue} sx={{ fontSize: 12 }}>
          {currentValue}（当前订阅不存在）
        </MenuItem>,
      )
    }
    return items
  }

  const currentMode = (clashConfig?.mode ?? 'rule').toLowerCase()

  return (
    <BasePage
      full
      title={<span style={{ whiteSpace: 'nowrap' }}>分流透视</span>}
      contentStyle={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        minHeight: 0,
        padding: '10px 12px',
        gap: '10px',
      }}
      header={
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
          <ButtonGroup size="small" variant="outlined">
            <Button
              variant={currentMode === 'rule' ? 'contained' : 'outlined'}
              onClick={() => void handleModeChange('rule')}
            >
              规则
            </Button>
            <Button
              variant={currentMode === 'global' ? 'contained' : 'outlined'}
              color={currentMode === 'global' ? 'warning' : 'primary'}
              onClick={() => void handleModeChange('global')}
            >
              全局
            </Button>
            <Button
              variant={currentMode === 'direct' ? 'contained' : 'outlined'}
              color={currentMode === 'direct' ? 'success' : 'primary'}
              onClick={() => void handleModeChange('direct')}
            >
              直连
            </Button>
          </ButtonGroup>
          <Tooltip title={paused ? '继续刷新' : '暂停刷新'}>
            <IconButton
              size="small"
              color="inherit"
              onClick={() => setPaused((prev) => !prev)}
            >
              {paused ? (
                <PlayArrowRounded fontSize="small" />
              ) : (
                <PauseRounded fontSize="small" />
              )}
            </IconButton>
          </Tooltip>
          <Button
            size="small"
            variant="outlined"
            onClick={() => clearClosedConnections()}
          >
            清空历史
          </Button>
          <Tooltip
            title={
              auditStatus.lastError
                ? `写入失败：${auditStatus.lastError}\n路径：${auditStatus.todayFilePath}`
                : `${auditStatus.enabled ? '正在后台持续录制网络与 VPN 状态日志（点击暂停）' : '已暂停录制（点击开启）'}\n文件：${auditStatus.todayFilePath}${auditStatus.lastFlushAt ? `\n最近写入：${new Date(auditStatus.lastFlushAt).toLocaleTimeString()}` : ''}`
            }
          >
            <Button
              size="small"
              variant={auditStatus.enabled ? 'contained' : 'outlined'}
              color={
                auditStatus.lastError
                  ? 'error'
                  : auditStatus.enabled
                    ? 'success'
                    : 'inherit'
              }
              onClick={() => {
                const next = !auditStatus.enabled
                auditStatus.setRecorderEnabled(next)
                showNotice.info(
                  next
                    ? `已开启后台网络日志录制：${auditStatus.todayFilePath}`
                    : '已暂停后台网络日志录制（已刷新缓冲区）',
                  4000,
                )
              }}
            >
              {auditStatus.enabled
                ? `● 日志录制中 (${auditStatus.recordedCount})`
                : '○ 开启日志录制'}
            </Button>
          </Tooltip>
          <Button
            size="small"
            variant="outlined"
            onClick={async () => {
              await auditStatus.flushNow()
              try {
                await writeText(auditStatus.todayFilePath)
              } catch {
                await navigator.clipboard?.writeText(auditStatus.todayFilePath).catch(() => {})
              }
              showNotice.info(
                `日志已保存至：${auditStatus.todayFilePath}（路径已复制）`,
                5000,
              )
            }}
          >
            日志路径
          </Button>
          <Tooltip
            title={`当前日志目录：${auditStatus.logDir}\n来源：${auditStatus.isCustomLogDir ? '手动指定' : `自动适配 (${auditStatus.logDirSource})`}`}
          >
            <Button
              size="small"
              variant="outlined"
              startIcon={<FolderOpenRounded fontSize="small" />}
              onClick={async () => {
                const selected = await openDialog({
                  directory: true,
                  multiple: false,
                  defaultPath: auditStatus.logDir || undefined,
                  title: '选择网络审计日志保存目录',
                })
                if (typeof selected === 'string' && selected.trim()) {
                  const nextDir = await auditStatus.setCustomLogDir(selected)
                  showNotice.success(`日志保存目录已切换为：${nextDir}`, 4000)
                }
              }}
            >
              换目录
            </Button>
          </Tooltip>
          {auditStatus.isCustomLogDir && (
            <Tooltip title="清除自定义目录，恢复自动适配（优先已有 D 盘日志目录，否则回退到用户目录 / AppData）">
              <Button
                size="small"
                variant="outlined"
                color="inherit"
                onClick={async () => {
                  const resolved = await auditStatus.resetLogDir()
                  showNotice.info(`已恢复默认日志目录：${resolved}`, 4000)
                }}
              >
                默认目录
              </Button>
            </Tooltip>
          )}
          <Button
            size="small"
            variant="contained"
            startIcon={<TuneRounded fontSize="small" />}
            onClick={() => {
              void loadScriptData()
              setRulesDialogOpen(true)
            }}
          >
            已设规则 ({customRules.length})
          </Button>
        </Box>
      }
    >
      {currentMode === 'global' && (
        <Alert severity="warning" sx={{ py: 0.25 }}>
          当前处于 <strong>全局模式 (Global)</strong>，阿里云 22 端口和国内站点可能会走代理；日常请切回{' '}
          <strong>规则模式 (Rule)</strong>。
        </Alert>
      )}

      {auditStatus.lastError && (
        <Alert
          severity="error"
          sx={{ py: 0.25 }}
          action={
            auditStatus.isCustomLogDir ? (
              <Button
                color="inherit"
                size="small"
                onClick={async () => {
                  const resolved = await auditStatus.resetLogDir()
                  showNotice.info(`已恢复默认日志目录：${resolved}`, 4000)
                }}
              >
                恢复默认目录
              </Button>
            ) : undefined
          }
        >
          网络审计日志写入失败：{auditStatus.lastError}（目标路径：
          {auditStatus.todayFilePath}）
        </Alert>
      )}

      {summary.aiRiskCount > 0 && (
        <Alert
          severity="error"
          sx={{ py: 0.25 }}
          action={
            <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center' }}>
              <Button
                color="inherit"
                size="small"
                onClick={() => {
                  setViewTab('connections')
                  setSelectedGroup('all')
                  setIssueFilter('ai_risk')
                }}
              >
                立即查看
              </Button>
              <Button
                color="inherit"
                size="small"
                onClick={() => clearClosedConnections()}
              >
                清空历史
              </Button>
            </Stack>
          }
        >
          检测到 <strong>{summary.aiRiskCount}</strong> 条 AI（Antigravity / Claude / Codex / VS Code AI）风险连接（直连、漏网或高危地区节点），请立即排查避免风控封号。
        </Alert>
      )}

      {largeLongAlerts.length > 0 && (() => {
        const top = largeLongAlerts[0]
        return (
          <Alert
            severity="warning"
            sx={{ py: 0.25 }}
            action={
              <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center' }}>
                <Button
                  color="inherit"
                  size="small"
                  onClick={() => {
                    setViewTab('connections')
                    setSelectedGroup('all')
                    setIssueFilter('large_long')
                  }}
                >
                  立即查看
                </Button>
                <Button
                  color="inherit"
                  size="small"
                  onClick={() => clearAlerts()}
                >
                  已知晓
                </Button>
              </Stack>
            }
          >
            检测到 <strong>{largeLongAlerts.length}</strong> 条长时间大流量代理连接（持续 ≥30秒 且流量 &gt;50MB），最新：
            <strong>{top.process || '未知进程'}</strong> → {top.targetAddr}（
            {parseTraffic(top.totalBytes)} · {formatDuration(top.durationMs)} ·{' '}
            {top.strategyGroup || top.exitNode}）
          </Alert>
        )
      })()}

      {/* 视图切换 Tabs */}
      <Tabs
        value={viewTab}
        onChange={(_, val: ViewTab) => setViewTab(val)}
        sx={{ minHeight: 36, borderBottom: 1, borderColor: 'divider' }}
      >
        <Tab
          value="connections"
          label={`实时连接透视 (${summary.activeCount})`}
          sx={{ minHeight: 36, py: 0.5, fontSize: 13 }}
        />
        <Tab
          value="processes"
          label={`进程代理开关（已开 ${enabledProcessCount}）`}
          sx={{ minHeight: 36, py: 0.5, fontSize: 13 }}
        />
      </Tabs>

      {viewTab === 'connections' ? (
        <>
          {/* 统计栏 */}
          <Stack
            direction="row"
            spacing={2}
            sx={{
              alignItems: 'center',
              flexWrap: 'wrap',
              fontSize: 12,
              color: 'text.secondary',
            }}
          >
            <span>
              活跃: <strong>{summary.activeCount}</strong>
            </span>
            <span>
              总计: <strong>{summary.total}</strong>
            </span>
            <Typography
              component="span"
              variant="caption"
              color="primary.main"
              sx={{ fontWeight: 600 }}
            >
              走代理: {summary.proxyCount}
            </Typography>
            <Typography
              component="span"
              variant="caption"
              color="success.main"
              sx={{ fontWeight: 600 }}
            >
              直连: {summary.directCount}
            </Typography>
            {summary.rejectCount > 0 && (
              <Typography
                component="span"
                variant="caption"
                color="error.main"
                sx={{ fontWeight: 600 }}
              >
                拦截: {summary.rejectCount}
              </Typography>
            )}
            <span>↑ {parseTraffic(connData?.uploadTotal ?? 0)}</span>
            <span>↓ {parseTraffic(connData?.downloadTotal ?? 0)}</span>
          </Stack>

          {/* 非 AI 自动容灾总开关 + 策略组快切 */}
          <Paper
            variant="outlined"
            sx={{
              px: 1.5,
              py: 0.75,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 1.5,
              flexWrap: 'wrap',
            }}
          >
            <Box sx={{ minWidth: 0, flex: 1 }}>
              <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
                <Typography variant="caption" sx={{ fontWeight: 600 }}>
                  非 AI 分组自动容灾
                </Typography>
                <Chip
                  size="small"
                  label={failoverConfig.nonAiAutoFailover ? '已开启' : '默认关闭'}
                  color={failoverConfig.nonAiAutoFailover ? 'success' : 'default'}
                  variant={failoverConfig.nonAiAutoFailover ? 'filled' : 'outlined'}
                  sx={{ height: 18, fontSize: 10 }}
                />
              </Stack>
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{ display: 'block', mt: 0.25 }}
              >
                默认关闭（全手动）。开启后仅 🌐 通用代理 / 🎬 流媒体 / 📥 海外下载
                在节点断连时自动切备用；🤖 AI 专用与 🎯 漏网之鱼始终 100% 手动锁死。
              </Typography>
            </Box>
            <Switch
              size="small"
              disabled={savingRule}
              checked={failoverConfig.nonAiAutoFailover}
              onChange={(_, checked) => void persistFailoverConfig(checked)}
            />
          </Paper>

          {selectorGroups.length > 0 && (
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                gap: 1,
              }}
            >
              {selectorGroups.map((group) => {
                const isFallbackGroup = /fallback/i.test(group.type)
                const selectNode = (
                  <Select
                    size="small"
                    disabled={isFallbackGroup}
                    value={group.now ?? ''}
                    onChange={(e) =>
                      void handleSwitchGroup(group.name, String(e.target.value))
                    }
                    sx={{ fontSize: 12, '& .MuiSelect-select': { py: 0.5 } }}
                  >
                    {group.members.map((member) => (
                      <MenuItem
                        key={member.name}
                        value={member.name}
                        sx={{ fontSize: 12 }}
                      >
                        {member.name}
                      </MenuItem>
                    ))}
                  </Select>
                )
                return (
                  <Paper
                    key={group.name}
                    variant="outlined"
                    sx={{
                      px: 1.25,
                      py: 0.75,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 0.5,
                    }}
                  >
                    <Typography variant="caption" color="text.secondary" noWrap>
                      {group.name}
                      {isFallbackGroup
                        ? '（自动容灾 · 断连切备）'
                        : '（固定不自动切）'}
                    </Typography>
                    {isFallbackGroup ? (
                      <Tooltip title="已由「非 AI 分组自动容灾」接管，仅在节点断连时自动切备用；关闭上方开关即可恢复手动选择">
                        <Box>{selectNode}</Box>
                      </Tooltip>
                    ) : (
                      selectNode
                    )}
                  </Paper>
                )
              })}
            </Box>
          )}

          {/* 预设流量分组卡片 */}
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(172px, 1fr))',
              gap: 0.75,
            }}
          >
            <Paper
              variant="outlined"
              onClick={() => setSelectedGroup('all')}
              sx={(theme) => ({
                px: 1.25,
                py: 0.75,
                cursor: 'pointer',
                borderColor:
                  selectedGroup === 'all'
                    ? theme.palette.primary.main
                    : summary.aiRiskCount > 0
                      ? theme.palette.error.main
                      : undefined,
                bgcolor:
                  selectedGroup === 'all'
                    ? alpha(theme.palette.primary.main, 0.12)
                    : undefined,
              })}
            >
              <Stack
                direction="row"
                spacing={0.5}
                sx={{ alignItems: 'center', justifyContent: 'space-between' }}
              >
                <Typography
                  variant="caption"
                  sx={{ fontWeight: 600, display: 'block' }}
                  noWrap
                >
                  全部流量
                </Typography>
                {summary.aiRiskCount > 0 && (
                  <Chip
                    size="small"
                    color="error"
                    label={`风险 ${summary.aiRiskCount}`}
                    sx={{ height: 16, fontSize: 10, '& .MuiChip-label': { px: 0.6 } }}
                  />
                )}
              </Stack>
              <Stack
                direction="row"
                spacing={0.75}
                useFlexGap
                sx={{ fontSize: 11, mt: 0.25, flexWrap: 'wrap' }}
              >
                <Box
                  component="span"
                  sx={{
                    color: summary.activeCount > 0 ? 'info.main' : 'text.disabled',
                    fontWeight: summary.activeCount > 0 ? 600 : 400,
                  }}
                >
                  活跃 {summary.activeCount}
                </Box>
                <Box component="span" sx={{ color: 'primary.main' }}>
                  代理 {summary.proxyCount}
                </Box>
                <Box component="span" sx={{ color: 'success.main' }}>
                  直连 {summary.directCount}
                </Box>
                {summary.rejectCount > 0 && (
                  <Box component="span" sx={{ color: 'error.main' }}>
                    拦 {summary.rejectCount}
                  </Box>
                )}
              </Stack>
            </Paper>

            {PRESET_GROUPS.map((g) => {
              const s = summary.byGroup[g.id] ?? {
                total: 0,
                active: 0,
                proxy: 0,
                direct: 0,
                reject: 0,
                aiRisk: 0,
              }
              const active = selectedGroup === g.id
              const isAiGroup = AI_GROUP_IDS.has(g.id)
              return (
                <Paper
                  key={g.id}
                  variant="outlined"
                  onClick={() => setSelectedGroup(g.id)}
                  sx={(theme) => ({
                    px: 1.25,
                    py: 0.75,
                    cursor: 'pointer',
                    borderColor: active
                      ? theme.palette.primary.main
                      : s.aiRisk > 0
                        ? theme.palette.error.main
                        : undefined,
                    bgcolor: active
                      ? alpha(theme.palette.primary.main, 0.12)
                      : s.aiRisk > 0
                        ? alpha(theme.palette.error.main, 0.06)
                        : undefined,
                  })}
                >
                  <Stack
                    direction="row"
                    spacing={0.5}
                    sx={{ alignItems: 'center', justifyContent: 'space-between' }}
                  >
                    <Typography
                      variant="caption"
                      sx={{ fontWeight: 600, display: 'block', minWidth: 0 }}
                      noWrap
                      title={g.label}
                    >
                      {g.label}
                    </Typography>
                    {s.aiRisk > 0 && (
                      <Chip
                        size="small"
                        color="error"
                        label={`风险 ${s.aiRisk}`}
                        sx={{
                          height: 16,
                          fontSize: 10,
                          flexShrink: 0,
                          '& .MuiChip-label': { px: 0.6 },
                        }}
                      />
                    )}
                  </Stack>
                  <Stack
                    direction="row"
                    spacing={0.75}
                    useFlexGap
                    sx={{ fontSize: 11, mt: 0.25, flexWrap: 'wrap' }}
                  >
                    <Box
                      component="span"
                      sx={{
                        color: s.active > 0 ? 'info.main' : 'text.disabled',
                        fontWeight: s.active > 0 ? 600 : 400,
                      }}
                    >
                      活跃 {s.active}
                    </Box>
                    <Box component="span" sx={{ color: 'primary.main' }}>
                      代理 {s.proxy}
                    </Box>
                    <Box
                      component="span"
                      sx={{
                        color: s.direct > 0 && isAiGroup ? 'error.main' : 'success.main',
                        fontWeight: s.direct > 0 && isAiGroup ? 600 : 400,
                      }}
                    >
                      直连 {s.direct}
                    </Box>
                    {s.reject > 0 && (
                      <Box component="span" sx={{ color: 'error.main' }}>
                        拦 {s.reject}
                      </Box>
                    )}
                  </Stack>
                </Paper>
              )
            })}
          </Box>

          {/* 筛选工具栏 */}
          <Stack
            direction="row"
            spacing={1}
            sx={{ alignItems: 'center', flexWrap: 'wrap' }}
          >
            {(['all', 'proxy', 'direct', 'reject'] as const).map((r) => (
              <Chip
                key={r}
                size="small"
                clickable
                label={
                  r === 'all'
                    ? '全部'
                    : r === 'proxy'
                      ? '走代理'
                      : r === 'direct'
                        ? '直连'
                        : '拦截'
                }
                color={
                  routeFilter !== r
                    ? 'default'
                    : r === 'proxy'
                      ? 'primary'
                      : r === 'direct'
                        ? 'success'
                        : r === 'reject'
                          ? 'error'
                          : 'primary'
                }
                variant={routeFilter === r ? 'filled' : 'outlined'}
                onClick={() => setRouteFilter(r)}
              />
            ))}
            <Chip
              size="small"
              clickable
              label={scopeFilter === 'all' ? '活跃 + 已关闭' : '仅活跃'}
              variant={scopeFilter === 'active' ? 'filled' : 'outlined'}
              color={scopeFilter === 'active' ? 'primary' : 'default'}
              onClick={() =>
                setScopeFilter((prev) => (prev === 'all' ? 'active' : 'all'))
              }
            />
            <Chip
              size="small"
              clickable
              label={`漏网之鱼 (${summary.matchCount})`}
              variant={issueFilter === 'match' ? 'filled' : 'outlined'}
              color={
                issueFilter === 'match' || summary.matchCount > 0
                  ? 'warning'
                  : 'default'
              }
              onClick={() =>
                setIssueFilter((prev) => (prev === 'match' ? 'all' : 'match'))
              }
            />
            <Chip
              size="small"
              clickable
              label={`AI 风险 (${summary.aiRiskCount})`}
              variant={issueFilter === 'ai_risk' ? 'filled' : 'outlined'}
              color={
                issueFilter === 'ai_risk' || summary.aiRiskCount > 0
                  ? 'error'
                  : 'default'
              }
              onClick={() =>
                setIssueFilter((prev) => (prev === 'ai_risk' ? 'all' : 'ai_risk'))
              }
            />
            <Chip
              size="small"
              clickable
              label={`大流量>50MB (${largeLongCount})`}
              variant={issueFilter === 'large_long' ? 'filled' : 'outlined'}
              color={
                issueFilter === 'large_long' || largeLongCount > 0
                  ? 'warning'
                  : 'default'
              }
              onClick={() =>
                setIssueFilter((prev) =>
                  prev === 'large_long' ? 'all' : 'large_long',
                )
              }
            />
            <TextField
              size="small"
              placeholder="搜索域名 / IP / 进程 / 节点 / 规则..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              sx={{
                flex: 1,
                minWidth: 200,
                '& input': { py: 0.6, fontSize: 12 },
              }}
            />
            {hasActiveFilters && (
              <Button
                size="small"
                variant="text"
                onClick={resetFilters}
                sx={{ fontSize: 12, whiteSpace: 'nowrap' }}
              >
                重置筛选
              </Button>
            )}
          </Stack>

          {/* 连接列表 */}
          {filteredConnections.length === 0 ? (
            <Box
              sx={{
                flex: 1,
                minHeight: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <BaseEmpty />
            </Box>
          ) : (
            <TableContainer
              component={Paper}
              variant="outlined"
              sx={{ flex: 1, minHeight: 0 }}
            >
              <Table stickyHeader size="small">
                <TableHead>
                  <TableRow>
                    <TableCell sx={{ width: 165, fontWeight: 600 }}>
                      分组 &amp; 进程
                    </TableCell>
                    <TableCell sx={{ width: 240, fontWeight: 600 }}>
                      目标地址
                    </TableCell>
                    <TableCell sx={{ width: 200, fontWeight: 600 }}>
                      代理状态 &amp; 出口
                    </TableCell>
                    <TableCell sx={{ width: 150, fontWeight: 600 }}>
                      命中规则
                    </TableCell>
                    <TableCell sx={{ width: 100, fontWeight: 600 }}>
                      流量
                    </TableCell>
                    <TableCell sx={{ width: 280, fontWeight: 600 }}>
                      快捷设置代理
                    </TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {filteredConnections.map((c) => {
                    const matchType: TrafficRuleMatchType = c.host
                      ? 'DOMAIN-SUFFIX'
                      : c.destinationIP
                        ? 'IP-CIDR'
                        : 'PROCESS-NAME'
                    const matchVal = c.host
                      ? extractRootDomain(c.host) || c.host
                      : c.destinationIP || c.process
                    const ruleText = c.rule
                      ? `${c.rule}${c.rulePayload ? `,${c.rulePayload}` : ''}`
                      : '-'
                    const isLargeAlert =
                      c.isLargeLongConn || alertedIds.has(c.id)
                    return (
                      <TableRow
                        key={`${c.active ? 'a' : 'c'}-${c.id}`}
                        hover
                        sx={(theme) => ({
                          opacity: c.active ? 1 : 0.62,
                          bgcolor: c.isAiRisk
                            ? alpha(theme.palette.error.main, 0.08)
                            : c.isFallback || isLargeAlert
                              ? alpha(theme.palette.warning.main, 0.07)
                              : undefined,
                        })}
                      >
                        <TableCell>
                          <Stack
                            direction="row"
                            spacing={0.5}
                            useFlexGap
                            sx={{ alignItems: 'center', flexWrap: 'wrap' }}
                          >
                            <Chip
                              size="small"
                              label={c.groupLabel}
                              sx={{ height: 20, fontSize: 11 }}
                            />
                            {c.isAiRisk ? (
                              <Chip
                                size="small"
                                color="error"
                                label="🚨 AI风险"
                                sx={{ height: 18, fontSize: 10 }}
                              />
                            ) : c.isFallback ? (
                              <Chip
                                size="small"
                                color="warning"
                                label="⚠️ 漏网"
                                sx={{ height: 18, fontSize: 10 }}
                              />
                            ) : null}
                            {isLargeAlert && (
                              <Chip
                                size="small"
                                color="warning"
                                label="🔥 >50MB"
                                sx={{ height: 18, fontSize: 10 }}
                              />
                            )}
                          </Stack>
                          <Typography
                            variant="caption"
                            color="text.secondary"
                            sx={{
                              display: 'block',
                              mt: 0.25,
                              fontFamily: 'monospace',
                            }}
                            noWrap
                          >
                            {c.process || '未知进程'}
                            {c.active ? '' : ' · 已关闭'}
                          </Typography>
                        </TableCell>
                        <TableCell>
                          <Typography
                            variant="caption"
                            sx={{
                              fontFamily: 'monospace',
                              wordBreak: 'break-all',
                            }}
                          >
                            {c.targetAddr}:{c.destinationPort}
                          </Typography>
                          <Typography
                            variant="caption"
                            color="text.secondary"
                            sx={{ display: 'block' }}
                          >
                            {c.network}
                            {c.host && c.destinationIP
                              ? ` · ${c.destinationIP}`
                              : ''}
                          </Typography>
                        </TableCell>
                        <TableCell>
                          <Chip
                            size="small"
                            label={
                              c.routeType === 'direct'
                                ? '直连'
                                : c.routeType === 'reject'
                                  ? '拦截'
                                  : '走代理'
                            }
                            color={
                              c.routeType === 'direct'
                                ? 'success'
                                : c.routeType === 'reject'
                                  ? 'error'
                                  : 'primary'
                            }
                            sx={{ height: 20, fontSize: 11, fontWeight: 600 }}
                          />
                          <Typography
                            variant="caption"
                            color="text.secondary"
                            sx={{ display: 'block', mt: 0.25 }}
                          >
                            {c.exitNode || '-'}
                            {c.strategyGroup && c.strategyGroup !== c.exitNode
                              ? ` ← ${c.strategyGroup}`
                              : ''}
                          </Typography>
                        </TableCell>
                        <TableCell>
                          <Typography
                            variant="caption"
                            sx={{
                              fontFamily: 'monospace',
                              wordBreak: 'break-all',
                            }}
                          >
                            {ruleText}
                          </Typography>
                        </TableCell>
                        <TableCell
                          sx={{
                            fontFamily: 'monospace',
                            fontSize: 11,
                            whiteSpace: 'nowrap',
                          }}
                        >
                          ↑ {parseTraffic(c.upload)}
                          <br />↓ {parseTraffic(c.download)}
                          {c.active && c.durationMs >= 1000 && (
                            <Typography
                              component="div"
                              variant="caption"
                              color="text.secondary"
                              sx={{ fontSize: 10, fontFamily: 'monospace' }}
                            >
                              ⏱ {formatDuration(c.durationMs)}
                            </Typography>
                          )}
                        </TableCell>
                        <TableCell>
                          <Stack
                            direction="row"
                            spacing={0.5}
                            useFlexGap
                            sx={{ flexWrap: 'wrap' }}
                          >
                            <Button
                              size="small"
                              variant="outlined"
                              color="success"
                              disabled={savingRule || !matchVal}
                              sx={{
                                minWidth: 0,
                                px: 0.75,
                                py: 0.15,
                                fontSize: 11,
                              }}
                              onClick={() =>
                                void applyRule(matchType, matchVal, 'DIRECT')
                              }
                            >
                              直连
                            </Button>
                            <Button
                              size="small"
                              variant="outlined"
                              disabled={savingRule || !matchVal}
                              sx={{
                                minWidth: 0,
                                px: 0.75,
                                py: 0.15,
                                fontSize: 11,
                              }}
                              onClick={() =>
                                void applyRule(
                                  matchType,
                                  matchVal,
                                  resolveQuickPolicy('🤖 AI 专用'),
                                )
                              }
                            >
                              AI
                            </Button>
                            <Button
                              size="small"
                              variant="outlined"
                              color="info"
                              disabled={savingRule || !matchVal}
                              sx={{
                                minWidth: 0,
                                px: 0.75,
                                py: 0.15,
                                fontSize: 11,
                              }}
                              onClick={() =>
                                void applyRule(
                                  matchType,
                                  matchVal,
                                  resolveQuickPolicy('🎬 流媒体'),
                                )
                              }
                            >
                              流媒体
                            </Button>
                            <Button
                              size="small"
                              variant="outlined"
                              disabled={savingRule || !matchVal}
                              sx={{
                                minWidth: 0,
                                px: 0.75,
                                py: 0.15,
                                fontSize: 11,
                              }}
                              onClick={() =>
                                void applyRule(
                                  matchType,
                                  matchVal,
                                  resolveQuickPolicy('🌐 通用代理'),
                                )
                              }
                            >
                              通用
                            </Button>
                            <Button
                              size="small"
                              variant="outlined"
                              disabled={savingRule || !matchVal}
                              sx={{
                                minWidth: 0,
                                px: 0.75,
                                py: 0.15,
                                fontSize: 11,
                              }}
                              onClick={() =>
                                void applyRule(
                                  matchType,
                                  matchVal,
                                  resolveQuickPolicy('📥 海外下载'),
                                )
                              }
                            >
                              下载
                            </Button>
                            {c.process && (
                              <Button
                                size="small"
                                variant="outlined"
                                color="secondary"
                                sx={{
                                  minWidth: 0,
                                  px: 0.75,
                                  py: 0.15,
                                  fontSize: 11,
                                }}
                                onClick={() => addCustomProcess(c.process)}
                              >
                                进程开关
                              </Button>
                            )}
                            <Button
                              size="small"
                              variant="outlined"
                              sx={{
                                minWidth: 0,
                                px: 0.75,
                                py: 0.15,
                                fontSize: 11,
                              }}
                              onClick={() => openQuickDialog(c)}
                            >
                              自定义
                            </Button>
                          </Stack>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </>
      ) : (
        /* ==================== 进程代理开关 ==================== */
        <>
          <Alert severity="info" sx={{ py: 0.25 }}>
            所有进程开关<strong>默认关闭</strong>；开启后将严格锁定走你选定的<strong>固定节点/策略</strong>，绝不自动切换（降低 Codex / Claude 跨国跳 IP 风控）。
            <br />
            提示：「全部流量」会把该进程所有请求锁在同一个节点；「仅海外 (国内直连)」会让国内 IP/阿里云自动直连。
          </Alert>

          <Stack
            direction="row"
            spacing={1}
            sx={{ alignItems: 'center', flexWrap: 'wrap' }}
          >
            <TextField
              size="small"
              placeholder="添加进程名，如 Cursor.exe"
              value={newProcessName}
              onChange={(e) => setNewProcessName(e.target.value)}
              sx={{ width: 220, '& input': { py: 0.6, fontSize: 12 } }}
            />
            <TextField
              size="small"
              placeholder="备注（可选）"
              value={newProcessLabel}
              onChange={(e) => setNewProcessLabel(e.target.value)}
              sx={{ width: 160, '& input': { py: 0.6, fontSize: 12 } }}
            />
            <Button
              size="small"
              variant="contained"
              startIcon={<AddRounded fontSize="small" />}
              disabled={savingRule || !newProcessName.trim()}
              onClick={() => addCustomProcess(newProcessName, newProcessLabel)}
            >
              添加进程
            </Button>
          </Stack>

          {detectedExtraProcesses.length > 0 && (
            <Stack
              direction="row"
              spacing={0.75}
              useFlexGap
              sx={{ alignItems: 'center', flexWrap: 'wrap' }}
            >
              <Typography variant="caption" color="text.secondary">
                发现活跃进程，点击加入开关列表：
              </Typography>
              {detectedExtraProcesses.map((proc) => (
                <Chip
                  key={proc}
                  size="small"
                  clickable
                  label={`+ ${proc}`}
                  variant="outlined"
                  onClick={() => addCustomProcess(proc)}
                  sx={{ fontSize: 11, height: 22 }}
                />
              ))}
            </Stack>
          )}

          <TableContainer
            component={Paper}
            variant="outlined"
            sx={{ flex: 1, minHeight: 0 }}
          >
            <Table stickyHeader size="small">
              <TableHead>
                <TableRow>
                  <TableCell sx={{ width: 88, fontWeight: 600 }}>开关</TableCell>
                  <TableCell sx={{ width: 260, fontWeight: 600 }}>
                    进程名 &amp; 说明
                  </TableCell>
                  <TableCell sx={{ width: 320, fontWeight: 600 }}>
                    固定出口节点 / 策略（不自动切换）
                  </TableCell>
                  <TableCell sx={{ width: 200, fontWeight: 600 }}>
                    流量范围
                  </TableCell>
                  <TableCell sx={{ width: 70, fontWeight: 600 }}>操作</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {processSwitches.map((sw) => {
                  const lower = sw.process.toLowerCase()
                  const activeCnt = liveProcessCounts.get(lower) ?? 0
                  const isCustom = !DEFAULT_PROC_SET.has(lower)
                  const isHighlighted = highlightedProcess === lower
                  return (
                    <TableRow
                      key={sw.process}
                      hover
                      sx={(theme) => ({
                        bgcolor: isHighlighted
                          ? alpha(theme.palette.primary.main, 0.12)
                          : undefined,
                      })}
                    >
                      <TableCell>
                        <Switch
                          size="small"
                          checked={sw.enabled}
                          disabled={savingRule}
                          onChange={(e) =>
                            updateProcessSwitch(sw.process, {
                              enabled: e.target.checked,
                            })
                          }
                        />
                      </TableCell>
                      <TableCell>
                        <Stack
                          direction="row"
                          spacing={0.75}
                          sx={{ alignItems: 'center', flexWrap: 'wrap' }}
                        >
                          <Typography
                            variant="body2"
                            sx={{ fontFamily: 'monospace', fontWeight: 600, fontSize: 12 }}
                          >
                            {sw.process}
                          </Typography>
                          {activeCnt > 0 && (
                            <Chip
                              size="small"
                              color="primary"
                              variant="outlined"
                              label={`活跃 ${activeCnt}`}
                              sx={{ height: 18, fontSize: 10 }}
                            />
                          )}
                        </Stack>
                        {sw.label && (
                          <Typography variant="caption" color="text.secondary">
                            {sw.label}
                          </Typography>
                        )}
                      </TableCell>
                      <TableCell>
                        <Select
                          size="small"
                          fullWidth
                          value={sw.policy}
                          disabled={savingRule}
                          onChange={(e) =>
                            updateProcessSwitch(sw.process, {
                              policy: String(e.target.value),
                            })
                          }
                          sx={{ fontSize: 12, '& .MuiSelect-select': { py: 0.5 } }}
                        >
                          {renderPolicyMenuItems(sw.policy)}
                        </Select>
                      </TableCell>
                      <TableCell>
                        <Chip
                          size="small"
                          clickable
                          disabled={savingRule}
                          color={sw.bypassCN ? 'success' : 'warning'}
                          variant="outlined"
                          label={
                            sw.bypassCN
                              ? '仅海外（国内直连）'
                              : '全部流量（锁死防风控）'
                          }
                          onClick={() =>
                            updateProcessSwitch(sw.process, {
                              bypassCN: !sw.bypassCN,
                            })
                          }
                          sx={{ fontSize: 11 }}
                        />
                      </TableCell>
                      <TableCell>
                        {isCustom ? (
                          <IconButton
                            size="small"
                            color="error"
                            disabled={savingRule}
                            onClick={() => removeCustomProcess(sw.process)}
                          >
                            <DeleteOutlineRounded fontSize="small" />
                          </IconButton>
                        ) : (
                          <Typography variant="caption" color="text.disabled">
                            预设
                          </Typography>
                        )}
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </TableContainer>
        </>
      )}

      {/* 快捷/自定义规则弹窗 */}
      <Dialog
        open={quickDialogOpen}
        onClose={() => !savingRule && setQuickDialogOpen(false)}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>设置分流规则（写入 Script.js，订阅更新不丢失）</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <TextField
              select
              size="small"
              label="匹配方式"
              value={qMatchType}
              onChange={(e) => {
                const next = e.target.value as TrafficRuleMatchType
                setQMatchType(next)
                if (!quickCtx) return
                if (next === 'DOMAIN-SUFFIX') {
                  setQValue(
                    quickCtx.host
                      ? extractRootDomain(quickCtx.host) || quickCtx.host
                      : '',
                  )
                } else if (next === 'DOMAIN') {
                  setQValue(quickCtx.host)
                } else if (next === 'PROCESS-NAME') {
                  setQValue(quickCtx.process)
                } else if (next === 'IP-CIDR') {
                  setQValue(quickCtx.destinationIP)
                }
              }}
            >
              <MenuItem value="DOMAIN-SUFFIX">
                按主域名后缀 (DOMAIN-SUFFIX)
              </MenuItem>
              <MenuItem value="DOMAIN">按精确域名 (DOMAIN)</MenuItem>
              <MenuItem value="PROCESS-NAME">按进程名 (PROCESS-NAME)</MenuItem>
              <MenuItem value="IP-CIDR">按 IP / CIDR (IP-CIDR)</MenuItem>
            </TextField>
            <TextField
              size="small"
              label="匹配值"
              placeholder="例如 bilibili.com / ssh.exe / 47.92.1.2/32"
              value={qValue}
              onChange={(e) => setQValue(e.target.value)}
            />
            <Select
              size="small"
              fullWidth
              value={availablePolicies.includes(qPolicy) ? qPolicy : 'DIRECT'}
              onChange={(e) => setQPolicy(String(e.target.value))}
              sx={{ fontSize: 13 }}
            >
              {renderPolicyMenuItems(qPolicy)}
            </Select>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button
            disabled={savingRule}
            onClick={() => setQuickDialogOpen(false)}
          >
            取消
          </Button>
          <Button
            variant="contained"
            disabled={savingRule || !qValue.trim()}
            onClick={async () => {
              const ok = await applyRule(qMatchType, qValue, qPolicy)
              if (ok) setQuickDialogOpen(false)
            }}
          >
            保存并生效
          </Button>
        </DialogActions>
      </Dialog>

      {/* 已设规则管理弹窗 */}
      <Dialog
        open={rulesDialogOpen}
        onClose={() => setRulesDialogOpen(false)}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle
          sx={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <span>已设自定义规则（{customRules.length}）</span>
          <Button
            size="small"
            startIcon={<AddRounded />}
            onClick={openManualAddDialog}
          >
            手动添加
          </Button>
        </DialogTitle>
        <DialogContent dividers>
          {customRules.length === 0 ? (
            <Typography
              variant="body2"
              color="text.secondary"
              sx={{ py: 3, textAlign: 'center' }}
            >
              暂无自定义规则。在连接右侧点「直连 / AI / 流媒体 / 通用 / 下载 / 自定义」即可添加。
            </Typography>
          ) : (
            <Stack spacing={1}>
              {customRules.map((rule, idx) => (
                <Paper
                  key={`${rule}-${idx}`}
                  variant="outlined"
                  sx={{
                    px: 1.5,
                    py: 1,
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 1,
                  }}
                >
                  <Typography
                    variant="body2"
                    sx={{ fontFamily: 'monospace', wordBreak: 'break-all' }}
                  >
                    {rule}
                  </Typography>
                  <IconButton
                    size="small"
                    color="error"
                    disabled={savingRule}
                    onClick={() => void handleDeleteRule(idx)}
                  >
                    <DeleteOutlineRounded fontSize="small" />
                  </IconButton>
                </Paper>
              ))}
            </Stack>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setRulesDialogOpen(false)}>关闭</Button>
        </DialogActions>
      </Dialog>
    </BasePage>
  )
}

export default TrafficLensPage
