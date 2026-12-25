# AI 助手运维手册（AI_GUIDE）

本文档写给**后续接手维护的 AI 编程助手**。阅读完本文档后，你应能在不依赖历史聊天记录的情况下，独立完成首次部署、每日日志分析、规则增补、故障排查与源码重编译。

> **术语区分**：本仓库称为 **纯净项目**（零个人订阅/日志/账号信息，用于公开分享与新机初始化）；用户在自己电脑上导入个人订阅与日常运行后的实例称为 **自用项目**。相对官方原版的差异与优势详见 [`VS_OFFICIAL.md`](./VS_OFFICIAL.md)。
>
> **隐私红线**：在任何输出、脚本或文档中，**严禁**写入、保存或回显用户的订阅 URL、节点服务器域名/IP、UUID、密码或个人完整日志。

---

## 一、架构与关键机制

1. **核心组件**
   - 定制版客户端：`bin/clash-verge.exe`（基于官方 Clash Verge Rev `v2.6.0` / commit `a5f58a7f5a95eb59cba5e6b7bbe3bb858185c8fd`，内核 Mihomo Meta）。
   - 全局分流脚本：`config/Script.js`（当前共 **677 条规则**，无外部 `rule-providers` 依赖，仅使用内核自带 `geosite.dat` / `geoip.dat`）。
   - 内置「透 视」面板（路由 `/traffic-lens`）：实时分类（15 个预设分组）、筛选记忆（`localStorage` key `clash-verge:traffic-lens:recorder:v1` / `clash-verge:traffic-lens:filters:v1`）、一键写入规则、单进程锁定开关（默认全 `OFF`）。
   - 后台监控与审计录制（挂载在 `src/pages/_layout.tsx`）：
     - `useLongTrafficMonitor()`：监控 `>= 30s` 且 `>= 50MB` 的非 `DIRECT` 活跃连接。
     - `useTrafficAuditRecorder()`：将 `vpn_state`、`alert`、`conn` 写入每日 JSONL 日志。
   - **日志目录自动适配（免重编译）**：日志写入按以下顺序自动解析，**纯 C 盘电脑开箱即用**：
     1. 用户在「透 视」页点击 **`换目录`** 手动选择的路径（支持一键 **`默认目录`** 还原）
     2. 若本机已存在 `D:\AIhuancun\Gemini\temp\traffic-logs`，自动沿用（兼容旧版历史日志）
     3. 否则自动落到 `%USERPROFILE%\clash-traffic-logs`（若不可写则自动兜底 `%APPDATA%\io.github.clash-verge-rev.clash-verge-rev\traffic-logs`）

2. **配置渲染管线顺序（极其重要）**
   - 在 Clash Verge Rev `v2.6.0` 的 `crates/clash-verge-config-render/src/lib.rs` 中：
     1. 先执行 `apply_sequence_overrides`（YAML 覆写）
     2. 再执行 `global_script`（`Script.js`）
     3. **`log-level` 属于应用层控制面字段（`CONTROL_PLANE_KEYS`）**，必须在 `%APPDATA%\io.github.clash-verge-rev.clash-verge-rev\config.yaml` 中设置为 `log-level: info`，写在 `Script.js` 中无效或会被覆盖。

