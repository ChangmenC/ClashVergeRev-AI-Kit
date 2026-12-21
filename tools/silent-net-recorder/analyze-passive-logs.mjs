import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'

const LOG_DIR = path.join(import.meta.dirname, 'logs')

function resolveScriptJs() {
  const candidates = [
    process.env.CLASH_SCRIPT_JS,
    process.env.APPDATA
      ? path.join(
          process.env.APPDATA,
          'io.github.clash-verge-rev.clash-verge-rev',
          'profiles',
          'Script.js',
        )
      : '',
    path.resolve(import.meta.dirname, '..', '..', 'config', 'Script.js'),
  ].filter(Boolean)
  return candidates.find((p) => fs.existsSync(p)) ?? candidates[0] ?? ''
}

const SCRIPT_JS = resolveScriptJs()

function getLocalDateStamp(now = new Date()) {
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function resolveLogFile(cliArg) {
  if (cliArg) return path.resolve(cliArg)
  const todayFile = path.join(LOG_DIR, `passive-${getLocalDateStamp()}.jsonl`)
  if (fs.existsSync(todayFile)) return todayFile
  if (!fs.existsSync(LOG_DIR)) return todayFile
  const files = fs
    .readdirSync(LOG_DIR)
    .filter((f) => f.endsWith('.jsonl'))
    .map((f) => ({
      full: path.join(LOG_DIR, f),
      mtime: fs.statSync(path.join(LOG_DIR, f)).mtimeMs,
    }))
    .sort((a, b) => b.mtime - a.mtime)
  return files[0]?.full ?? todayFile
}

function loadScriptRules() {
  if (!SCRIPT_JS || !fs.existsSync(SCRIPT_JS)) return []
  const code = fs.readFileSync(SCRIPT_JS, 'utf8')
  const sandbox = { console }
  vm.createContext(sandbox)
  vm.runInContext(code, sandbox)
  const out = sandbox.main(
    {
      proxies: [
        { name: 'US01-ATT', server: '2.3.4.5', type: 'ss', port: 443 },
        { name: 'HK01', server: '3.4.5.6', type: 'ss', port: 443 },
      ],
      tun: { enable: true },
    },
    'mock',
  )
  return Array.isArray(out?.rules) ? out.rules : []
}

function ipToInt(ip) {
  const parts = ip.split('.').map(Number)
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return null
  }
  return (((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3]) >>> 0
}

function matchesCidr(ip, cidr) {
  const [base, bitsStr] = cidr.split('/')
  const ipNum = ipToInt(ip)
  const baseNum = ipToInt(base)
  if (ipNum === null || baseNum === null) return false
  const bits = bitsStr === undefined ? 32 : Number(bitsStr)
  if (!Number.isInteger(bits) || bits < 0 || bits > 32) return false
  if (bits === 0) return true
  const mask = (0xffffffff << (32 - bits)) >>> 0
  return (ipNum & mask) === (baseNum & mask)
}

function simulateRule(rules, domain, ip, processName) {
  const d = String(domain || '').toLowerCase()
  const p = String(processName || '').toLowerCase()
  for (const r of rules) {
    const parts = r.split(',')
    const type = (parts[0] || '').toUpperCase()
    const val = parts[1] || ''
    const target = parts[2] || ''
    if (type === 'PROCESS-NAME' && p && p === val.toLowerCase()) {
      return { matched: `${type},${val}`, target }
    }
    if (type === 'DOMAIN' && d && d === val.toLowerCase()) {
      return { matched: `${type},${val}`, target }
    }
    if (type === 'DOMAIN-SUFFIX' && d) {
      const sfx = val.toLowerCase()
      if (d === sfx || d.endsWith(`.${sfx}`)) {
        return { matched: `${type},${val}`, target }
      }
    }
    if (type === 'IP-CIDR' && ip && matchesCidr(ip, val)) {
      return { matched: `${type},${val}`, target }
    }
  }
  return { matched: 'NONE_EXPLICIT', target: '⚠️ 未显式命中(需靠GeoSite/GeoIP/漏网之鱼)' }
}

function fmtDur(ms) {
  if (!ms || ms <= 0) return '0s'
  const s = Math.floor(ms / 1000)
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  const rs = s % 60
  if (m < 60) return rs ? `${m}m${rs}s` : `${m}m`
  return `${Math.floor(m / 60)}h${m % 60}m`
}

const FOCUS_PROC_REGEX =
  /^(antigravity|language_server|language_server_windows_x64|claude|codex|code|code-insiders|cursor|windsurf|node|python|ssh|git)(\.exe)?$/i

const filePath = resolveLogFile(process.argv[2])
if (!fs.existsSync(filePath)) {
  console.error(`未找到被动日志文件: ${filePath}`)
  console.error(`用法: node analyze-passive-logs.mjs [日志文件路径]`)
  process.exit(1)
}

const rules = loadScriptRules()
const lines = fs
  .readFileSync(filePath, 'utf8')
  .replace(/^\uFEFF/, '')
  .split(/\r?\n/)
  .filter((l) => l.trim().length > 0)

const vpnEvents = []
const dnsDomains = new Map()
const focusStats = new Map()
const unmatchedMap = new Map()
const pureIpMap = new Map()
const longConns = []
let parseErrors = 0
let connCount = 0

for (const line of lines) {
  let ev
  try {
    ev = JSON.parse(line)
  } catch {
    parseErrors += 1
    continue
  }

  if (ev.type === 'vpn_env') {
    vpnEvents.push(ev)
  } else if (ev.type === 'dns' && ev.domain) {
    if (!dnsDomains.has(ev.domain)) dnsDomains.set(ev.domain, new Set())
    for (const ip of ev.ips || []) dnsDomains.get(ev.domain).add(ip)
  } else if (ev.type === 'conn') {
    connCount += 1
    const proc = ev.process || '(unknown)'
    const domains = Array.isArray(ev.domains) && ev.domains.length > 0 ? ev.domains : []
    const primaryDomain = domains[0] || ''
    const sim = simulateRule(rules, primaryDomain, ev.remoteIP, proc)

    if (FOCUS_PROC_REGEX.test(proc)) {
      const target = primaryDomain || `${ev.remoteIP}:${ev.remotePort}`
      const k = `${proc}|${target}`
      const cur = focusStats.get(k) ?? {
        proc,
        target,
        domain: primaryDomain,
        count: 0,
        maxDurMs: 0,
        sim,
      }
      cur.count += 1
      cur.maxDurMs = Math.max(cur.maxDurMs, ev.durationMs || 0)
      focusStats.set(k, cur)
    }

    if (primaryDomain && sim.matched === 'NONE_EXPLICIT') {
      const k = `${proc}|${primaryDomain}`
      const cur = unmatchedMap.get(k) ?? { proc, domain: primaryDomain, count: 0, maxDurMs: 0 }
      cur.count += 1
      cur.maxDurMs = Math.max(cur.maxDurMs, ev.durationMs || 0)
      unmatchedMap.set(k, cur)
    }

    if (!primaryDomain && ev.remoteIP) {
      const k = `${proc}|${ev.remoteIP}:${ev.remotePort}`
      const cur = pureIpMap.get(k) ?? {
        proc,
        ip: ev.remoteIP,
        port: ev.remotePort,
        count: 0,
        maxDurMs: 0,
        sim,
      }
      cur.count += 1
      cur.maxDurMs = Math.max(cur.maxDurMs, ev.durationMs || 0)
      pureIpMap.set(k, cur)
    }

    if ((ev.durationMs || 0) >= 30_000) {
      longConns.push({
        proc,
        target: primaryDomain ? `${primaryDomain}:${ev.remotePort}` : `${ev.remoteIP}:${ev.remotePort}`,
        durationMs: ev.durationMs || 0,
        status: ev.status,
        simTarget: sim.target,
      })
    }
  }
}

console.log(`=== 静默被动网络日志分析 (对比 ${SCRIPT_JS || '未找到 Script.js'} | ${rules.length} 条规则) ===`)
console.log(`文件: ${filePath}`)
console.log(`总行数: ${lines.length} | DNS 域名: ${dnsDomains.size} | 连接事件: ${connCount} | 解析错误: ${parseErrors}`)

console.log(`\n=== 1. VPN / 网卡环境 (${vpnEvents.length} 条) ===`)
for (const v of vpnEvents.slice(-5)) {
  const ads = (v.adapters || []).map((a) => `${a.name}[${a.status}]: ${a.desc}`).join(' ; ')
  console.log(`  [${v.ts}] ${ads}`)
}

console.log(`\n=== 2. 重点开发工具流量画像 (${focusStats.size} 项) ===`)
for (const r of [...focusStats.values()].sort((a, b) => a.proc.localeCompare(b.proc) || b.count - a.count).slice(0, 80)) {
  console.log(`  [${r.proc}] ${r.target} (${r.count}x, max=${fmtDur(r.maxDurMs)}) => ${r.sim.target} [${r.sim.matched}]`)
}

console.log(`\n=== 3. ⚠️ 未显式命中 Script.js 规则的域名 Top 50 ===`)
const topUnmatched = [...unmatchedMap.values()].sort((a, b) => b.count - a.count).slice(0, 50)
if (topUnmatched.length === 0) {
  console.log('  (无)')
} else {
  for (const r of topUnmatched) {
    console.log(`  [${r.count}x | ${fmtDur(r.maxDurMs)}] ${r.proc} -> ${r.domain}`)
  }
}

console.log(`\n=== 4. 无 DNS 对应的纯 IP 连接 Top 30 ===`)
const topPure = [...pureIpMap.values()].sort((a, b) => b.count - a.count).slice(0, 30)
if (topPure.length === 0) {
  console.log('  (无)')
} else {
  for (const r of topPure) {
    console.log(`  [${r.count}x | ${fmtDur(r.maxDurMs)}] ${r.proc} -> ${r.ip}:${r.port} => ${r.sim.target} [${r.sim.matched}]`)
  }
}

console.log(`\n=== 5. 长时间连接 (≥30s) Top 30 ===`)
const topLong = longConns.sort((a, b) => b.durationMs - a.durationMs).slice(0, 30)
if (topLong.length === 0) {
  console.log('  (无)')
} else {
  for (const r of topLong) {
    console.log(`  [${fmtDur(r.durationMs)}] ${r.proc} -> ${r.target} (${r.status}) => ${r.simTarget}`)
  }
}
