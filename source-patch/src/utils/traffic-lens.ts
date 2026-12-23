export type TrafficRouteType = 'direct' | 'proxy' | 'reject'

export type TrafficIssueFilter = 'all' | 'match' | 'ai_risk' | 'large_long'

export const LARGE_TRAFFIC_THRESHOLD_BYTES = 50 * 1024 * 1024
export const LONG_CONN_MIN_DURATION_MS = 30_000

export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return ''
  const totalSec = Math.floor(ms / 1000)
  if (totalSec < 60) return `${totalSec}s`
  const totalMin = Math.floor(totalSec / 60)
  const sec = totalSec % 60
  if (totalMin < 60) return sec > 0 ? `${totalMin}m${sec}s` : `${totalMin}m`
  const hours = Math.floor(totalMin / 60)
  const min = totalMin % 60
  return min > 0 ? `${hours}h${min}m` : `${hours}h`
}

export type TrafficRuleMatchType =
  | 'DOMAIN-SUFFIX'
  | 'DOMAIN'
  | 'PROCESS-NAME'
  | 'IP-CIDR'

export interface PresetTrafficGroup {
  id: string
  label: string
}

export const PRESET_GROUPS: readonly PresetTrafficGroup[] = [
  { id: 'antigravity', label: '反重力 Antigravity' },
  { id: 'claude', label: 'Claude Code' },
  { id: 'codex', label: 'Codex / OpenAI' },
  { id: 'vscode', label: 'VS Code & 插件' },
  { id: 'mcp', label: 'MCP 服务' },
  { id: 'streaming', label: '🎬 流媒体' },
  { id: 'social', label: '💬 海外社交' },
  { id: 'gaming', label: '🎮 游戏平台' },
  { id: 'cloud_ssh', label: '阿里云 / 腾讯云 / SSH' },
  { id: 'browser_bilibili', label: '浏览器 · B站' },
  { id: 'browser_douyin', label: '浏览器 · 抖音' },
  { id: 'browser_xhs', label: '浏览器 · 小红书' },
  { id: 'download_dev', label: '下载 / Git / 包管理' },
  { id: 'browser_other', label: '浏览器 · 其他网页' },
  { id: 'other', label: '其他应用' },
] as const

export interface TrafficLensFilterState {
  viewTab: 'connections' | 'processes'
  selectedGroup: string
  routeFilter: 'all' | TrafficRouteType
  scopeFilter: 'all' | 'active'
  issueFilter: TrafficIssueFilter
  search: string
}

export const TRAFFIC_LENS_FILTER_STORAGE_KEY =
  'clash-verge:traffic-lens:filters:v1'

export const DEFAULT_TRAFFIC_LENS_FILTERS: TrafficLensFilterState = {
  viewTab: 'connections',
  selectedGroup: 'all',
  routeFilter: 'all',
  scopeFilter: 'all',
  issueFilter: 'all',
  search: '',
}

const VALID_GROUP_IDS = new Set([
  'all',
  ...PRESET_GROUPS.map((g) => g.id),
])

export function loadTrafficLensFilters(
  storage?: Pick<Storage, 'getItem'>,
): TrafficLensFilterState {
  const store =
    storage ??
    (typeof window !== 'undefined' && window.localStorage
      ? window.localStorage
      : undefined)
  if (!store) return { ...DEFAULT_TRAFFIC_LENS_FILTERS }
  try {
    const raw = store.getItem(TRAFFIC_LENS_FILTER_STORAGE_KEY)
    if (!raw) return { ...DEFAULT_TRAFFIC_LENS_FILTERS }
    const parsed = JSON.parse(raw) as Partial<TrafficLensFilterState>
    const viewTab =
      parsed.viewTab === 'processes' ? 'processes' : 'connections'
    const selectedGroup =
      typeof parsed.selectedGroup === 'string' &&
      VALID_GROUP_IDS.has(parsed.selectedGroup)
        ? parsed.selectedGroup
        : 'all'
    const routeFilter =
      parsed.routeFilter === 'proxy' ||
      parsed.routeFilter === 'direct' ||
      parsed.routeFilter === 'reject'
        ? parsed.routeFilter
        : 'all'
    const scopeFilter = parsed.scopeFilter === 'active' ? 'active' : 'all'
    const issueFilter: TrafficIssueFilter =
      parsed.issueFilter === 'match' ||
      parsed.issueFilter === 'ai_risk' ||
      parsed.issueFilter === 'large_long'
        ? parsed.issueFilter
        : 'all'
    const search = typeof parsed.search === 'string' ? parsed.search : ''
    return {
      viewTab,
      selectedGroup,
      routeFilter,
      scopeFilter,
      issueFilter,
      search,
    }
  } catch {
    return { ...DEFAULT_TRAFFIC_LENS_FILTERS }
  }
}