3. **为什么需要 `Script.js` 内的这些关键设置**
   - `config["find-process-mode"] = "always"`：Mihomo 默认 `strict` 在无进程规则时不会解析进程名，导致「透 视」与日志里的 `process` 字段为空。必须保持为 `"always"`。
   - `config.proxies` 直接过滤假节点（如 `1.1.1.1`）和套餐公告/到期节点，避免污染 UI 节点下拉框。
   - **策略组防风控与可选容灾**：`🤖 AI 专用` 与 `🎯 漏网之鱼` **始终强制为 `type: "select"` 手动锁死**，严禁引入 `url-test` / `fallback`。其余 3 个非 AI 分组（`🌐 通用代理` / `🎬 流媒体` / `📥 海外下载`）受 `TRAFFIC_LENS_FAILOVER.nonAiAutoFailover` 开关控制，**默认关闭（纯 `select`）**；用户开启后仅这 3 个非 AI 分组变为 `fallback`（`lazy: true`，`interval: 180`，不含 `DIRECT`），实现断连自动切备而不影响 AI 稳定性。
   - `🤖 AI 专用` 严格排除港/澳/俄/乌/印/中/白俄/朝/伊/古/叙/委及 `DIRECT`，使用**中英文正则 + 区分大小写词边界正则**，避免 `/IN/i` 误伤 `Singapore/United/Spain` 或 `/US/i` 误伤 `Russia/Australia`。
   - `config.dns`：
     - `nameserver` / `direct-nameserver` / `proxy-server-nameserver` 同时保留纯 UDP（`223.5.5.5`、`119.29.29.29`）和 DoH。
     - `fallback` 使用**双组**（`https://1.1.1.1/dns-query#🤖 AI 专用` + `https://8.8.8.8/dns-query#🌐 通用代理`），防止单个节点失效导致全部海外 DNS 解析瘫痪。
     - `nameserver-policy` 显式把 `geosite:cn` 与 `+.cn` 交给国内 DNS，把 `+.google.cn` / `+.googleapis.cn` / `+.gstatic.cn` / `+.openai.cn` / `+.anthropic.cn` / `+.claude.cn` / `+.gemini.cn` 交给海外 DoH（Mihomo 按更具体的域名优先匹配）。
     - **`fake-ip-filter-mode: "rule"`**：将 15 条 AI/Google/认证关键词置于最前强制 `fake-ip`（防新 `.cn` 马甲域名绕过），紧接着放行 **`DOMAIN-SUFFIX,cn,real-ip`** + `GEOSITE,cn` / 游戏平台 / 国内 CDN 为 `real-ip`，末尾 `MATCH,fake-ip`。这样无需往 Windows 路由表塞几千条大陆 CIDR，即可让包括坦克世界等未收录进 `geosite:cn` 的国服 `.cn` 游戏直接拿到真实大陆 IP 并通过 `GEOIP,CN,DIRECT` 直连。
   - `config.sniffer` 显式开启（`force-dns-mapping: true`、`parse-pure-ip: true`）。

4. **内置日志 vs 静默记录器**
   - Clash Service Mode 模式下，`logs/sidecar/` **不会**记录逐条连接详情。若要每日分析，必须保持「透 视」页面右上角 **`● 日志录制中`** 开启。
   - 如果用户当前正在使用企业全局 VPN（如 Cisco AnyConnect）且不能开 Clash TUN，则运行 `tools/silent-net-recorder/启动静默记录.cmd`（不接管代理/TUN，仅轮询系统 DNS 缓存与 TCP 连接，日志保存在 `tools/silent-net-recorder/logs/`，含看门狗自愈）。

---

## 二、首次部署 SOP

