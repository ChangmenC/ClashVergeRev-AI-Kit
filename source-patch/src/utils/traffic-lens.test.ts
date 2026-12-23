import { describe, expect, it } from 'vitest'

import {
  buildClashRule,
  classifyTrafficConnection,
  DEFAULT_FAILOVER_CONFIG,
  DEFAULT_PROCESS_SWITCHES,
  extractRootDomain,
  FAILOVER_CONFIG_END,
  FAILOVER_CONFIG_START,
  formatDuration,
  LARGE_TRAFFIC_THRESHOLD_BYTES,
  loadTrafficLensFilters,
  matchesProcessName,
  matchesRule,
  mergeProcessSwitches,
  parseFailoverConfig,
  parseProcessSwitches,
  parseTrafficLensRules,
  PROCESS_SWITCHES_END,
  PROCESS_SWITCHES_START,
  removeTrafficLensRule,
  saveFailoverConfigToScript,
  saveProcessSwitchesToScript,
  saveTrafficLensFilters,
  TRAFFIC_LENS_END,
  TRAFFIC_LENS_START,
  upsertTrafficLensRule,
} from './traffic-lens'

const makeConn = (
  id: string,
  meta: Partial<IConnectionsItem['metadata']>,
  chains: string[],
  rule = 'DOMAIN-SUFFIX',
): IConnectionsItem => ({
  id,
  metadata: {
    network: 'tcp',
    type: 'TUN',
    sourceIP: '198.18.0.1',
    destinationIP: '1.1.1.1',
    sourcePort: '50000',
    destinationPort: '443',
    host: '',
    process: '',
    processPath: '',
    ...meta,
  },
  upload: 100,
  download: 200,
  start: '2026-12-21T00:00:00Z',
  chains,
  rule,
  rulePayload: '',
})