export function saveTrafficLensFilters(
  state: TrafficLensFilterState,
  storage?: Pick<Storage, 'setItem'>,
): void {
  const store =
    storage ??
    (typeof window !== 'undefined' && window.localStorage
      ? window.localStorage
      : undefined)
  if (!store) return
  try {
    store.setItem(TRAFFIC_LENS_FILTER_STORAGE_KEY, JSON.stringify(state))
  } catch {
    // ignore storage quota errors
  }
}

export interface ClassifiedConnection {
  id: string
  groupId: string
  groupLabel: string
  process: string
  processPath: string
  host: string
  destinationIP: string
  destinationPort: string
  targetAddr: string
  network: string
  chains: string[]
  exitNode: string
  strategyGroup: string
  routeType: TrafficRouteType
  rule: string
  rulePayload: string
  upload: number
  download: number
  totalBytes: number
  start: string
  durationMs: number
  active: boolean
  isFallback: boolean
  isAiRisk: boolean
  isLargeLongConn: boolean
  raw: IConnectionsItem
}

export const TRAFFIC_LENS_START = '// === TRAFFIC_LENS_RULES_START ==='
export const TRAFFIC_LENS_END = '// === TRAFFIC_LENS_RULES_END ==='

export const PROCESS_SWITCHES_START = '// === TRAFFIC_LENS_PROCESS_SWITCHES_START ==='
export const PROCESS_SWITCHES_END = '// === TRAFFIC_LENS_PROCESS_SWITCHES_END ==='

export const FAILOVER_CONFIG_START = '// === TRAFFIC_LENS_FAILOVER_START ==='
export const FAILOVER_CONFIG_END = '// === TRAFFIC_LENS_FAILOVER_END ==='

export interface TrafficLensFailoverConfig {
  nonAiAutoFailover: boolean
}

export const DEFAULT_FAILOVER_CONFIG: TrafficLensFailoverConfig = {
  nonAiAutoFailover: false,
}

export interface ProcessProxySwitch {
  process: string
  label?: string
  enabled: boolean
  policy: string
  bypassCN: boolean
}

export const DEFAULT_PROCESS_SWITCHES: readonly ProcessProxySwitch[] = [
  { process: 'Antigravity.exe', label: '反重力主程序', enabled: false, policy: '🤖 AI 专用', bypassCN: false },
  { process: 'language_server_windows_x64.exe', label: '反重力 AI 后端', enabled: false, policy: '🤖 AI 专用', bypassCN: false },
  { process: 'claude.exe', label: 'Claude Code', enabled: false, policy: '🤖 AI 专用', bypassCN: false },
  { process: 'codex.exe', label: 'Codex CLI', enabled: false, policy: '🤖 AI 专用', bypassCN: false },
  { process: 'Code.exe', label: 'VS Code', enabled: false, policy: '🤖 AI 专用', bypassCN: true },
  { process: 'chrome.exe', label: 'Chrome 浏览器', enabled: false, policy: '🌐 通用代理', bypassCN: true },
  { process: 'msedge.exe', label: 'Edge 浏览器', enabled: false, policy: '🌐 通用代理', bypassCN: true },
  { process: 'ssh.exe', label: 'SSH 客户端', enabled: false, policy: 'DIRECT', bypassCN: false },
  { process: 'git.exe', label: 'Git', enabled: false, policy: '📥 海外下载', bypassCN: true },
  { process: 'curl.exe', label: 'curl 下载', enabled: false, policy: '📥 海外下载', bypassCN: true },
  { process: 'node.exe', label: 'Node.js / MCP', enabled: false, policy: '🌐 通用代理', bypassCN: true },
  { process: 'python.exe', label: 'Python / MCP', enabled: false, policy: '🌐 通用代理', bypassCN: true },
] as const

const AI_RISK_GROUP_IDS = new Set(['antigravity', 'claude', 'codex'])

const VSCODE_AI_RISK_HOST_REGEX =
  /(?:^|\.)(githubcopilot\.com|copilot\.github\.com|copilot-proxy\.githubusercontent\.com|copilot-telemetry\.githubusercontent\.com|origin-tracker\.githubusercontent\.com|vscode-auth\.github\.com|cursor\.sh|cursor\.com|windsurf\.com|codeium\.com)$/i

const AI_RISK_NODE_ZH_REGEX = /香港|港|澳门|澳|俄罗斯|俄|乌克兰|乌|印度|中国|Hong\s*Kong|Macau|Russia|Ukraine|India|China/i
const AI_RISK_NODE_CODE_REGEX = /(?:^|[^A-Za-z])(HK|HKT|MO|RU|UA|IN|CN|BY|KP|IR|CU|SY|VE)(?:[^A-Za-z]|$)/

const AI_DESKTOP_SHELL_PROC_REGEX = /^(chatgpt|antigravity)(\.exe)?$/i
const AI_SUSPECT_HOST_REGEX =
  /anthropic|claude|openai|chatgpt|oaiusercontent|oaistatic|antigravity|gemini|deepmind|googleapis|gstatic|google\.com|google\.cn|\.goog$|githubcopilot|statsig|arkoselabs|auth0|turnstile|hcaptcha|sentry\.io|datadoghq/i

