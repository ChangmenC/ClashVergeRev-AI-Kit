import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import readline from 'node:readline'

const LOG_DIR = path.join(import.meta.dirname, 'logs')
const PID_FILE = path.join(LOG_DIR, 'recorder.pid')
const POLL_MS = 2000
const FLUSH_MS = 5000

// CLI arguments: --duration-sec <N>, --out <file>
const args = process.argv.slice(2)
let durationSec = 0
let overrideOutFile = ''
for (let i = 0; i < args.length; i += 1) {
  if (args[i] === '--duration-sec' && args[i + 1]) {
    durationSec = Math.max(1, Number(args[i + 1]) || 0)
    i += 1
  } else if (args[i] === '--out' && args[i + 1]) {
    overrideOutFile = path.resolve(args[i + 1])
    i += 1
  }
}

function getLocalDateStamp(now = new Date()) {
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function getLogFilePath(now = new Date()) {
  if (overrideOutFile) return overrideOutFile
  return path.join(LOG_DIR, `passive-${getLocalDateStamp(now)}.jsonl`)
}

function isPidAlive(pid) {
  if (!pid || !Number.isInteger(pid) || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

fs.mkdirSync(LOG_DIR, { recursive: true })
if (overrideOutFile) {
  fs.mkdirSync(path.dirname(overrideOutFile), { recursive: true })
}

// Single-instance guard (skip when running isolated --out smoke tests)
const managePidFile = !overrideOutFile
if (managePidFile && fs.existsSync(PID_FILE)) {
  try {
    const info = JSON.parse(fs.readFileSync(PID_FILE, 'utf8'))
    if (isPidAlive(info.pid) && info.pid !== process.pid) {
      console.log(`静默网络记录器已在运行中 (PID=${info.pid}, 日志=${info.logFile})`)
      process.exit(0)
    }
  } catch {
    // stale pid file, safe to overwrite
  }
}

if (managePidFile) {
  fs.writeFileSync(
    PID_FILE,
    JSON.stringify(
      {
        pid: process.pid,
        startedAt: new Date().toISOString(),
        logFile: getLogFilePath(),
      },
      null,
      2,
    ),
    'utf8',
  )
}

const psWorkerScript = `
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$procCache = @{}
$tick = 0
while ($true) {
  $ts = (Get-Date).ToUniversalTime().ToString('o')
  $dns = @(Get-DnsClientCache -ErrorAction SilentlyContinue | Where-Object { $_.Type -in @(1, 5, 28) -and $_.Entry -and $_.Data -and $_.Data -notmatch '^(::ffff:)?127\\.|^::1$|^0\\.0\\.0\\.0$' } | ForEach-Object {
    @{ e = [string]$_.Entry; d = [string]$_.Data; t = [int]$_.Type }
  })
  $tcpRaw = @(Get-NetTCPConnection -ErrorAction SilentlyContinue | Where-Object {
    $_.State -notin @('Listen', 'Bound') -and $_.RemoteAddress -and $_.RemoteAddress -notmatch '^(::ffff:)?127\\.|^::1$|^0\\.0\\.0\\.0$|^::$'
  })
  $newPids = @()
  $tcp = @()
  foreach ($c in $tcpRaw) {
    $p = [int]$c.OwningProcess
    if ($p -gt 0 -and -not $procCache.ContainsKey($p)) {
      $newPids += $p
    }
    $ct = 0
    if ($c.CreationTime) {
      try { $ct = [int64]($c.CreationTime.ToUniversalTime() - [datetime]'1970-01-01T00:00:00Z').TotalMilliseconds } catch {}
    }
    $tcp += @{
      lp = [int]$c.LocalPort
      ra = [string]$c.RemoteAddress
      rp = [int]$c.RemotePort
      st = [string]$c.State
      pid = $p
      ct = $ct
    }
  }
  $newProcs = @{}
  $uniqNew = @($newPids | Select-Object -Unique)
  if ($uniqNew.Count -gt 0) {
    foreach ($id in $uniqNew) {
      $pr = Get-Process -Id $id -ErrorAction SilentlyContinue
      if ($pr) {
        $pName = [string]$pr.ProcessName
        if ($pName -and -not $pName.EndsWith('.exe', [System.StringComparison]::OrdinalIgnoreCase)) {
          $pName = $pName + '.exe'
        }
        $pPath = ''
        try { $pPath = [string]$pr.Path } catch {}
        $info = @{ name = $pName; path = $pPath }
      } else {
        $info = @{ name = ''; path = '' }
      }
      $procCache[$id] = $info
      $newProcs["$id"] = $info
    }
  }
  $vpn = $null
  if ($tick % 15 -eq 0) {
    $vpn = @(Get-NetAdapter -ErrorAction SilentlyContinue | Where-Object {
      $_.Status -eq 'Up' -or $_.InterfaceDescription -match 'Cisco|AnyConnect|TAP|VPN|Wintun'
    } | ForEach-Object {
      @{ name = [string]$_.Name; desc = [string]$_.InterfaceDescription; status = [string]$_.Status }
    })
  }
  $payload = @{ ts = $ts; dns = $dns; tcp = $tcp; procs = $newProcs; vpn = $vpn } | ConvertTo-Json -Compress -Depth 4
  [Console]::WriteLine('@@TICK@@' + $payload)
  [Console]::Out.Flush()
  $tick += 1
  if ($tick -gt 0 -and $tick % 180 -eq 0) {
    $aliveSet = @{}
    foreach ($p in (Get-Process -ErrorAction SilentlyContinue)) { $aliveSet[[int]$p.Id] = $true }
    $stale = @($procCache.Keys | Where-Object { -not $aliveSet.ContainsKey($_) })
    foreach ($s in $stale) { $procCache.Remove($s) }
  }
  Start-Sleep -Milliseconds ${POLL_MS}
}
`

const encodedPs = Buffer.from(psWorkerScript, 'utf16le').toString('base64')
const WATCHDOG_MS = 20_000
let worker = null
let rl = null
let lastTickAt = Date.now()

const procMap = new Map()
const cnameMap = new Map()
const ipToDomains = new Map()
const seenDnsKeys = new Set()
const activeConns = new Map()
let lastVpnSig = ''
let buffer = []
let shuttingDown = false

function enqueue(obj) {
  buffer.push(JSON.stringify(obj))
}

function flush() {
  if (buffer.length === 0) return
  const outPath = getLogFilePath()
  const chunk = buffer.join('\n') + '\n'
  buffer = []
  try {
    fs.appendFileSync(outPath, chunk, 'utf8')
  } catch (err) {
    buffer = [...chunk.trim().split('\n'), ...buffer].slice(-5000)
    console.error('写入日志失败:', err?.message || err)
  }
}

function resolveCanonicalChain(domain) {
  const chain = []
  const visited = new Set([domain])
  let cur = domain
  while (cnameMap.has(cur) && chain.length < 8) {
    const next = cnameMap.get(cur)
    if (visited.has(next)) break
    visited.add(next)
    chain.push(next)
    cur = next
  }
  return chain
}

function handleTick(tick) {
  const ts = tick.ts || new Date().toISOString()
  const nowMs = Date.parse(ts) || Date.now()

  if (tick.procs && typeof tick.procs === 'object') {
    for (const [pidStr, info] of Object.entries(tick.procs)) {
      const pid = Number(pidStr)
      if (pid > 0 && info) {
        procMap.set(pid, {
          name: String(info.name || ''),
          path: String(info.path || ''),
        })
      }
    }
  }

  if (Array.isArray(tick.vpn)) {
    const sig = JSON.stringify(tick.vpn)
    if (sig !== lastVpnSig) {
      lastVpnSig = sig
      enqueue({ type: 'vpn_env', ts, adapters: tick.vpn })
    }
  }

  const freshByDomain = new Map()
  if (Array.isArray(tick.dns)) {
    for (const rec of tick.dns) {
      const entry = String(rec.e || '').trim().toLowerCase().replace(/\.$/, '')
      const data = String(rec.d || '').trim().toLowerCase().replace(/\.$/, '')
      const type = Number(rec.t || 0)
      if (!entry || !data) continue

      if (type === 5) {
        cnameMap.set(entry, data)
        if (!freshByDomain.has(entry)) {
          freshByDomain.set(entry, { ips: new Set(), cnames: new Set() })
        }
        freshByDomain.get(entry).cnames.add(data)
      } else if (type === 1 || type === 28) {
        if (!ipToDomains.has(data)) ipToDomains.set(data, new Set())
        ipToDomains.get(data).add(entry)
        if (!freshByDomain.has(entry)) {
          freshByDomain.set(entry, { ips: new Set(), cnames: new Set() })
        }
        freshByDomain.get(entry).ips.add(data)
      }
    }

    for (const [alias] of cnameMap.entries()) {
      const chain = resolveCanonicalChain(alias)
      const tail = chain[chain.length - 1]
      if (!tail) continue
      for (const [ip, doms] of ipToDomains.entries()) {
        if (doms.has(tail) || chain.some((c) => doms.has(c))) {
          doms.add(alias)
        }
      }
    }

    for (const [domain, info] of freshByDomain.entries()) {
      const ips = [...info.ips].sort()
      if (ips.length === 0) continue
      const key = `${domain}|${ips.join(',')}`
      if (seenDnsKeys.has(key)) continue
      seenDnsKeys.add(key)
      const cnames = [...new Set([...info.cnames, ...resolveCanonicalChain(domain)])]
      enqueue({ type: 'dns', ts, domain, ips, cnames })
    }
  }

  const seenConnKeys = new Set()
  if (Array.isArray(tick.tcp)) {
    for (const c of tick.tcp) {
      const pid = Number(c.pid || 0)
      const lp = Number(c.lp || 0)
      const ra = String(c.ra || '').trim()
      const rp = Number(c.rp || 0)
      if (!ra) continue
      const key = `${pid}|${lp}|${ra}|${rp}`
      seenConnKeys.add(key)

      const procInfo = procMap.get(pid) || { name: '', path: '' }
      const matchedDomains = ipToDomains.has(ra)
        ? [...ipToDomains.get(ra)].slice(0, 6)
        : []

      let tracked = activeConns.get(key)
      if (!tracked) {
        const ct = Number(c.ct || 0)
        tracked = {
          pid,
          process: procInfo.name,
          processPath: procInfo.path,
          localPort: lp,
          remoteIP: ra,
          remotePort: rp,
          state: String(c.st || ''),
          creationMs: ct > 0 ? ct : nowMs,
          firstSeenMs: nowMs,
          lastSeenMs: nowMs,
          domains: new Set(matchedDomains),
          logged30s: false,
        }
        activeConns.set(key, tracked)
      } else {
        tracked.lastSeenMs = nowMs
        tracked.state = String(c.st || tracked.state)
        if (!tracked.process && procInfo.name) tracked.process = procInfo.name
        if (!tracked.processPath && procInfo.path) tracked.processPath = procInfo.path
        for (const d of matchedDomains) tracked.domains.add(d)
      }

      const durationMs = Math.max(0, nowMs - tracked.creationMs)
      if (!tracked.logged30s && durationMs >= 30_000) {
        tracked.logged30s = true
        enqueue({
          type: 'conn',
          status: 'active_30s',
          ts,
          pid: tracked.pid,
          process: tracked.process,
          processPath: tracked.processPath,
          remoteIP: tracked.remoteIP,
          remotePort: tracked.remotePort,
          domains: [...tracked.domains].slice(0, 6),
          durationMs,
        })
      }
    }
  }

  for (const [key, tracked] of activeConns.entries()) {
    if (seenConnKeys.has(key)) continue
    const durationMs = Math.max(0, nowMs - tracked.creationMs)
    enqueue({
      type: 'conn',
      status: 'closed',
      ts,
      pid: tracked.pid,
      process: tracked.process,
      processPath: tracked.processPath,
      remoteIP: tracked.remoteIP,
      remotePort: tracked.remotePort,
      domains: [...tracked.domains].slice(0, 6),
      durationMs,
    })
    activeConns.delete(key)
  }
}

function startWorker() {
  if (shuttingDown) return
  if (rl) {
    try { rl.close() } catch {}
    rl = null
  }
  if (worker) {
    try { worker.kill() } catch {}
    worker = null
  }
  lastTickAt = Date.now()
  const child = spawn(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-EncodedCommand', encodedPs],
    { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true },
  )
  worker = child
  rl = readline.createInterface({ input: child.stdout })
  rl.on('line', (line) => {
    if (!line.startsWith('@@TICK@@')) return
    lastTickAt = Date.now()
    try {
      const tick = JSON.parse(line.slice(8))
      handleTick(tick)
    } catch {
      // ignore partial line
    }
  })
  child.on('exit', () => {
    if (shuttingDown || worker !== child) return
    enqueue({ type: 'watchdog_restart', reason: 'worker_exit', ts: new Date().toISOString() })
    setTimeout(startWorker, 1500)
  })
}

startWorker()

const flushTimer = setInterval(flush, FLUSH_MS)
const watchdogTimer = setInterval(() => {
  if (shuttingDown) return
  if (Date.now() - lastTickAt > WATCHDOG_MS) {
    enqueue({ type: 'watchdog_restart', reason: 'tick_timeout', ts: new Date().toISOString() })
    startWorker()
  }
}, 5000)

function shutdown(exitCode = 0) {
  if (shuttingDown) return
  shuttingDown = true
  clearInterval(flushTimer)
  clearInterval(watchdogTimer)
  const nowIso = new Date().toISOString()
  const nowMs = Date.now()
  for (const tracked of activeConns.values()) {
    enqueue({
      type: 'conn',
      status: 'snapshot_exit',
      ts: nowIso,
      pid: tracked.pid,
      process: tracked.process,
      processPath: tracked.processPath,
      remoteIP: tracked.remoteIP,
      remotePort: tracked.remotePort,
      domains: [...tracked.domains].slice(0, 6),
      durationMs: Math.max(0, nowMs - tracked.creationMs),
    })
  }
  activeConns.clear()
  flush()
  if (managePidFile && fs.existsSync(PID_FILE)) {
    try {
      const info = JSON.parse(fs.readFileSync(PID_FILE, 'utf8'))
      if (info.pid === process.pid) fs.unlinkSync(PID_FILE)
    } catch {}
  }
  try {
    rl?.close()
  } catch {}
  try {
    worker?.kill()
  } catch {}
  process.exit(exitCode)
}

process.on('SIGINT', () => shutdown(0))
process.on('SIGTERM', () => shutdown(0))
process.on('exit', () => {
  try {
    worker?.kill()
  } catch {}
})

if (durationSec > 0) {
  setTimeout(() => shutdown(0), durationSec * 1000)
}