describe('traffic-lens classifier', () => {
  it('classifies key AI, cloud, browser, and MCP flows accurately', () => {
    expect(
      classifyTrafficConnection(
        makeConn(
          '1',
          { process: 'Antigravity.exe', host: 'daily-cloudcode-pa.googleapis.com' },
          ['🇯🇵 日本Y01 | IEPL', '🤖 AI 专用'],
        ),
        true,
      ),
    ).toMatchObject({ groupId: 'antigravity', routeType: 'proxy' })

    expect(
      classifyTrafficConnection(
        makeConn(
          '2',
          { process: 'Antigravity.exe', host: 'ecs.aliyuncs.com' },
          ['DIRECT'],
        ),
        true,
      ),
    ).toMatchObject({ groupId: 'cloud_ssh', routeType: 'direct' })

    expect(
      classifyTrafficConnection(
        makeConn(
          '3',
          { process: 'ssh.exe', destinationIP: '47.92.1.2', destinationPort: '22' },
          ['DIRECT'],
        ),
        true,
      ),
    ).toMatchObject({ groupId: 'cloud_ssh', routeType: 'direct' })

    expect(
      classifyTrafficConnection(
        makeConn(
          '4',
          { process: 'chrome.exe', host: 'api.bilibili.com' },
          ['DIRECT'],
        ),
        true,
      ),
    ).toMatchObject({ groupId: 'browser_bilibili', routeType: 'direct' })

    expect(
      classifyTrafficConnection(
        makeConn(
          '5',
          { process: 'msedge.exe', host: 'www.douyin.com' },
          ['DIRECT'],
        ),
        true,
      ),
    ).toMatchObject({ groupId: 'browser_douyin', routeType: 'direct' })

    expect(
      classifyTrafficConnection(
        makeConn(
          '6',
          { process: 'chrome.exe', host: 'www.xiaohongshu.com' },
          ['DIRECT'],
        ),
        true,
      ),
    ).toMatchObject({ groupId: 'browser_xhs', routeType: 'direct' })

    expect(
      classifyTrafficConnection(
        makeConn(
          '7',
          { process: 'claude.exe', host: 'api.anthropic.com' },
          ['🇺🇲 美国Y01 | IEPL | x1.5', '🤖 AI 专用'],
        ),
        true,
      ),
    ).toMatchObject({ groupId: 'claude', routeType: 'proxy' })

    expect(
      classifyTrafficConnection(
        makeConn(
          '8',
          { process: 'codex.exe', host: 'api.openai.com' },
          ['🇸🇬 新加坡Y01 | IEPL | x2', '🤖 AI 专用'],
        ),
        true,
      ),
    ).toMatchObject({ groupId: 'codex', routeType: 'proxy' })

    expect(
      classifyTrafficConnection(
        makeConn(
          '9',
          { process: 'Code.exe', host: 'api.githubcopilot.com' },
          ['🇯🇵 日本Y02 | IEPL', '🤖 AI 专用'],
        ),
        true,
      ),
    ).toMatchObject({ groupId: 'vscode', routeType: 'proxy' })

    expect(
      classifyTrafficConnection(
        makeConn(
          '10',
          { process: 'node.exe', processPath: 'C:\\plugins\\sculta-mcp\\index.js', host: 'mcp.example.com' },
          ['🇯🇵 日本Y02 | IEPL', '🌐 通用代理'],
        ),
        true,
      ),
    ).toMatchObject({ groupId: 'mcp', routeType: 'proxy' })

    expect(
      classifyTrafficConnection(
        makeConn(
          '11',
          { process: 'git.exe', host: 'github.com' },
          ['🇯🇵 日本Y05 | 下载专用 | x0.01', '📥 海外下载'],
        ),
        true,
      ),
    ).toMatchObject({ groupId: 'download_dev', routeType: 'proxy' })

    expect(
      classifyTrafficConnection(
        makeConn(
          '12',
          { process: 'chrome.exe', host: 'example.com' },
          ['REJECT'],
        ),
        false,
      ),
    ).toMatchObject({ groupId: 'browser_other', routeType: 'reject', active: false })

    // Streaming checked before Google/Antigravity
    expect(
      classifyTrafficConnection(
        makeConn('13', { process: 'chrome.exe', host: 'rr3---sn.googlevideo.com' }, ['US01', '🎬 流媒体']),
        true,
      ),
    ).toMatchObject({ groupId: 'streaming', routeType: 'proxy' })
    expect(
      classifyTrafficConnection(
        makeConn('14', { process: 'chrome.exe', host: 'www.netflix.com' }, ['US01', '🎬 流媒体']),
        true,
      ),
    ).toMatchObject({ groupId: 'streaming', routeType: 'proxy' })
    expect(
      classifyTrafficConnection(
        makeConn('15', { process: 'chrome.exe', host: 'www.twitch.tv' }, ['US01', '🎬 流媒体']),
        true,
      ),
    ).toMatchObject({ groupId: 'streaming', routeType: 'proxy' })

    // Social & Gaming
    expect(
      classifyTrafficConnection(
        makeConn('16', { process: 'Discord.exe', host: 'discord.com' }, ['US01', '🌐 通用代理']),
        true,
      ),
    ).toMatchObject({ groupId: 'social', routeType: 'proxy' })
    expect(
      classifyTrafficConnection(
        makeConn('17', { process: 'chrome.exe', host: 'x.com' }, ['US01', '🌐 通用代理']),
        true,
      ),
    ).toMatchObject({ groupId: 'social', routeType: 'proxy' })
    expect(
      classifyTrafficConnection(
        makeConn('18', { process: 'steam.exe', host: 'store.steampowered.com' }, ['US01', '🌐 通用代理']),
        true,
      ),
    ).toMatchObject({ groupId: 'gaming', routeType: 'proxy' })

    // Expanded Antigravity / Google Auth / Statsig
    expect(
      classifyTrafficConnection(
        makeConn('19', { process: 'chrome.exe', host: 'www.google.com.hk' }, ['US02-HOME', '🤖 AI 专用']),
        true,
      ),
    ).toMatchObject({ groupId: 'antigravity', routeType: 'proxy' })
    expect(
      classifyTrafficConnection(
        makeConn('20', { process: 'Antigravity.exe', host: 'featureassets.org' }, ['US02-HOME', '🤖 AI 专用']),
        true,
      ),
    ).toMatchObject({ groupId: 'antigravity', routeType: 'proxy' })
    expect(
      classifyTrafficConnection(
        makeConn('21', { process: 'Antigravity.exe', host: 'oauth2.googleapis.com' }, ['US02-HOME', '🤖 AI 专用']),
        true,
      ),
    ).toMatchObject({ groupId: 'antigravity', routeType: 'proxy', isAiRisk: false, isFallback: false })

    // Shared auth/telemetry domains attributed by process/path FIRST
    expect(
      classifyTrafficConnection(
        makeConn('22', { process: 'claude.exe', host: 'statsigapi.net' }, ['US01-ATT', '🤖 AI 专用']),
        true,
      ),
    ).toMatchObject({ groupId: 'claude', routeType: 'proxy', isAiRisk: false })
    expect(
      classifyTrafficConnection(
        makeConn('23', { process: 'codex.exe', host: 'auth0.com' }, ['US01-ATT', '🤖 AI 专用']),
        true,
      ),
    ).toMatchObject({ groupId: 'codex', routeType: 'proxy', isAiRisk: false })
    expect(
      classifyTrafficConnection(
        makeConn('24', { process: 'Code.exe', host: 'sentry.io' }, ['US01-ATT', '🤖 AI 专用']),
        true,
      ),
    ).toMatchObject({ groupId: 'vscode', routeType: 'proxy' })
    expect(
      classifyTrafficConnection(
        makeConn('25', { process: 'Antigravity.exe', host: 'featureassets.org' }, ['US01-ATT', '🤖 AI 专用']),
        true,
      ),
    ).toMatchObject({ groupId: 'antigravity', routeType: 'proxy', isAiRisk: false })

    // Pure-IP Google core range fallback
    expect(
      classifyTrafficConnection(
        makeConn('26', { host: '', destinationIP: '142.250.72.206' }, ['US01-ATT', '🤖 AI 专用']),
        true,
      ),
    ).toMatchObject({ groupId: 'antigravity', routeType: 'proxy', isAiRisk: false })

    // Hosts discovered from sidecar logs
    expect(
      classifyTrafficConnection(
        makeConn('27', { process: 'chrome.exe', host: 'tnc0-alisc1.zijieapi.com' }, ['DIRECT']),
        true,
      ),
    ).toMatchObject({ groupId: 'browser_douyin', routeType: 'direct' })
    expect(
      classifyTrafficConnection(
        makeConn('28', { host: 'update.hwdns.net' }, ['DIRECT']),
        true,
      ),
    ).toMatchObject({ groupId: 'cloud_ssh', routeType: 'direct' })
    expect(
      classifyTrafficConnection(
        makeConn('29', { process: 'git.exe', host: 'gh-proxy.org' }, ['DIRECT']),
        true,
      ),
    ).toMatchObject({ groupId: 'download_dev', routeType: 'direct' })
    expect(
      classifyTrafficConnection(
        makeConn('30', { process: 'claude.exe', host: 'claudeusercontent.com' }, ['US01-ATT', '🤖 AI 专用']),
        true,
      ),
    ).toMatchObject({ groupId: 'claude', routeType: 'proxy', isAiRisk: false })

    // Fallback & AI risk detection
    expect(
      classifyTrafficConnection(
        makeConn('31', { process: 'claude.exe', host: 'api.anthropic.com' }, ['DIRECT'], 'GEOIP'),
        true,
      ),
    ).toMatchObject({ groupId: 'claude', routeType: 'direct', isAiRisk: true, isFallback: false })
    // Fallback routed through 🤖 AI 专用 shares the same AI environment (warn fallback, not AI risk)
    expect(
      classifyTrafficConnection(
        makeConn('32', { process: 'codex.exe', host: 'api.openai.com' }, ['US01-ATT', '🤖 AI 专用', '🎯 漏网之鱼'], 'Match'),
        true,
      ),
    ).toMatchObject({ groupId: 'codex', routeType: 'proxy', isAiRisk: false, isFallback: true })
    // Fallback routed outside 🤖 AI 专用 (e.g. 🌐 通用代理) IS an AI risk
    expect(
      classifyTrafficConnection(
        makeConn('32b', { process: 'codex.exe', host: 'api.openai.com' }, ['US01-ATT', '🌐 通用代理', '🎯 漏网之鱼'], 'Match'),
        true,
      ),
    ).toMatchObject({ groupId: 'codex', routeType: 'proxy', isAiRisk: true, isFallback: true })
    expect(
      classifyTrafficConnection(
        makeConn('33', { process: 'Antigravity.exe', host: 'daily-cloudcode-pa.googleapis.com' }, ['香港05-海外中转|油管免广', '🤖 AI 专用']),
        true,
      ),
    ).toMatchObject({ groupId: 'antigravity', routeType: 'proxy', isAiRisk: true })
    // Local loopback should NOT be flagged as AI risk
    expect(
      classifyTrafficConnection(
        makeConn('34', { process: 'Antigravity.exe', host: '', destinationIP: '127.0.0.1' }, ['DIRECT']),
        true,
      ),
    ).toMatchObject({ groupId: 'antigravity', routeType: 'direct', isAiRisk: false })
    // Safe US/Singapore/Japan node names containing "in" or "us" substrings must NOT trigger false risk
    expect(
      classifyTrafficConnection(
        makeConn('35', { process: 'claude.exe', host: 'api.anthropic.com' }, ['Singapore01|NF', '🤖 AI 专用']),
        true,
      ),
    ).toMatchObject({ groupId: 'claude', routeType: 'proxy', isAiRisk: false })

    // Codex & VS Code priority audit additions
    expect(
      classifyTrafficConnection(
        makeConn('36', { process: 'chrome.exe', host: 'chat.com' }, ['US01-ATT', '🤖 AI 专用']),
        true,
      ),
    ).toMatchObject({ groupId: 'codex', routeType: 'proxy', isAiRisk: false })
    expect(
      classifyTrafficConnection(
        makeConn('37', { process: 'chrome.exe', host: 'openaicom.imgix.net' }, ['US01-ATT', '🤖 AI 专用']),
        true,
      ),
    ).toMatchObject({ groupId: 'codex', routeType: 'proxy', isAiRisk: false })
    expect(
      classifyTrafficConnection(
        makeConn('38', { process: 'Code.exe', host: 'vscode-auth.github.com' }, ['US01-ATT', '🤖 AI 专用']),
        true,
      ),
    ).toMatchObject({ groupId: 'vscode', routeType: 'proxy', isAiRisk: false })
    expect(
      classifyTrafficConnection(
        makeConn('39', { process: 'Code.exe', host: 'default.exp-tas.com' }, ['US01-ATT', '🤖 AI 专用']),
        true,
      ),
    ).toMatchObject({ groupId: 'vscode', routeType: 'proxy', isAiRisk: false })
    expect(
      classifyTrafficConnection(
        makeConn('40', { process: 'Code.exe', host: 'az764295.vo.msecnd.net' }, ['香港05|IPV6|0.1倍率', '📥 海外下载']),
        true,
      ),
    ).toMatchObject({ groupId: 'vscode', routeType: 'proxy', isAiRisk: false })
    expect(
      classifyTrafficConnection(
        makeConn('41', { process: 'Code.exe', host: 'global.rel.tunnels.api.visualstudio.com' }, ['US01-ATT', '🤖 AI 专用']),
        true,
      ),
    ).toMatchObject({ groupId: 'vscode', routeType: 'proxy', isAiRisk: false })
    // VS Code AI endpoints going DIRECT MUST flag isAiRisk
    expect(
      classifyTrafficConnection(
        makeConn('42', { process: 'Code.exe', host: 'api.githubcopilot.com' }, ['DIRECT']),
        true,
      ),
    ).toMatchObject({ groupId: 'vscode', routeType: 'direct', isAiRisk: true })
    // Normal VS Code extension downloads via HK low-rate node must NOT trigger false alarm
    expect(
      classifyTrafficConnection(
        makeConn('43', { process: 'Code.exe', host: 'marketplace.visualstudio.com' }, ['香港05|IPV6|0.1倍率', '📥 海外下载']),
        true,
      ),
    ).toMatchObject({ groupId: 'vscode', routeType: 'proxy', isAiRisk: false })
  })

  it('detects long-lived >50MB proxy connections and ignores brief or direct ones', () => {
    const now = Date.parse('2026-12-21T12:00:00Z')
    const mk = (id: string, ageSec: number, bytes: number, chains: string[]) => ({
      ...makeConn(id, { process: 'chrome.exe', host: 'cdn.example.com' }, chains),
      start: new Date(now - ageSec * 1000).toISOString(),
      upload: 0,
      download: bytes,
    })

    const mb = (n: number) => n * 1024 * 1024
    expect(mb(50)).toBe(LARGE_TRAFFIC_THRESHOLD_BYTES)

    // Brief (10s) 80MB proxy -> ignore
    expect(classifyTrafficConnection(mk('l1', 10, mb(80), ['US01', '🌐 通用代理']), true, now).isLargeLongConn).toBe(false)
    // Long (45s) 20MB proxy -> ignore
    expect(classifyTrafficConnection(mk('l2', 45, mb(20), ['US01', '🌐 通用代理']), true, now).isLargeLongConn).toBe(false)
    // Long (45s) 60MB DIRECT -> ignore
    expect(classifyTrafficConnection(mk('l3', 45, mb(60), ['DIRECT']), true, now).isLargeLongConn).toBe(false)
    // Long (45s) 60MB proxy -> ALERT
    expect(classifyTrafficConnection(mk('l4', 45, mb(60), ['US01', '🌐 通用代理']), true, now).isLargeLongConn).toBe(true)
    // Closed 60MB proxy -> ignore
    expect(classifyTrafficConnection(mk('l5', 45, mb(60), ['US01', '🌐 通用代理']), false, now).isLargeLongConn).toBe(false)

    expect(formatDuration(0)).toBe('')
    expect(formatDuration(45_000)).toBe('45s')
    expect(formatDuration(135_000)).toBe('2m15s')
    expect(formatDuration(3_720_000)).toBe('1h2m')
  })

  it('persists and sanitizes Traffic Lens filter state', () => {
    const store = new Map<string, string>()
    const mockStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v) },
    }
    expect(loadTrafficLensFilters(mockStorage)).toEqual({
      viewTab: 'connections',
      selectedGroup: 'all',
      routeFilter: 'all',
      scopeFilter: 'all',
      issueFilter: 'all',
      search: '',
    })
    saveTrafficLensFilters(
      {
        viewTab: 'processes',
        selectedGroup: 'streaming',
        routeFilter: 'proxy',
        scopeFilter: 'active',
        issueFilter: 'large_long',
        search: 'youtube',
      },
      mockStorage,
    )
    expect(loadTrafficLensFilters(mockStorage)).toEqual({
      viewTab: 'processes',
      selectedGroup: 'streaming',
      routeFilter: 'proxy',
      scopeFilter: 'active',
      issueFilter: 'large_long',
      search: 'youtube',
    })
    mockStorage.setItem('clash-verge:traffic-lens:filters:v1', '{"selectedGroup":"invalid","routeFilter":"bad","issueFilter":"oops"}')
    expect(loadTrafficLensFilters(mockStorage)).toEqual({
      viewTab: 'connections',
      selectedGroup: 'all',
      routeFilter: 'all',
      scopeFilter: 'all',
      issueFilter: 'all',
      search: '',
    })
  })

  it('extracts root domains cleanly', () => {
    expect(extractRootDomain('api.bilibili.com')).toBe('bilibili.com')
    expect(extractRootDomain('sub.example.com.cn')).toBe('example.com.cn')
    expect(extractRootDomain('47.92.1.2')).toBe('')
  })
})