1. **安装官方原版 `v2.6.0`**
   - 先询问用户期望的安装目录（推荐非系统盘，例如 `D:\Program Files (x86)\ClashVergeRev\`）。
   - 运行 `bin/Clash.Verge_2.6.0_x64-setup.exe` 完成安装并退出软件（确保后台没有残留 `clash-verge.exe`）。
2. **备份并替换定制主程序**
   - 将 `<安装目录>\clash-verge.exe` 重命名备份为 `<安装目录>\clash-verge.exe.orig`（方便以后随时回滚）。
   - 复制 `bin/clash-verge.exe` 到 `<安装目录>\clash-verge.exe`。
3. **导入用户自己的订阅**
   - 让用户自己在客户端「订阅」页导入 Clash 订阅链接并激活。
   - （可选）若用户需要把某条阿里云/腾讯云公网 IP 或内网域名加入直连，请编辑 `Script.js` 顶部的 `USER_DIRECT_DOMAINS` / `USER_DIRECT_IPS`。
4. **部署 `Script.js` 与 `log-level: info`**
   - 将 `config/Script.js` 复制到：
     `%APPDATA%\io.github.clash-verge-rev.clash-verge-rev\profiles\Script.js`
   - 在客户端「订阅 → 全局扩展脚本」确认已启用。
   - 按 `config/config-log-level-tip.txt` 修改 `%APPDATA%\io.github.clash-verge-rev.clash-verge-rev\config.yaml`，设置 `log-level: info`。
   - **重要**：不要用他人文件覆盖用户的 `config.yaml` 或 `profiles.yaml`。
5. **日志目录（开箱即用，无需手动创建 D 盘）**
   - 客户端会自动适配日志目录（有旧版 `D:\AIhuancun\Gemini\temp\traffic-logs` 则沿用，否则自动落到 `%USERPROFILE%\clash-traffic-logs` 或 `%APPDATA%\...\traffic-logs`），用户也可随时在「透 视」页右上角点击 **`换目录`** 自由选择。
6. **客户端模式配置**
   - 开启 **服务模式（Service Mode）** → 开启 **TUN 模式** → 选择 **规则模式（Rule）**。
   - 进入「代 理」页，手动固定各策略组节点（尤其确认 `🤖 AI 专用` 选中的是非港/澳/俄/乌/印/中节点，且可正常连通）。
7. **校验配置**
   - 用安装目录下的内核执行配置校验（注意 Windows 下参数带空格要整串加引号）：
     ```powershell
     & "<安装目录>\verge-mihomo.exe" -t -d "<安装目录>\resources" -f "$env:APPDATA\io.github.clash-verge-rev.clash-verge-rev\clash-verge.yaml"
     ```
     预期输出 `test is successful`。

---

## 三、每日日志分析与规则完善 SOP

1. **运行分析脚本**
   - 内置审计日志分析（自动跨 `D:\AIhuancun\Gemini\temp\traffic-logs`、`%USERPROFILE%\clash-traffic-logs`、`%APPDATA%\...\traffic-logs`、`tools\logs` 选取最新日志，也可直接传路径）：
     ```powershell
     node "<KIT_DIR>\tools\analyze-traffic-logs.mjs"
     # 或指定文件/目录
     node "<KIT_DIR>\tools\analyze-traffic-logs.mjs" "D:\AIhuancun\Gemini\temp\traffic-logs\traffic-2026-12-22.jsonl"
     ```
   - 静默被动记录日志分析（如果当天使用过 `silent-net-recorder`）：
     ```powershell
     node "<KIT_DIR>\tools\silent-net-recorder\analyze-passive-logs.mjs"
     ```
2. **重点排查维度**
   - **维度 A · `🚨 AI 风险告警`**：检查是否有 AI 进程或 AI/Google/Claude/Codex/VS Code AI 域名误走 `DIRECT` 或非 AI 节点。先核对 `vpn_state` 是否是用户手动切到了 `mode=direct`！
   - **维度 B · `🔥 >50MB 长连接告警`**：检查是否有大文件下载、模型权重、软件更新包误走高价/住宅 AI 节点，若是则应加入 `GROUP_DOWNLOAD`（并在规则中放在 `GEOSITE,category-ai-!cn` 之前，参考 `huggingface.co`）。
   - **维度 C · `🎯 漏网之鱼 (MATCH)` Top 40**：把高频未分类域名归位到 AI / 流媒体 / 通用代理 / 下载 / 国内直连。
   - **维度 D · `未分类 (other)` Top 30**：判断是否有新出现的国内 App/云/系统探测域名应补入直连与 `fake-ip-filter`。
3. **修改 `Script.js` 的铁律**
   - **绝对保留**用户已有的标记块内容：
     - `// === TRAFFIC_LENS_RULES_START ===` ... `// === TRAFFIC_LENS_RULES_END ===`
     - `// === TRAFFIC_LENS_PROCESS_SWITCHES_START ===` ... `// === TRAFFIC_LENS_PROCESS_SWITCHES_END ===`
     - `// === TRAFFIC_LENS_FAILOVER_START ===` ... `// === TRAFFIC_LENS_FAILOVER_END ===`
   - **严格遵守规则优先级（从上到下）**：
     1. 本地回环与局域网直连
     2. `TRAFFIC_LENS_RULES`（透视面板自定义规则）
     3. 用户自定义直连域名 / IP（`USER_DIRECT_DOMAINS` / `USER_DIRECT_IPS`，置于进程硬锁之前，确保明确批准的特例始终直连）
     4. `TRAFFIC_LENS_PROCESS_SWITCHES`（默认开启 4 个核心 AI 进程：`claude.exe`/`codex.exe` 无条件锁 `🤖 AI 专用`，`language_server*.exe` 开启 `bypassCN: true` 使用 `AND,((PROCESS-NAME,...),(NOT,((GEOSITE,cn))),(NOT,((GEOIP,CN))))`；其余 9 个保持 `false`）
     5. 国外流媒体（**必须在 `GEOSITE,google` 之前**，确保 YouTube 走流媒体组）
     6. 大体积 AI 模型/仓库下载（如 `huggingface.co`、`hf.co`，**必须在 `GEOSITE,category-ai-!cn` 之前**）
     7. AI 服务 / 反重力 / Google 登录认证 / 风控遥测 / VS Code AI / 海外 MCP + **14 条高区分度 `DOMAIN-KEYWORD` 截胡**（**必须在 `DOMAIN-SUFFIX,cn` 和 `GEOSITE,cn` 之前**，含 Google 核心 IP 段兜底）
     8. 海外开发仓库、IDE/Adobe/Blender/Unity 安装包、OneDrive/Dropbox 等低倍率下载（`📥 海外下载`）
     9. 各大游戏平台下载 CDN（Epic / Xbox / MS Store / EA / Ubisoft / Battle.net / Riot / Rockstar / PS / Nintendo / GOG）优先 `DIRECT`
     10. 海外社交与海外生产力工具（Notion / Figma / Obsidian / Linear / Atlassian / Canva / Postman / Vercel / Slack / Zoom / JetBrains / Adobe 等）→ `🌐 通用代理`
     11. Steam 商店 / 市场 / 社区精准代理（`🌐 通用代理`）+ `disabled.invalid` → `REJECT`
     12. `GEOSITE,category-games@cn,DIRECT` 与 `GEOSITE,epicgames/ea/ubisoft/blizzard/riot` → `🌐 通用代理`
     13. 国内云厂商、开发镜像站、国内办公/网盘（WPS/飞书/语雀/Apifox/阿里云盘/百度网盘）、NVIDIA 驱动下载、Steam 下载兜底、`QQ.exe`/`Weixin.exe` → `DIRECT`
     14. `GEOSITE,steam@cn` / `microsoft@cn` / `apple-cn` / `cn` 与 `GEOIP,CN` → `DIRECT`
     15. `MATCH,🎯 漏网之鱼`（策略组仅含 `[🤖 AI 专用, 🌐 通用代理]`，**已移除 `DIRECT`**，默认指向 `🤖 AI 专用`）
   - 同步更新 `fake-ip-filter`（`rule` 模式下确保 15 条 AI/Google 关键词始终在 `DOMAIN-SUFFIX,cn,real-ip` 之前）。
