# 源码补丁说明（PATCH_SUMMARY）

本目录保存了相对于官方 **Clash Verge Rev `v2.6.0`** 的全部定制源码修改，用于代码审查、二次开发或重新编译。

## 基线版本

- **上游版本 / Tag**：`v2.6.0`
- **基线 Commit**：`a5f58a7f5a95eb59cba5e6b7bbe3bb858185c8fd`
- **增量补丁**：[`modified-files.patch`](./modified-files.patch)（仅包含 8 个被修改的受跟踪文件，共 +20 行）
- **完整文件副本**：本目录按仓库相对路径保留全部 **15 个** 修改 / 新增文件（8 个修改 + 7 个新增），可直接覆盖到干净的 `v2.6.0` 检出目录中。

## 文件清单与职责

### 1. 修改的既有文件（8 个）

| 相对路径 | 改动说明 |
| :--- | :--- |
| `src-tauri/capabilities/migrated.json` | 增加 Tauri 文件系统权限 `fs:allow-mkdir`，允许内置审计日志器自动创建日志目录。 |
| `src/locales/en/layout.json` | 新增侧栏英文标签 `"trafficLens": "Traffic"`。 |
| `src/locales/zh/layout.json` | 新增侧栏中文标签 `"trafficLens": "透 视"`。 |
| `src/pages/_layout.tsx` | 全局挂载后台 hooks：`useLongTrafficMonitor()` 与 `useTrafficAuditRecorder()`（切换页面不中断监控与录制）。 |
| `src/pages/_navigation-meta.ts` | 注册路由元数据 `/traffic-lens`。 |
| `src/pages/_navigation.tsx` | 将 `TrafficLensPage` 接入左侧导航栏。 |
| `src/types/generated/i18n-keys.ts` | 补充 i18n key `layout.components.navigation.tabs.trafficLens`。 |
| `src/types/generated/i18n-resources.ts` | 补充 TypeScript 类型字段 `trafficLens: string`。 |

### 2. 新增的定制文件（7 个）

| 相对路径 | 职责说明 |
| :--- | :--- |
| `src/pages/traffic-lens.tsx` | 「透 视」页面 UI：15 类预设分组卡片（活跃 / 代理 / 直连 / 风险）、筛选记忆（`localStorage`）、漏网之鱼 / AI 风险 / 大流量 >50MB 快捷筛选、行内一键规则按钮（直连 / AI / 流媒体 / 通用 / 下载 / 进程开关 / 自定义）、单进程锁定开关面板（配合 `Script.js` 默认锁定 4 个核心 AI 进程，其余关闭）、**非 AI 自动容灾开关（默认关闭）**、日志录制开关与**换目录 / 默认目录**选择按钮。 |
| `src/utils/traffic-lens.ts` | 流量归类引擎与风险判定逻辑：15 类预设分类、短域名边界锚定（`(?:^|\.)...$` 防误伤）、共享认证/遥测域名优先按进程归属、VS Code AI 端点风险判定、`isFallback` 区分漏网与 AI 风险、`Script.js` 自定义规则与进程开关读写辅助。 |
| `src/utils/traffic-lens.test.ts` | `traffic-lens.ts` 的 Vitest 单元测试。 |
| `src/hooks/use-long-traffic-monitor.ts` | 后台长连接大流量监控：忽略短连接（<30s）、小流量（<50MB）、`DIRECT` 与已关闭连接；同一目标 5 分钟冷却提醒；横幅支持 `立即查看` / `已知晓`。 |
| `src/utils/traffic-audit-log.ts` | 内置每日网络审计日志数据结构与目录解析：输出 `vpn_state` / `alert` / `conn` JSONL 事件（默认跳过纯 loopback 连接，除非触发 `isAiRisk`），支持 `custom -> legacy D:（仅目录已存在时）-> %USERPROFILE%\clash-traffic-logs -> %APPDATA%\...\traffic-logs` 自动适配与跨平台路径拼接。 |
| `src/utils/traffic-audit-log.test.ts` | `traffic-audit-log.ts` 的 Vitest 单元测试。 |
| `src/hooks/use-traffic-audit-recorder.ts` | 每日审计日志录制 Hook：每 5 秒 / 满 50 行 / `beforeunload` 自动刷盘落盘。 |

> **✅ 自适应日志目录（免重编译）**：`src/utils/traffic-audit-log.ts` 按以下优先级自动决定日志目录，**纯 C 盘电脑无需修改代码或重编译**：
> 1. 用户在「透 视」页右上角 **`换目录`** 手动指定的目录（存入 `localStorage`）
> 2. 若本机已存在 `D:\AIhuancun\Gemini\temp\traffic-logs`，自动沿用（兼容旧版日志）
> 3. 自动回退到 `%USERPROFILE%\clash-traffic-logs`（若写入失败再自动兜底 `%APPDATA%\io.github.clash-verge-rev.clash-verge-rev\traffic-logs`）

## 重新编译要求与命令

### 环境要求

- **Rust**：`rustc >= 1.100`（原构建环境为 `1.100.1`）
- **Node.js**：建议 `>= 22`（原构建环境为 `v24.11.1`）
- **pnpm**：`12.x`（Windows PowerShell 5.1 若受 ExecutionPolicy 限制，请使用 `pnpm.cmd`）
- **Windows WebView2 / MSVC Build Tools**（Tauri v2 构建依赖）

### 应用补丁并构建

```powershell
# 1. 检出官方 v2.6.0
git clone https://github.com/clash-verge-rev/clash-verge-rev.git
cd clash-verge-rev
git checkout v2.6.0

# 2. 应用补丁 + 拷贝新增文件（也可以直接用 source-patch 全部覆盖到仓库根目录）
git apply "<KIT_DIR>\source-patch\modified-files.patch"
Copy-Item -Recurse -Force "<KIT_DIR>\source-patch\src\*" ".\src\"
Copy-Item -Recurse -Force "<KIT_DIR>\source-patch\src-tauri\*" ".\src-tauri\"

# 3. 无需修改日志目录（已自动适配无 D 盘电脑，也支持在 UI 内点击「换目录」切换）

# 4. 安装依赖并运行单元测试（预期 2 个测试文件全部通过）
pnpm.cmd install
pnpm.cmd exec vitest run src/utils/traffic-lens.test.ts src/utils/traffic-audit-log.test.ts

# 5. 构建前端资源
pnpm.cmd run web:build

# 6. 编译 Windows 可执行文件（fast-release 配置，输出到 target/fast-release/clash-verge.exe）
# 可选设置缓存目录环境变量 CARGO_TARGET_DIR 避免占用 C 盘
pnpm.cmd exec tauri build --no-bundle -- --profile fast-release
```

编译产物位于 `<CARGO_TARGET_DIR>\fast-release\clash-verge.exe`（或 `src-tauri\target\fast-release\clash-verge.exe`），替换安装目录中的 `clash-verge.exe` 前请务必保留原版为 `clash-verge.exe.orig`。