const SHARED_AUTH_TELEMETRY_REGEX =
  /auth0\.com|arkoselabs\.com|funcaptcha\.com|challenges\.cloudflare\.com|turnstile\.cloudflare\.com|cloudflareinsights\.com|nel\.cloudflare\.com|hcaptcha\.com|clerk\.com|clerk\.dev|clerk\.accounts\.dev|okta\.com|oktacdn\.com|workos\.com|workoscdn\.com|stytch\.com|statsig\.com|statsigapi\.net|featuregates\.org|featureassets\.org|prodregistryv2\.org|sentry\.io|intercom\.io|intercomcdn\.com|intercomassets\.com|stripe\.com|stripe\.network|stripecdn\.com|segment\.io|segment\.com|datadoghq\.com|datadoghq\.eu|honeycomb\.io|launchdarkly\.com|posthog\.com|amplitude\.com|mixpanel\.com/i

const GOOGLE_CORE_IP_REGEX =
  /^(142\.25[01]\.|172\.217\.|172\.253\.|216\.58\.|216\.239\.|74\.125\.|64\.233\.|108\.177\.)/

function isPrivateOrLocalTarget(host: string, ip: string): boolean {
  const h = host.toLowerCase()
  if (
    h === 'localhost' ||
    h.endsWith('.local') ||
    h.endsWith('.localhost') ||
    h === '127.0.0.1'
  ) {
    return true
  }
  const target = ip || h
  if (!target) return false
  if (target === '::1' || /^fe80:/i.test(target) || /^fc00:/i.test(target)) {
    return true
  }
  return /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|0\.0\.0\.0)/.test(
    target,
  )
}