4. **改完必须验证**
   - 运行 `node --check "<Script.js>"` 检查语法。
   - 用 `verge-mihomo.exe -t` 校验最终生成配置，确认 `test is successful`。
   - 让用户在 Clash Verge Rev 中点击重载配置（并确认 `traffic-lens` 正常显示分类与规则命中）。
5. **主动提醒是否共建规则库（仅提醒询问，严禁未经同意自动提交）**
   - 如果本次新增的规则属于**通用、无个人隐私**的公共域名（新 AI/MCP、游戏平台下载 CDN、常用生产力工具、系统/驱动/OCSP 遥测、误报修复等），在收尾时**主动用一句话询问用户**是否愿意通过 **GitHub Issue** 或 **PR** 补充到 `https://github.com/ChangmenC/ClashVergeRev-AI-Kit`。

---

## 四、社区共建：主动提醒提交 Issue / PR 补充规则库

如果你和你的用户发现了新的**通用**分流规则，按以下流程协助用户共建：

1. **何时主动提醒用户**
   - 每次分析日志、修复漏网之鱼或消除误报并验证 `verge-mihomo.exe -t` 通过后，若新规则对**其他开发者也有普遍价值**（如：AI/MCP 新域名、Steam/Epic/Xbox/EA/Ubisoft/战网等新下载 CDN、常见 IDE/设计/办公/云盘域名、NVIDIA/Windows/OCSP 后台域名），请**主动询问用户**：
     > *“这次新补的几条规则（如 `xxx`）属于通用规则，需要我帮你整理成脱敏的 GitHub Issue / PR，提交到 `ChangmenC/ClashVergeRev-AI-Kit` 一起完善规则库吗？”*
   - **严格 opt-in**：用户同意后再协助整理内容或发起 PR/Issue；**绝不**在未经确认的情况下自动提交。