describe('traffic-lens Script.js rule management', () => {
  const baseScript = `const x = 1;\n${TRAFFIC_LENS_START}\nconst TRAFFIC_LENS_RULES = [\n];\n${TRAFFIC_LENS_END}\nfunction main(config) { return config; }\n`

  it('builds normalized Clash rules', () => {
    expect(buildClashRule('IP-CIDR', '47.92.1.2', 'DIRECT')).toBe(
      'IP-CIDR,47.92.1.2/32,DIRECT,no-resolve',
    )
    expect(buildClashRule('DOMAIN-SUFFIX', 'https://sub.aliyun.com/foo', 'DIRECT')).toBe(
      'DOMAIN-SUFFIX,sub.aliyun.com,DIRECT',
    )
    expect(buildClashRule('PROCESS-NAME', 'ssh.exe', 'DIRECT')).toBe(
      'PROCESS-NAME,ssh.exe,DIRECT',
    )
  })

  it('upserts, deduplicates, parses, matches, and removes rules', () => {
    const added = upsertTrafficLensRule(baseScript, 'DOMAIN-SUFFIX', 'example.com', 'DIRECT')
    expect(added.rules).toEqual(['DOMAIN-SUFFIX,example.com,DIRECT'])
    expect(parseTrafficLensRules(added.nextContent)).toEqual(added.rules)

    const updated = upsertTrafficLensRule(added.nextContent, 'DOMAIN-SUFFIX', 'example.com', '🌐 通用代理')
    expect(updated.rules).toEqual(['DOMAIN-SUFFIX,example.com,🌐 通用代理'])

    const second = upsertTrafficLensRule(updated.nextContent, 'IP-CIDR', '47.92.1.2', 'DIRECT')
    expect(second.rules).toHaveLength(2)

    expect(
      matchesRule(makeConn('a', { host: 'api.example.com' }, ['DIRECT']), updated.rule),
    ).toBe(true)
    expect(
      matchesRule(makeConn('b', { destinationIP: '47.92.1.2' }, ['DIRECT']), second.rule),
    ).toBe(true)

    const removed = removeTrafficLensRule(second.nextContent, 0)
    expect(removed.removed).toBe('IP-CIDR,47.92.1.2/32,DIRECT,no-resolve')
    expect(parseTrafficLensRules(removed.nextContent)).toEqual([
      'DOMAIN-SUFFIX,example.com,🌐 通用代理',
    ])
  })

  it('defaults all process switches to OFF and round-trips Script.js cleanly', () => {
    expect(DEFAULT_PROCESS_SWITCHES.every((sw) => sw.enabled === false)).toBe(true)

    const withBlock = `${baseScript}${PROCESS_SWITCHES_START}\nconst TRAFFIC_LENS_PROCESS_SWITCHES = [];\n${PROCESS_SWITCHES_END}\n`
    const saved = saveProcessSwitchesToScript(withBlock, [
      {
        process: 'claude.exe',
        label: 'Claude Code',
        enabled: true,
        policy: '🇺🇲 美国Y01 | IEPL | x1.5',
        bypassCN: false,
      },
      {
        process: 'Cursor.exe',
        label: 'Cursor 编辑器',
        enabled: true,
        policy: '🇯🇵 日本Y01 | IEPL',
        bypassCN: true,
      },
    ])

    const parsed = parseProcessSwitches(saved)
    expect(parsed).toHaveLength(2)
    const merged = mergeProcessSwitches(parsed)
    const claude = merged.find((m) => m.process === 'claude.exe')
    const codex = merged.find((m) => m.process === 'codex.exe')
    const cursor = merged.find((m) => m.process === 'Cursor.exe')
    expect(claude?.enabled).toBe(true)
    expect(claude?.policy).toBe('🇺🇲 美国Y01 | IEPL | x1.5')
    expect(codex?.enabled).toBe(false)
    expect(cursor?.enabled).toBe(true)
    expect(cursor?.bypassCN).toBe(true)

    expect(matchesProcessName(makeConn('x', { process: 'Claude.exe' }, ['DIRECT']), 'claude.exe')).toBe(true)
    expect(matchesProcessName(makeConn('y', { process: 'codex.exe' }, ['DIRECT']), 'claude.exe')).toBe(false)

    // Graceful insertion when block doesn't exist yet
    const inserted = saveProcessSwitchesToScript(baseScript, [
      { process: 'git.exe', enabled: true, policy: 'DIRECT', bypassCN: false },
    ])
    expect(parseProcessSwitches(inserted)).toHaveLength(1)
  })

  it('defaults non-AI auto-failover to OFF and round-trips Script.js cleanly', () => {
    expect(DEFAULT_FAILOVER_CONFIG.nonAiAutoFailover).toBe(false)
    expect(parseFailoverConfig(baseScript)).toEqual({ nonAiAutoFailover: false })

    const withSwitches = `${baseScript}${PROCESS_SWITCHES_START}\nconst TRAFFIC_LENS_PROCESS_SWITCHES = [];\n${PROCESS_SWITCHES_END}\n`
    const inserted = saveFailoverConfigToScript(withSwitches, {
      nonAiAutoFailover: true,
    })
    expect(inserted).toContain(FAILOVER_CONFIG_START)
    expect(inserted).toContain(FAILOVER_CONFIG_END)
    expect(parseFailoverConfig(inserted)).toEqual({ nonAiAutoFailover: true })

    const turnedOff = saveFailoverConfigToScript(inserted, {
      nonAiAutoFailover: false,
    })
    expect(parseFailoverConfig(turnedOff)).toEqual({ nonAiAutoFailover: false })

    const malformed = `${FAILOVER_CONFIG_START}\nconst TRAFFIC_LENS_FAILOVER = { bad json };\n${FAILOVER_CONFIG_END}`
    expect(parseFailoverConfig(malformed)).toEqual({ nonAiAutoFailover: false })
  })
})