export function classifyTrafficConnection(
  conn: IConnectionsItem,
  active: boolean,
  nowMs = Date.now(),
): ClassifiedConnection {
  const meta = conn.metadata || {}
  const processName = String(meta.process || '').trim()
  const processPath = String(meta.processPath || '').trim()
  const host = String(meta.host || '').trim()
  const destinationIP = String(meta.destinationIP || '').trim()
  const destinationPort = String(meta.destinationPort || '').trim()
  const network = String(meta.network || 'tcp').toUpperCase()
  const chains = Array.isArray(conn.chains) ? conn.chains.map(String) : []
  const exitNode = chains[0] || ''
  const strategyGroup = chains.length > 1 ? chains[chains.length - 1] : exitNode
  const rule = String(conn.rule || '')
  const rulePayload = String(conn.rulePayload || '')

  let routeType: TrafficRouteType = 'proxy'
  if (exitNode === 'DIRECT') {
    routeType = 'direct'
  } else if (/^REJECT/i.test(exitNode)) {
    routeType = 'reject'
  }

  let groupId = 'other'
  const procAndPath = `${processName} ${processPath}`

  // Priority 1: Unambiguous domain & port checks (so child processes or browser tabs classify by destination).
  // Streaming MUST be checked before Google/Antigravity so YouTube/googlevideo/ytimg/yt3.ggpht classify as streaming.
  if (
    /bilibili\.com|bilivideo\.|hdslb\.com|b23\.tv|acgvideo\.com|biliapi\.|biligame\./i.test(
      host,
    )
  ) {
    groupId = 'browser_bilibili'
  } else if (
    /douyin\.com|douyinpic\.com|douyinvod\.com|douyincdn\.com|douyinstatic\.com|iesdouyin\.com|bytedance\.com|byteimg\.com|bytecdn\.cn|byted-static\.com|snssdk\.com|zijieapi\.com|toutiao\.com|toutiaopic\.com|bdurl\.net|pstatp\.com|amemv\.com|ixigua\.com/i.test(
      host,
    )
  ) {
    groupId = 'browser_douyin'
  } else if (/xiaohongshu\.com|xhscdn\.com|xhslink\.com|rednote\.com/i.test(host)) {
    groupId = 'browser_xhs'
  } else if (
    /(?:^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com|googlevideo\.com|ytimg\.com|yt3\.ggpht\.com|yt3\.googleusercontent\.com|youtubei\.googleapis\.com|netflix\.com|nflxvideo\.net|nflximg\.[^.]+|nflxext\.com|nflxso\.net|disneyplus\.com|disney-plus\.net|dssott\.com|bamgrid\.com|spotify\.com|spotifycdn\.com|scdn\.co|tiktok\.com|tiktokv\.com|tiktokcdn\.com|byteoversea\.com|twitch\.tv|twitchcdn\.net|ttvnw\.net|jtvnw\.net|hbo\.com|hbomax\.com|max\.com|hulu\.com|huluim\.com|primevideo\.com|pv-cdn\.net|aiv-cdn\.net|aiv-delivery\.net|crunchyroll\.com|vimeo\.com|vimeocdn\.com|nicovideo\.jp|abema\.tv|dailymotion\.com|emby\.media|tv\.apple\.com|viu\.com|bahamut\.com\.tw|gamer\.com\.tw|pornhub\.com|phncdn\.com|xvideos\.com|missav\.com|jable\.tv|iwara\.tv)$/i.test(
      host,
    )
  ) {
    groupId = 'streaming'
  } else if (
    /(?:^|\.)(t\.me|t\.co|telegram\.org|telegram\.me|telesco\.pe|discord\.com|discordapp\.com|discordapp\.net|discord\.gg|discord\.media|discordstatus\.com|x\.com|twitter\.com|twimg\.com|reddit\.com|redd\.it|redditstatic\.com|redditmedia\.com|instagram\.com|cdninstagram\.com|facebook\.com|fb\.com|fbcdn\.net|messenger\.com|threads\.net|whatsapp\.com|whatsapp\.net|line\.me|line-scdn\.net|line-apps\.com|bsky\.app|bsky\.social|linkedin\.com|licdn\.com|pinterest\.com|pinimg\.com)$/i.test(
      host,
    )
  ) {
    groupId = 'social'
  } else if (
    /(?:^|\.)(steampowered\.com|steamcommunity\.com|steamstatic\.com|steamcontent\.com|steamserver\.net|steamgames\.com|epicgames\.com|unrealengine\.com|riotgames\.com|leagueoflegends\.com|valorant\.com|battle\.net|blizzard\.com|ea\.com|origin\.com|ubisoft\.com|ubi\.com|playstation\.com|playstation\.net|xbox\.com|xboxlive\.com|nintendo\.com|nintendo\.net|hoyoverse\.com|mihoyo\.com|roblox\.com|minecraft\.net|mojang\.com|nexusmods\.com|curseforge\.com)$/i.test(
      host,
    )
  ) {
    groupId = 'gaming'
  } else if (
    /(?:^|\.)(context7\.com|modelcontextprotocol\.io|smithery\.ai|glama\.ai|mcp\.so|gemini-api-docs-mcp\.dev)$/i.test(
      host,
    )
  ) {
    groupId = 'mcp'
  } else if (
    // Priority 2: Exclusive AI / Dev domains (separated cleanly)
    /(?:^|\.)(anthropic\.com|claude\.ai|claude\.com|clau\.de|claudeusercontent\.com|claude\.gg|beyondwickedmapping\.org|servd-anthropic-website\.b-cdn\.net)$/i.test(
      host,
    )
  ) {
    groupId = 'claude'
  } else if (
    /(?:^|\.)(openai\.com|chatgpt\.com|chat\.com|oaistatic\.com|oaiusercontent\.com|openaicom\.imgix\.net|openaicom-api-bdcpf8c6d2e9atf6\.z01\.azurefd\.net|openaicomproductionae4b\.blob\.core\.windows\.net|production-openaicom-storage\.azureedge\.net|sora\.com|openai\.azure\.com|livekit\.cloud|openai-api\.arkoselabs\.com|auth0\.openai\.com)$/i.test(
      host,
    )
  ) {
    groupId = 'codex'
  } else if (
    /\.goog$|^google$|(?:^|\.)(antigravity\.google|antigravity-unleash\.goog|googleapis\.com|googleapis\.cn|google\.com|google\.cn|google\.com\.hk|google\.co\.jp|google\.com\.sg|google\.com\.tw|google\.co\.uk|gstatic\.com|gstatic\.cn|googleusercontent\.com|googlesource\.com|g\.co|goo\.gl|gvt[1-3]\.com|ggpht\.com|withgoogle\.com|widevine\.com|deepmind\.com|deepmind\.google|ai\.google\.dev|labs\.google|recaptcha\.net|1e100\.net|firebaseio\.com|firebaseapp\.com|web\.app|appspot\.com|run\.app|cloudfunctions\.net|pkg\.dev)$/i.test(
      host,
    )
  ) {
    groupId = 'antigravity'
  } else if (
    /(?:^|\.)(githubcopilot\.com|copilot\.github\.com|copilot-proxy\.githubusercontent\.com|copilot-telemetry\.githubusercontent\.com|origin-tracker\.githubusercontent\.com|vscode-auth\.github\.com|vscode\.dev|default\.exp-tas\.com|az764295\.vo\.msecnd\.net|vscode\.blob\.core\.windows\.net|tunnels\.api\.visualstudio\.com|visualstudio\.com|vsassets\.io|vscode-cdn\.net|vscode-unpkg\.net|cursor\.sh|cursor\.com|windsurf\.com|codeium\.com|open-vsx\.org)$/i.test(
      host,
    ) ||
    /vscode/i.test(host)
  ) {
    groupId = 'vscode'
  } else if (SHARED_AUTH_TELEMETRY_REGEX.test(host)) {
    // Priority 3: Shared auth/captcha/telemetry/billing domains — attribute by process/path FIRST
    if (/claude|anthropic/i.test(procAndPath)) {
      groupId = 'claude'
    } else if (/codex|openai/i.test(procAndPath)) {
      groupId = 'codex'
    } else if (/(^|[^a-z])(code|code-insiders|cursor|windsurf)(\.exe)?([^a-z]|$)/i.test(processName) || /\\(cursor|windsurf|microsoft vs code)\\/i.test(processPath)) {
      groupId = 'vscode'
    } else if (/antigravity|language_server/i.test(procAndPath)) {
      groupId = 'antigravity'
    } else if (/claude|anthropic/i.test(host)) {
      groupId = 'claude'
    } else if (/openai|chatgpt/i.test(host)) {
      groupId = 'codex'
    } else {
      groupId = 'antigravity'
    }
  } else if (
    // Priority 4: Cloud/SSH & Dev downloads
    destinationPort === '22' ||
    /(?:^|\.)(aliyun\.com|aliyuncs\.com|alicdn\.com|alidns\.com|alibabacloud\.com|tencent\.com|myqcloud\.com|qcloud\.com|qcloudcdn\.com|huaweicloud\.com|hwdns\.net|baidubce\.com|volcengine\.com|ucloud\.cn|qiniu\.com|qiniucdn\.com|jdcloud\.com|ctyun\.cn|bt\.cn)$/i.test(
      host,
    )
  ) {
    groupId = 'cloud_ssh'
  } else if (
    /(?:^|\.)(github\.com|githubusercontent\.com|githubassets\.com|github\.io|gh-proxy\.com|gh-proxy\.org|npmjs\.org|npmjs\.com|yarnpkg\.com|pnpm\.io|pypi\.org|pythonhosted\.org|huggingface\.co|hf\.co|docker\.io|docker\.com|ghcr\.io|gcr\.io|crates\.io|rust-lang\.org|rsproxy\.cn|golang\.org|proxy\.golang\.org|gopkg\.in|maven\.org|gradle\.org|nuget\.org|rubygems\.org|jsdelivr\.net|unpkg\.com|npmmirror\.com|tuna\.tsinghua\.edu\.cn|ustc\.edu\.cn|gitee\.com|gitlab\.com|bitbucket\.org)$/i.test(
      host,
    )
  ) {
    groupId = 'download_dev'
  } else if (/mcp|sculta|context7|agy-fast/i.test(procAndPath)) {
    // Priority 5: Process / processPath & pure-IP Google fallback
    groupId = 'mcp'
  } else if (
    // Built-in browser shells (ChatGPT.exe / Antigravity.exe) visiting clearly non-AI websites
    // via an explicit rule (e.g., qq.com DIRECT, or third-party design sites like figma.com in ChatGPT.exe)
    AI_DESKTOP_SHELL_PROC_REGEX.test(processName) &&
    host &&
    !AI_SUSPECT_HOST_REGEX.test(host) &&
    ((routeType === 'direct' && rule.trim().length > 0) ||
      (/^chatgpt(\.exe)?$/i.test(processName) && routeType === 'proxy'))
  ) {
    groupId = 'browser_other'
  } else if (
    /antigravity|language_server/i.test(processName) ||
    (!host && GOOGLE_CORE_IP_REGEX.test(destinationIP))
  ) {
    groupId = 'antigravity'
  } else if (
    /^claude(\.exe)?$/i.test(processName) ||
    /claude|anthropic/i.test(processPath)
  ) {
    groupId = 'claude'
  } else if (
    /^codex(\.exe)?$/i.test(processName) ||
    /codex|openai/i.test(processPath)
  ) {
    groupId = 'codex'
  } else if (
    /^(code|code-insiders|cursor|windsurf)(\.exe)?$/i.test(processName)
  ) {
    groupId = 'vscode'
  } else if (
    /^(telegram|discord|whatsapp|slack)(\.exe)?$/i.test(processName)
  ) {
    groupId = 'social'
  } else if (
    /^(steam|steamwebhelper|epicgameslauncher|battle\.net|riotclient.*|eadesktop|upc|wegame)(\.exe)?$/i.test(
      processName,
    )
  ) {
    groupId = 'gaming'
  } else if (/^(spotify|emby.*)(\.exe)?$/i.test(processName)) {
    groupId = 'streaming'
  } else if (/^bilibili(\.exe)?$/i.test(processName)) {
    groupId = 'browser_bilibili'
  } else if (/^douyin(\.exe)?$/i.test(processName)) {
    groupId = 'browser_douyin'
  } else if (
    /^(ssh|scp|sftp|putty|winscp|xshell|finalshell|termius|mobaxterm|electerm|tabby|windterm|navicat|dbeaver)(\.exe)?$/i.test(
      processName,
    )
  ) {
    groupId = 'cloud_ssh'
  } else if (
    /^(git|git-remote-https|curl|wget|aria2c|idm|idman|thunder|xunlei|motrix|qbittorrent|npm|pnpm|yarn|pip|uv|cargo|rustup|go|winget|scoop|choco|conda)(\.exe)?$/i.test(
      processName,
    )
  ) {
    groupId = 'download_dev'
  } else if (
    /^(chrome|msedge|firefox|brave|opera|arc|vivaldi|ucbrowser|360chrome|qqbrowser|quark|centbrowser)(\.exe)?$/i.test(
      processName,
    )
  ) {
    groupId = 'browser_other'
  }

  const isFallback = /^match$/i.test(rule) || strategyGroup === '🎯 漏网之鱼'
  const viaAiGroup = chains.includes('🤖 AI 专用')
  const isFallbackOutsideAi = isFallback && !viaAiGroup
  const isRiskyExitNode =
    routeType === 'proxy' &&
    (AI_RISK_NODE_ZH_REGEX.test(exitNode) ||
      AI_RISK_NODE_CODE_REGEX.test(exitNode))
  const isAiRiskScope =
    AI_RISK_GROUP_IDS.has(groupId) ||
    (groupId === 'vscode' && VSCODE_AI_RISK_HOST_REGEX.test(host))
  const isAiRisk =
    isAiRiskScope &&
    !isPrivateOrLocalTarget(host, destinationIP) &&
    (routeType === 'direct' || isFallbackOutsideAi || isRiskyExitNode)

  const upload = Number(conn.upload || 0)
  const download = Number(conn.download || 0)
  const totalBytes = upload + download
  const start = String(conn.start || '')
  const startMs = start ? Date.parse(start) : Number.NaN
  const durationMs =
    active && Number.isFinite(startMs) ? Math.max(0, nowMs - startMs) : 0
  const isLargeLongConn =
    active &&
    routeType === 'proxy' &&
    totalBytes >= LARGE_TRAFFIC_THRESHOLD_BYTES &&
    durationMs >= LONG_CONN_MIN_DURATION_MS

  const groupMeta =
    PRESET_GROUPS.find((g) => g.id === groupId) ??
    PRESET_GROUPS[PRESET_GROUPS.length - 1]

  return {
    id: String(
      conn.id || `${processName}|${host || destinationIP}:${destinationPort}`,
    ),
    groupId,
    groupLabel: groupMeta.label,
    process: processName,
    processPath,
    host,
    destinationIP,
    destinationPort,
    targetAddr: host || destinationIP || '-',
    network,
    chains,
    exitNode,
    strategyGroup,
    routeType,
    rule,
    rulePayload,
    upload,
    download,
    totalBytes,
    start,
    durationMs,
    active,
    isFallback,
    isAiRisk,
    isLargeLongConn,
    raw: conn,
  }
}