2. **提交前隐私红线自检表（必须 0 命中）**
   - [ ] 无个人订阅 URL、节点域名、节点 IP、UUID、密码或 Token
   - [ ] 无原始完整 `.jsonl` 日志文件或 `config.yaml` / `profiles.yaml`
   - [ ] 无个人私密浏览站点、非通用小众网站或公司内网/私有云域名/IP
   - [ ] 仅包含：通用域名 / 规则类型 / 目标策略组 / 简要用途说明
   - [ ] 已通过 `node --check` 与 `verge-mihomo.exe -t` 校验

3. **Issue / PR 标准模板（可直接复制使用）**
   ```markdown
   ### 新增 / 修正规则分类
   （例如：AI/MCP 新域名 / 游戏下载直连 / 生产力工具 / 系统遥测直连 / 误报修复）

   ### 建议规则清单
   - `DOMAIN-SUFFIX,example.com,目标策略组` — 简述用途与触发进程（如 `steam.exe`、`language_server.exe`）

   ### 校验与脱敏确认
   - [x] 已确认全部为通用公共域名，不含订阅、IP、日志或个人站点
   - [x] 已通过 `node --check` 与 `verge-mihomo.exe -t` 校验
   ```

- **提交 Issue**：<https://github.com/ChangmenC/ClashVergeRev-AI-Kit/issues>
- **提交 PR**：<https://github.com/ChangmenC/ClashVergeRev-AI-Kit/pulls>

---

## 五、故障排查手册（踩过的坑）