describe('traffic-lens false-positive suppression (keeps real AI risk alerts)', () => {
  const codexDesktopPath =
    'C:\\Program Files\\WindowsApps\\OpenAI.Codex_26.1215.8310.0_x64__2p2nqsd0c76g0\\app\\ChatGPT.exe'

  it('classifies YouTube avatars (yt3.googleusercontent.com) and Prime Video CDN as streaming without AI risk', () => {
    const yt = classifyTrafficConnection(
      makeConn(
        'yt-avatar',
        { process: 'chrome.exe', host: 'yt3.googleusercontent.com' },
        ['香港05-海外中转|油管免广', '🎬 流媒体'],
        'GeoSite',
      ),
      true,
    )
    expect(yt.groupId).toBe('streaming')
    expect(yt.isAiRisk).toBe(false)

    const pv = classifyTrafficConnection(
      makeConn(
        'pv-dash',
        { process: 'chrome.exe', host: 'vod-dash.main.amazon.pv-cdn.net' },
        ['香港05-海外中转|油管免广', '🎬 流媒体'],
        'DomainSuffix',
      ),
      true,
    )
    expect(pv.groupId).toBe('streaming')
    expect(pv.isAiRisk).toBe(false)
  })

  it('classifies gemini-api-docs-mcp.dev as mcp', () => {
    const mcp = classifyTrafficConnection(
      makeConn(
        'gem-mcp',
        { process: 'language_server.exe', host: 'gemini-api-docs-mcp.dev' },
        ['US01-ATT', '🤖 AI 专用'],
        'DomainSuffix',
      ),
      true,
    )
    expect(mcp.groupId).toBe('mcp')
    expect(mcp.isAiRisk).toBe(false)
  })

  it('suppresses false AI risk for non-AI sites inside ChatGPT.exe / Antigravity.exe built-in browsers', () => {
    const qqMusic = classifyTrafficConnection(
      makeConn(
        'qq-music',
        {
          process: 'ChatGPT.exe',
          processPath: codexDesktopPath,
          host: 'y.qq.com',
        },
        ['DIRECT'],
        'DomainSuffix',
      ),
      true,
    )
    expect(qqMusic.groupId).toBe('browser_other')
    expect(qqMusic.isAiRisk).toBe(false)

    const figma = classifyTrafficConnection(
      makeConn(
        'figma',
        {
          process: 'ChatGPT.exe',
          processPath: codexDesktopPath,
          host: 'www.figma.com',
        },
        ['美国1|CF优选|电信联通推荐', '🎯 漏网之鱼'],
        'Match',
      ),
      true,
    )
    expect(figma.groupId).toBe('browser_other')
    expect(figma.isAiRisk).toBe(false)

    const agDomestic = classifyTrafficConnection(
      makeConn(
        'ag-cn',
        { process: 'Antigravity.exe', host: 'www.baidu.com' },
        ['DIRECT'],
        'GeoSite',
      ),
      true,
    )
    expect(agDomestic.groupId).toBe('browser_other')
    expect(agDomestic.isAiRisk).toBe(false)
  })

  it('keeps real AI risk alerts for AI domains, empty-rule direct mode, and pure CLI/backend processes', () => {
    const chatgptDirect = classifyTrafficConnection(
      makeConn(
        'cg-direct',
        {
          process: 'ChatGPT.exe',
          processPath: codexDesktopPath,
          host: 'chatgpt.com',
        },
        ['DIRECT'],
        'DomainSuffix',
      ),
      true,
    )
    expect(chatgptDirect.groupId).toBe('codex')
    expect(chatgptDirect.isAiRisk).toBe(true)

    const nelDirect = classifyTrafficConnection(
      makeConn(
        'nel-direct',
        {
          process: 'ChatGPT.exe',
          processPath: codexDesktopPath,
          host: 'a.nel.cloudflare.com',
        },
        ['DIRECT'],
        'DomainSuffix',
      ),
      true,
    )
    expect(nelDirect.groupId).toBe('codex')
    expect(nelDirect.isAiRisk).toBe(true)

    const modeDirectEmptyRule = classifyTrafficConnection(
      makeConn(
        'mode-direct',
        {
          process: 'ChatGPT.exe',
          processPath: codexDesktopPath,
          host: 'y.qq.com',
        },
        ['DIRECT'],
        '',
      ),
      true,
    )
    expect(modeDirectEmptyRule.groupId).toBe('codex')
    expect(modeDirectEmptyRule.isAiRisk).toBe(true)

    for (const proc of ['claude.exe', 'codex.exe', 'language_server.exe']) {
      const cliDirect = classifyTrafficConnection(
        makeConn(
          `cli-${proc}`,
          { process: proc, host: 'example.com' },
          ['DIRECT'],
          'DomainSuffix',
        ),
        true,
      )
      expect(cliDirect.isAiRisk).toBe(true)
    }
  })
})