export function extractRootDomain(host: string): string {
  const cleaned = host.trim().toLowerCase()
  if (!cleaned || /^\d+\.\d+\.\d+\.\d+$/.test(cleaned) || cleaned.includes(':')) {
    return ''
  }
  const parts = cleaned.split('.').filter(Boolean)
  if (parts.length <= 2) return cleaned
  const s2 = parts.slice(-2).join('.')
  const multiPartTlds = new Set([
    'com.cn',
    'net.cn',
    'org.cn',
    'gov.cn',
    'edu.cn',
    'co.jp',
    'co.uk',
  ])
  if (multiPartTlds.has(s2) && parts.length >= 3) {
    return parts.slice(-3).join('.')
  }
  return s2
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function getManagedBlockRegex(): RegExp {
  return new RegExp(
    `${escapeRegExp(TRAFFIC_LENS_START)}[\\s\\S]*?${escapeRegExp(TRAFFIC_LENS_END)}`,
  )
}

export function parseTrafficLensRules(scriptContent: string): string[] {
  const match = scriptContent.match(getManagedBlockRegex())
  if (!match) return []
  const block = match[0]
  const arrMatch = block.match(/const\s+TRAFFIC_LENS_RULES\s*=\s*\[([\s\S]*?)\]/)
  if (!arrMatch) return []
  const rules: string[] = []
  const strRegex = /(['"])((?:\\.|(?!\1)[^\\])*)\1/g
  let m: RegExpExecArray | null
  while ((m = strRegex.exec(arrMatch[1])) !== null) {
    const val = m[2].replace(/\\"/g, '"').replace(/\\'/g, "'").trim()
    if (val) rules.push(val)
  }
  return rules
}

function formatManagedBlock(rules: string[]): string {
  const lines = [TRAFFIC_LENS_START, 'const TRAFFIC_LENS_RULES = [']
  for (const r of rules) {
    lines.push(`  ${JSON.stringify(r)},`)
  }
  lines.push('];', TRAFFIC_LENS_END)
  return lines.join('\n')
}

function writeManagedRules(scriptContent: string, rules: string[]): string {
  const block = formatManagedBlock(rules)
  const re = getManagedBlockRegex()
  if (re.test(scriptContent)) {
    return scriptContent.replace(re, block)
  }
  throw new Error(
    '当前全局扩展脚本缺少 TRAFFIC_LENS_RULES 标记区块，请先检查 Script.js 模板',
  )
}

export function buildClashRule(
  matchType: TrafficRuleMatchType,
  rawValue: string,
  rawPolicy: string,
): string {
  let value = rawValue.trim()
  const policy = rawPolicy.trim()
  if (!value) throw new Error('匹配值不能为空')
  if (!policy) throw new Error('目标策略不能为空')
  if (/[,\r\n]/.test(value) || /[,\r\n]/.test(policy)) {
    throw new Error('匹配值或策略不能包含逗号或换行符')
  }

  if (matchType === 'IP-CIDR') {
    const isV6 = value.includes(':')
    const ruleType = isV6 ? 'IP-CIDR6' : 'IP-CIDR'
    if (!value.includes('/')) {
      value = isV6 ? `${value}/128` : `${value}/32`
    }
    return `${ruleType},${value},${policy},no-resolve`
  }

  if (matchType === 'PROCESS-NAME') {
    return `PROCESS-NAME,${value},${policy}`
  }

  // Strip accidental protocol/path/port for domain rules
  value = value
    .replace(/^https?:\/\//i, '')
    .replace(/\/.*$/, '')
    .replace(/:\d+$/, '')
  return `${matchType},${value},${policy}`
}

function ruleKey(rawRule: string): string {
  const parts = rawRule.split(',').map((p) => p.trim())
  const type = (parts[0] || '').toUpperCase()
  const value = (parts[1] || '').toLowerCase()
  return `${type}|${value}`
}

export function upsertTrafficLensRule(
  scriptContent: string,
  matchType: TrafficRuleMatchType,
  value: string,
  policy: string,
): { nextContent: string; rule: string; rules: string[] } {
  const rule = buildClashRule(matchType, value, policy)
  const key = ruleKey(rule)
  const existing = parseTrafficLensRules(scriptContent)
  const idx = existing.findIndex((item) => ruleKey(item) === key)
  const rules = [...existing]
  if (idx >= 0) {
    rules[idx] = rule
  } else {
    rules.unshift(rule)
  }
  const nextContent = writeManagedRules(scriptContent, rules)
  return { nextContent, rule, rules }
}

export function removeTrafficLensRule(
  scriptContent: string,
  index: number,
): { nextContent: string; removed?: string; rules: string[] } {
  const existing = parseTrafficLensRules(scriptContent)
  if (index < 0 || index >= existing.length) {
    return { nextContent: scriptContent, rules: existing }
  }
  const rules = [...existing]
  const [removed] = rules.splice(index, 1)
  const nextContent = writeManagedRules(scriptContent, rules)
  return { nextContent, removed, rules }
}

export function matchesRule(conn: IConnectionsItem, rawRule: string): boolean {
  const parts = rawRule.split(',').map((p) => p.trim())
  const type = (parts[0] || '').toUpperCase()
  const val = (parts[1] || '').toLowerCase()
  if (!val) return false
  const meta = conn.metadata || {}
  const host = String(meta.host || '').toLowerCase()
  const proc = String(meta.process || '').toLowerCase()
  const ip = String(meta.destinationIP || '').toLowerCase()

  if (type === 'PROCESS-NAME') return proc === val
  if (type === 'DOMAIN') return host === val
  if (type === 'DOMAIN-SUFFIX') return host === val || host.endsWith(`.${val}`)
  if (type === 'IP-CIDR' || type === 'IP-CIDR6') {
    const baseIp = val.split('/')[0]
    return ip === baseIp
  }
  return false
}

export function matchesProcessName(
  conn: IConnectionsItem,
  processName: string,
): boolean {
  const target = processName.trim().toLowerCase()
  if (!target) return false
  return String(conn.metadata?.process || '').trim().toLowerCase() === target
}

function getProcessSwitchesBlockRegex(): RegExp {
  return new RegExp(
    `${escapeRegExp(PROCESS_SWITCHES_START)}[\\s\\S]*?${escapeRegExp(PROCESS_SWITCHES_END)}`,
  )
}

export function parseProcessSwitches(scriptContent: string): ProcessProxySwitch[] {
  const match = scriptContent.match(getProcessSwitchesBlockRegex())
  if (!match) return []
  const arrMatch = match[0].match(
    /const\s+TRAFFIC_LENS_PROCESS_SWITCHES\s*=\s*(\[[\s\S]*?\])\s*;/,
  )
  if (!arrMatch) return []
  try {
    const parsed = JSON.parse(arrMatch[1])
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
      .map((item) => ({
        process: String(item.process || '').trim(),
        label: item.label ? String(item.label).trim() : undefined,
        enabled: Boolean(item.enabled),
        policy: String(item.policy || 'DIRECT').trim(),
        bypassCN: Boolean(item.bypassCN),
      }))
      .filter((item) => item.process.length > 0)
  } catch {
    return []
  }
}

export function mergeProcessSwitches(
  saved: readonly ProcessProxySwitch[],
): ProcessProxySwitch[] {
  const savedMap = new Map<string, ProcessProxySwitch>()
  for (const s of saved) {
    const key = s.process.trim().toLowerCase()
    if (key) savedMap.set(key, s)
  }

  const merged: ProcessProxySwitch[] = DEFAULT_PROCESS_SWITCHES.map((def) => {
    const hit = savedMap.get(def.process.toLowerCase())
    if (!hit) return { ...def }
    savedMap.delete(def.process.toLowerCase())
    return {
      process: def.process,
      label: hit.label ?? def.label,
      enabled: Boolean(hit.enabled),
      policy: hit.policy || def.policy,
      bypassCN: Boolean(hit.bypassCN),
    }
  })

  for (const extra of savedMap.values()) {
    merged.push({ ...extra })
  }
  return merged
}

export function saveProcessSwitchesToScript(
  scriptContent: string,
  switches: readonly ProcessProxySwitch[],
): string {
  const cleanList = switches
    .filter((sw) => sw.process.trim().length > 0)
    .map((sw) => ({
      process: sw.process.trim(),
      ...(sw.label ? { label: sw.label.trim() } : {}),
      enabled: Boolean(sw.enabled),
      policy: sw.policy.trim() || 'DIRECT',
      bypassCN: Boolean(sw.bypassCN),
    }))

  const block = [
    PROCESS_SWITCHES_START,
    `const TRAFFIC_LENS_PROCESS_SWITCHES = ${JSON.stringify(cleanList, null, 2)};`,
    PROCESS_SWITCHES_END,
  ].join('\n')

  const re = getProcessSwitchesBlockRegex()
  if (re.test(scriptContent)) {
    return scriptContent.replace(re, block)
  }

  const rulesEndIdx = scriptContent.indexOf(TRAFFIC_LENS_END)
  if (rulesEndIdx !== -1) {
    const insertPos = rulesEndIdx + TRAFFIC_LENS_END.length
    return (
      scriptContent.slice(0, insertPos) +
      '\n\n' +
      block +
      scriptContent.slice(insertPos)
    )
  }

  throw new Error(
    '当前全局扩展脚本缺少 TRAFFIC_LENS_PROCESS_SWITCHES 标记区块，请先更新 Script.js',
  )
}

function getFailoverConfigBlockRegex(): RegExp {
  return new RegExp(
    `${escapeRegExp(FAILOVER_CONFIG_START)}[\\s\\S]*?${escapeRegExp(FAILOVER_CONFIG_END)}`,
  )
}

export function parseFailoverConfig(
  scriptContent: string,
): TrafficLensFailoverConfig {
  const match = scriptContent.match(getFailoverConfigBlockRegex())
  if (!match) return { ...DEFAULT_FAILOVER_CONFIG }
  const objMatch = match[0].match(
    /const\s+TRAFFIC_LENS_FAILOVER\s*=\s*(\{[\s\S]*?\})\s*;/,
  )
  if (!objMatch) return { ...DEFAULT_FAILOVER_CONFIG }
  try {
    const parsed = JSON.parse(objMatch[1]) as Record<string, unknown>
    return {
      nonAiAutoFailover: Boolean(parsed?.nonAiAutoFailover),
    }
  } catch {
    return { ...DEFAULT_FAILOVER_CONFIG }
  }
}

export function saveFailoverConfigToScript(
  scriptContent: string,
  config: TrafficLensFailoverConfig,
): string {
  const clean: TrafficLensFailoverConfig = {
    nonAiAutoFailover: Boolean(config.nonAiAutoFailover),
  }

  const block = [
    FAILOVER_CONFIG_START,
    `const TRAFFIC_LENS_FAILOVER = ${JSON.stringify(clean, null, 2)};`,
    FAILOVER_CONFIG_END,
  ].join('\n')

  const re = getFailoverConfigBlockRegex()
  if (re.test(scriptContent)) {
    return scriptContent.replace(re, block)
  }

  const switchesEndIdx = scriptContent.indexOf(PROCESS_SWITCHES_END)
  if (switchesEndIdx !== -1) {
    const insertPos = switchesEndIdx + PROCESS_SWITCHES_END.length
    return (
      scriptContent.slice(0, insertPos) +
      '\n\n' +
      block +
      scriptContent.slice(insertPos)
    )
  }

  const rulesEndIdx = scriptContent.indexOf(TRAFFIC_LENS_END)
  if (rulesEndIdx !== -1) {
    const insertPos = rulesEndIdx + TRAFFIC_LENS_END.length
    return (
      scriptContent.slice(0, insertPos) +
      '\n\n' +
      block +
      scriptContent.slice(insertPos)
    )
  }

  throw new Error(
    '当前全局扩展脚本缺少 TRAFFIC_LENS_FAILOVER 标记区块，请先更新 Script.js',
  )
}