| 现象 | 常见根因 | 处理方法 |
| :--- | :--- | :--- |
| 规则模式下 **ChatGPT / AI 打不开**，但全局或老 VPN 能开 | ① 当前 `🤖 AI 专用` 选中的节点已失效/0 字节响应（例如某家宽节点宕机）；② 同时开着企业全局 VPN 造成 DNS 超时（`dns resolve failed`） | ① 在「代 理」切换一个健康的干净节点（如测试 `US01-ATT`），抓日志确认是否有传输字节；② 确认没有 Cisco AnyConnect 等全隧道网卡处于 `Up` 状态；③ 检查 `dns.fallback` 是否是双组而非单一故障组。 |
| 开启梯子后 **抖音 / 国内视频卡住** | ① `fake-ip-filter` 缺失 `geosite:cn` 或字节/抖音/B站/小红书 CDN；② 缺失 `nameserver-policy` 的 `geosite:cn` 规则；③ `dns.fallback` 单组指向了死节点拖垮解析 | 对齐本包 `config/Script.js` 的 `dns` 配置（`fake-ip-filter-mode: rule` + `geosite:cn` / `+.cn` `nameserver-policy` + 双组 `fallback`）。 |
| **`accounts.google.com` 等报 `ERR_CONNECTION_CLOSED` / `down=0`** | 当前 AI 节点（如家宽节点）UDP 443（QUIC / HTTP/3）丢包或 TLS 握手被重置 | ① 将 `Script.js` 顶部的 `const BLOCK_AI_QUIC = false;` 改为 **`true`**，强制回退 TCP；② 若仍频繁断开，在「代 理」→ `🤖 AI 专用` 切换到其他干净且稳定的美/日/新节点并固定使用。 |
| **坦克世界等国服老游戏进不去（`predefined_hosts.py` 报 `ReferenceError` 或 UDP 握手卡死）** | ① 旧版 Python 2.7 `urllib2` 检测到 Windows 开启「系统代理」时触发弱引用崩溃；② 游戏 UDP 流量被虚拟 TUN 网卡（尤其 `gvisor` 栈）劫持 | ① 已开 TUN 模式时**关闭「系统代理」**（仅保留「虚拟网卡模式 + 规则模式」）；② 在 `config.tun["route-exclude-address"]` 添加游戏网段直通物理网卡（已内置 `8.133.124.0/22`、`47.123.96.0/20`），必要时将 TUN 协议栈从 `gVisor` 改为 `Mixed` 或 `System`。 |
| 「透 视」面板里 **`process` 字段全是空** | Mihomo 默认 `find-process-mode: strict`，在所有单进程开关关闭时跳过进程解析 | 确认 `Script.js` 中包含 `config["find-process-mode"] = "always"` 并已重载。 |
| **`api.githubcopilot.com` 等被误归为社交类** | 短域名（如 `t.co`）未锚定导致子串误匹配 | 本包 `source-patch/src/utils/traffic-lens.ts` 已用 `(?:^|\.)...$` 修复；未来新增短域名规则时务必同样锚定。 |
| **`🤖 AI 专用` 里混入俄罗斯/澳大利亚，或新加坡/美国被误剔除** | 正则 `/IN/i` 误伤 `Singapore/United/Spain`，`/US/i` 误伤 `Russia/Australia` | 保持 `aiBlockZhEnRegex` 与区分大小写且带词边界的 `aiBlockCodeRegex` 分开判断，切勿改成简单 `/IN|US/i`。 |
| **节点测试 `Start-Process` 报错路径拆开** | Windows 路径含空格（如 `D:\Program Files (x86)\...`）时 `-ArgumentList @(...)` 数组传参被拆断 | 改为单个完整加引号字符串：`-ArgumentList '-d "D:\Program Files (x86)\...\resources" -f "..."'`。 |
| **分析脚本报错 JSON 解析失败** | PowerShell 5.1 `Set-Content -Encoding UTF8` 会写入 UTF-8 BOM | 读取日志时始终先执行 `.replace(/^\uFEFF/, '')`（本包 `tools/` 已内置）。 |
| **静默记录器运行几分钟后卡死** | 子进程 `stderr` 管道未消费导致阻塞，或 WMI `Get-CimInstance` 挂起 | 本包 `tools/silent-net-recorder/recorder.mjs` 已修复：`stdio: ['ignore','pipe','ignore']`、改用原生 `Get-Process`、内置 20 秒 tick 看门狗自动重启 worker。 |
| **`win1910.ipv6.microsoft.com` 出现在日志里** | Windows 系统正常 IPv6 连通性探测，与 Claude / AI 无关 | 已在 `Script.js` 中加入直连白名单，无需担心。 |
| **关闭「日志录制」开关后还能正常分流吗？** | 可以，关闭仅停止落盘写 JSONL，不影响分流和实时「透 视」页面 | 只是 Service Mode 不会把逐条连接写入 `logs/sidecar/`，想让 AI 次日做完整分析时记得保持开启。 |
| **PowerShell 报 `pnpm.ps1` 无法加载** | Windows PowerShell 5.1 默认 ExecutionPolicy 限制脚本 | 改用 `pnpm.cmd`（如 `pnpm.cmd run web:build`）。 |

---

## 六、关于 `ATT` 与 `HOME` 节点后缀的常识

- **`ATT`（如 `US01-ATT`）**：指走 AT&T（美国大型宽带运营商）住宅网络的线路，通常是更受认可的真实 ISP 住宅出口。
- **`HOME`（如 `US02-HOME`）**：通常指普通美国家庭宽带（未细分运营商）。
- **选择建议**：优先选实测连通稳定、有正常双向流量且非港/澳/俄/乌/印/中的住宅/原生节点；选定后固定使用，不要频繁在多个国家/城市之间来回切。

---

## 七、源码重新编译

详见 [`source-patch/PATCH_SUMMARY.md`](./source-patch/PATCH_SUMMARY.md)。核心环境：`rustc >= 1.100`、`node >= 22`、`pnpm.cmd`，命令：

```powershell
pnpm.cmd exec vitest run src/utils/traffic-lens.test.ts src/utils/traffic-audit-log.test.ts
pnpm.cmd run web:build
pnpm.cmd exec tauri build --no-bundle -- --profile fast-release
```

---

## 八、回滚方案

1. 退出 Clash Verge Rev 客户端。
2. 删除或改名 `<安装目录>\clash-verge.exe`，将 `<安装目录>\clash-verge.exe.orig` 改回 `clash-verge.exe`。
3. 如需恢复默认分流，在客户端「订阅 → 全局扩展脚本」中清空或关闭 `Script.js`。
