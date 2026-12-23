import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const CANDIDATE_LOG_DIRS = [
  'D:\\AIhuancun\\Gemini\\temp\\traffic-logs',
  path.join(os.homedir(), 'clash-traffic-logs'),
  path.join(
    process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'),
    'io.github.clash-verge-rev.clash-verge-rev',
    'traffic-logs',
  ),
  path.join(import.meta.dirname, 'logs'),
]

function getLocalDateStamp(now = new Date()) {
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function latestJsonlInDir(dir) {
  if (!fs.existsSync(dir)) return null
  const todayFile = path.join(dir, `traffic-${getLocalDateStamp()}.jsonl`)
  if (fs.existsSync(todayFile)) return todayFile
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.jsonl'))
    .map((f) => ({
      full: path.join(dir, f),
      mtime: fs.statSync(path.join(dir, f)).mtimeMs,
    }))
    .sort((a, b) => b.mtime - a.mtime)
  return files[0]?.full ?? null
}

function resolveLogFile(cliArg) {
  if (cliArg) {
    const resolved = path.resolve(cliArg)
    if (fs.existsSync(resolved) && fs.statSync(resolved).isDirectory()) {
      return latestJsonlInDir(resolved) ?? path.join(resolved, `traffic-${getLocalDateStamp()}.jsonl`)
    }
    return resolved
  }
  const todayName = `traffic-${getLocalDateStamp()}.jsonl`
  const todayCandidates = []
  const allCandidates = []
  for (const dir of CANDIDATE_LOG_DIRS) {
    const found = latestJsonlInDir(dir)
    if (!found) continue
    const entry = { full: found, mtime: fs.statSync(found).mtimeMs }
    allCandidates.push(entry)
    if (path.basename(found) === todayName) {
      todayCandidates.push(entry)
    }
  }
  if (todayCandidates.length > 0) {
    todayCandidates.sort((a, b) => b.mtime - a.mtime)
    return todayCandidates[0].full
  }
  if (allCandidates.length > 0) {
    allCandidates.sort((a, b) => b.mtime - a.mtime)
    return allCandidates[0].full
  }
  return path.join(CANDIDATE_LOG_DIRS[0], todayName)
}

function fmtMB(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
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

const filePath = resolveLogFile(process.argv[2])
if (!fs.existsSync(filePath)) {
  console.error(`未找到日志文件: ${filePath}`)
  console.error(`已搜索目录:`)
  for (const dir of CANDIDATE_LOG_DIRS) console.error(`  - ${dir}`)
  console.error(`用法: node analyze-traffic-logs.mjs [日志文件路径或目录]`)
  process.exit(1)
}

const lines = fs
  .readFileSync(filePath, 'utf8')
  .replace(/^\uFEFF/, '')
  .split(/\r?\n/)
  .filter((l) => l.trim().length > 0)

const vpnStates = []
const aiRiskMap = new Map()
const largeLongMap = new Map()
const matchMap = new Map()
const groupMap = new Map()
const otherMap = new Map()
const finalConnById = new Map()

let parseErrors = 0
for (const line of lines) {
  let ev
  try {
    ev = JSON.parse(line)
  } catch {
    parseErrors += 1
    continue
  }

  if (ev.type === 'vpn_state') {
    vpnStates.push(ev)
    continue
  }

  if (ev.type === 'alert') {
    if (ev.alertKind === 'ai_risk') {
      const k = `${ev.process || '?'}|${ev.host || ev.ip || '?'}|${ev.routeType}|${ev.rule}|${ev.exitNode}`
      const cur = aiRiskMap.get(k) ?? {
        process: ev.process || '?',
        target: ev.host || ev.ip || '?',
        routeType: ev.routeType,
        rule: ev.rule,
        exitNode: ev.exitNode,
        count: 0,
      }
      cur.count += 1
      aiRiskMap.set(k, cur)
    } else if (ev.alertKind === 'large_long') {
      const cur = largeLongMap.get(ev.id) ?? {
        process: ev.process || '?',
        target: ev.host || ev.ip || '?',
        strategyGroup: ev.strategyGroup || ev.exitNode || '?',
        peakBytes: 0,
        durationMs: 0,
      }
      cur.peakBytes = Math.max(cur.peakBytes, ev.totalBytes || 0)
      cur.durationMs = Math.max(cur.durationMs, ev.durationMs || 0)
      largeLongMap.set(ev.id, cur)
    }
    continue
  }

  if (ev.type === 'conn') {
    const prev = finalConnById.get(ev.id)
    if (!prev || ev.status === 'closed' || (ev.totalBytes || 0) >= (prev.totalBytes || 0)) {
      finalConnById.set(ev.id, ev)
    }
  }
}

for (const ev of finalConnById.values()) {
  const grp = ev.groupId || 'other'
  const gStat = groupMap.get(grp) ?? { count: 0, proxy: 0, direct: 0, reject: 0, bytes: 0 }
  gStat.count += 1
  if (ev.routeType === 'direct') gStat.direct += 1
  else if (ev.routeType === 'reject') gStat.reject += 1
  else gStat.proxy += 1
  gStat.bytes += ev.totalBytes || 0
  groupMap.set(grp, gStat)

  if (ev.isFallback) {
    const target = ev.host || ev.ip || '?'
    const k = `${ev.process || '?'}|${target}`
    const cur = matchMap.get(k) ?? { process: ev.process || '?', target, count: 0, bytes: 0, exitNode: ev.exitNode }
    cur.count += 1
    cur.bytes += ev.totalBytes || 0
    matchMap.set(k, cur)
  }

  if (grp === 'other') {
    const target = ev.host || ev.ip || '?'
    const k = `${ev.process || '?'}|${target}`
    const cur = otherMap.get(k) ?? { process: ev.process || '?', target, count: 0, bytes: 0, routeType: ev.routeType }
    cur.count += 1
    cur.bytes += ev.totalBytes || 0
    otherMap.set(k, cur)
  }
}

console.log(`=== Clash Verge 网络审计日志分析 ===`)
console.log(`文件: ${filePath}`)
console.log(`总行数: ${lines.length} | 唯一连接: ${finalConnById.size} | 解析错误: ${parseErrors}`)

console.log(`\n=== 1. VPN 状态变化 (${vpnStates.length} 条) ===`)
for (const st of vpnStates.slice(-15)) {
  const grps = Object.entries(st.groups || {})
    .map(([k, v]) => `${k}=${v}`)
    .join(' | ')
  console.log(`[${st.ts}] mode=${st.mode} tun=${st.tun} sysProxy=${st.sysProxy} | ${grps}`)
}

console.log(`\n=== 2. 🚨 AI 风险告警 (${aiRiskMap.size} 类) ===`)
if (aiRiskMap.size === 0) {
  console.log('  (无)')
} else {
  for (const r of [...aiRiskMap.values()].sort((a, b) => b.count - a.count)) {
    console.log(`  [${r.count}x] ${r.process} -> ${r.target} (${r.routeType} | rule=${r.rule} | exit=${r.exitNode})`)
  }
}

console.log(`\n=== 3. 🔥 >50MB 长连接告警 (${largeLongMap.size} 条) ===`)
if (largeLongMap.size === 0) {
  console.log('  (无)')
} else {
  for (const r of [...largeLongMap.values()].sort((a, b) => b.peakBytes - a.peakBytes)) {
    console.log(`  ${r.process} -> ${r.target} | ${fmtMB(r.peakBytes)} | ${fmtDur(r.durationMs)} | ${r.strategyGroup}`)
  }
}

console.log(`\n=== 4. 🎯 漏网之鱼 (MATCH) Top 40 ===`)
const topMatch = [...matchMap.values()].sort((a, b) => b.count - a.count || b.bytes - a.bytes).slice(0, 40)
if (topMatch.length === 0) {
  console.log('  (无)')
} else {
  for (const r of topMatch) {
    console.log(`  [${r.count}x | ${fmtMB(r.bytes)}] ${r.process} -> ${r.target} (exit=${r.exitNode})`)
  }
}

console.log(`\n=== 5. 分组流量汇总 ===`)
for (const [grp, s] of [...groupMap.entries()].sort((a, b) => b[1].bytes - a[1].bytes)) {
  console.log(`  ${grp.padEnd(18)} 连接=${String(s.count).padEnd(5)} 代理=${String(s.proxy).padEnd(5)} 直连=${String(s.direct).padEnd(5)} 拦截=${String(s.reject).padEnd(4)} 流量=${fmtMB(s.bytes)}`)
}

console.log(`\n=== 6. 未分类 (other) Top 30 ===`)
const topOther = [...otherMap.values()].sort((a, b) => b.count - a.count || b.bytes - a.bytes).slice(0, 30)
if (topOther.length === 0) {
  console.log('  (无)')
} else {
  for (const r of topOther) {
    console.log(`  [${r.count}x | ${fmtMB(r.bytes)} | ${r.routeType}] ${r.process} -> ${r.target}`)
  }
}
