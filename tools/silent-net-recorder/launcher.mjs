import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const LOG_DIR = path.join(import.meta.dirname, 'logs')
const PID_FILE = path.join(LOG_DIR, 'recorder.pid')
const RECORDER = path.join(import.meta.dirname, 'recorder.mjs')
const ANALYZER = path.join(import.meta.dirname, 'analyze-passive-logs.mjs')

function isAlive(pid) {
  if (!pid || !Number.isInteger(pid) || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

function readPidInfo() {
  if (!fs.existsSync(PID_FILE)) return null
  try {
    return JSON.parse(fs.readFileSync(PID_FILE, 'utf8'))
  } catch {
    return null
  }
}

const cmd = (process.argv[2] || 'status').toLowerCase()

if (cmd === 'start') {
  const existing = readPidInfo()
  if (existing && isAlive(existing.pid)) {
    console.log(`静默网络记录器已在运行中 | PID=${existing.pid} | 日志=${existing.logFile}`)
    process.exit(0)
  }
  fs.mkdirSync(LOG_DIR, { recursive: true })
  const child = spawn(process.execPath, [RECORDER], {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  })
  child.unref()

  let info = null
  for (let i = 0; i < 15; i += 1) {
    await new Promise((r) => setTimeout(r, 200))
    info = readPidInfo()
    if (info && isAlive(info.pid)) break
  }
  if (info && isAlive(info.pid)) {
    console.log('已启动静默网络记录器（零干扰模式，不接管代理/TUN，不与企业全局 VPN 冲突）')
    console.log(`PID: ${info.pid}`)
    console.log(`日志: ${info.logFile}`)
  } else {
    console.error(`启动失败，请检查 ${RECORDER}`)
    process.exit(1)
  }
} else if (cmd === 'stop') {
  const existing = readPidInfo()
  if (!existing) {
    console.log('当前没有正在运行的静默网络记录器')
    process.exit(0)
  }
  if (isAlive(existing.pid)) {
    try {
      execFileSync('taskkill', ['/PID', String(existing.pid), '/T', '/F'], {
        stdio: 'ignore',
        windowsHide: true,
      })
    } catch {}
    console.log(`已停止静默网络记录器 | PID=${existing.pid}`)
  } else {
    console.log('记录器已退出，已清理残留 PID 文件')
  }
  try {
    fs.unlinkSync(PID_FILE)
  } catch {}
} else {
  const existing = readPidInfo()
  if (existing && isAlive(existing.pid)) {
    console.log(`状态: 运行中 | PID=${existing.pid} | 启动=${existing.startedAt}`)
  } else {
    console.log('状态: 未运行')
  }
  if (fs.existsSync(LOG_DIR)) {
    const files = fs
      .readdirSync(LOG_DIR)
      .filter((f) => f.endsWith('.jsonl'))
      .map((f) => {
        const full = path.join(LOG_DIR, f)
        const st = fs.statSync(full)
        return { full, size: st.size, mtime: st.mtimeMs }
      })
      .sort((a, b) => b.mtime - a.mtime)
      .slice(0, 3)
    for (const f of files) {
      const lines = fs.readFileSync(f.full, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean).length
      console.log(`文件: ${f.full} | ${(f.size / 1024).toFixed(1)} KB | ${lines} 行`)
    }
    if (files.length > 0) {
      console.log('')
      execFileSync(process.execPath, [ANALYZER, files[0].full], { stdio: 'inherit' })
    }
  }
}
