// Clash Verge Rev 全局扩展脚本（开发者 + AI + 流媒体 + MCP · 零自动切节点防风控版）
// 用法：Clash Verge Rev -> 订阅 -> 右键"全局扩展脚本"（或 设置 -> 增强配置 -> 全局扩展脚本）
// 本脚本无任何外部 rule-providers 依赖（全部使用内置 geosite.dat / geoip.dat），订阅更新时自动生效。

// ==================== 用户可编辑区域 ====================
// 1. 自定义直连域名（例如自有服务器域名、内网域名、NAS 等）
const USER_DIRECT_DOMAINS = [
  // "my-aliyun.example.com",
  // "nas.home.internal",
];

// 2. 自定义直连 IP / CIDR（强烈建议填入你常用阿里云/腾讯云服务器公网 IP，确保 SSH 22 等绝对直连）
const USER_DIRECT_IPS = [
  // "1.2.3.4/32",
  // "47.92.0.0/16",
];

// 3. 是否屏蔽 AI/Google 的 UDP 443 (QUIC)，强制回退 TCP 提升稳定性（若节点 UDP 丢包严重可改为 true）
const BLOCK_AI_QUIC = false;

// === TRAFFIC_LENS_RULES_START ===
const TRAFFIC_LENS_RULES = [
];
// === TRAFFIC_LENS_RULES_END ===

// === TRAFFIC_LENS_PROCESS_SWITCHES_START ===
const TRAFFIC_LENS_PROCESS_SWITCHES = [
  {
    "process": "Antigravity.exe",
    "label": "反重力主程序",
    "enabled": false,
    "policy": "🤖 AI 专用",
    "bypassCN": false
  },
  {
    "process": "language_server_windows_x64.exe",
    "label": "反重力 AI 后端",
    "enabled": true,
    "policy": "🤖 AI 专用",
    "bypassCN": true
  },
  {
    "process": "language_server.exe",
    "label": "反重力 AI 后端 (新版)",
    "enabled": true,
    "policy": "🤖 AI 专用",
    "bypassCN": true
  },
  {
    "process": "claude.exe",
    "label": "Claude Code",
    "enabled": true,
    "policy": "🤖 AI 专用",
    "bypassCN": false
  },
  {
    "process": "codex.exe",
    "label": "Codex CLI",
    "enabled": true,
    "policy": "🤖 AI 专用",
    "bypassCN": false
  },
  {
    "process": "Code.exe",
    "label": "VS Code",
    "enabled": false,
    "policy": "🤖 AI 专用",
    "bypassCN": false
  },
  {
    "process": "chrome.exe",
    "label": "Chrome 浏览器",
    "enabled": false,
    "policy": "🌐 通用代理",
    "bypassCN": true
  },
  {
    "process": "msedge.exe",
    "label": "Edge 浏览器",
    "enabled": false,
    "policy": "🌐 通用代理",
    "bypassCN": true
  },
  {
    "process": "ssh.exe",
    "label": "SSH 客户端",
    "enabled": false,
    "policy": "DIRECT",
    "bypassCN": false
  },
  {
    "process": "git.exe",
    "label": "Git",
    "enabled": false,
    "policy": "📥 海外下载",
    "bypassCN": true
  },
  {
    "process": "curl.exe",
    "label": "curl 下载",
    "enabled": false,
    "policy": "📥 海外下载",
    "bypassCN": true
  },
  {
    "process": "node.exe",
    "label": "Node.js / MCP",
    "enabled": false,
    "policy": "🌐 通用代理",
    "bypassCN": true
  },
  {
    "process": "python.exe",
    "label": "Python / MCP",
    "enabled": false,
    "policy": "🌐 通用代理",
    "bypassCN": true
  }
];
// === TRAFFIC_LENS_PROCESS_SWITCHES_END ===

// === TRAFFIC_LENS_FAILOVER_START ===
const TRAFFIC_LENS_FAILOVER = {
  "nonAiAutoFailover": false
};
// === TRAFFIC_LENS_FAILOVER_END ===
// ========================================================

function dedupe(arr) {
  return [...new Set(arr.filter(Boolean))];
}

function main(config, profileName) {
  if (!config || !Array.isArray(config.proxies) || config.proxies.length === 0) {
    return config;
  }

  // ---------- 1. 过滤假节点/公告节点，围绕「红魔馆」按质量/区域/倍率分层 ----------
  const fakeServerRegex = /^(1\.1\.1\.1|127\.0\.0\.1|0\.0\.0\.0|localhost|example\.com)$/i;
  const infoNodeRegex = /剩余|到期|流量|官网|套餐|重置|过期|频道|群组|通知|网址|expire|traffic|如果第三方|官方客户端|教程文档|尝试重启|订阅更新|请收藏|限速1M|防失联|失联|公告|客服|使用教程|用不了/i;
  const testNodeRegex = /测试连接/i;
  const freeNodeRegex = /免费|free/i;
  const highMultiplierRegex = /[2-9]\s*倍率|[2-9]x|x[2-9]/i;
  const ultraLowDownloadRegex = /0\.[0-3]\s*倍率|x0\.0\d|x0\.[1-3]|下载专用/i;
  const midLowDownloadRegex = /0\.[4-7]\s*倍率|x0\.[4-7]|低倍率/i;
  const streamingNodeRegex = /油管免广|NF|Netflix|Emby|流媒体|原生IP|解锁/i;
  const usHomeRegex = /US\d*-?(HOME|ATT)/i;
  const otherResidentialRegex = /原生IP|ISP家宽|家宽|原生宽带/i;
  const dedicatedNormalRegex = /专线|CF优选|海外中转/i;

  // 严格区分中文地名与大写国家码边界，避免 /IN/i 误伤 Singapore/United/Spain 或 /US/i 误伤 Russia/Australia
  const aiBlockZhEnRegex = /香港|港|澳门|澳|俄罗斯|俄|乌克兰|乌|印度|中国|白俄罗斯|朝鲜|伊朗|古巴|叙利亚|委内瑞拉|Hong\s*Kong|Macau|Russia|Ukraine|India|China/i;
  const aiBlockCodeRegex = /(?:^|[^A-Za-z])(HK|HKT|MO|RU|UA|IN|CN|BY|KP|IR|CU|SY|VE)(?:[^A-Za-z]|$)/;
  const isAiBlockedNode = (name) => aiBlockZhEnRegex.test(name) || aiBlockCodeRegex.test(name);

  const aiRegionZhEnRegex = /美国|日本|新加坡|台湾|韩国|英国|加拿大|德国|法国|澳大利亚|United\s*States|Japan|Singapore|Taiwan|Korea/i;
  const aiRegionCodeRegex = /(?:^|[^A-Za-z])(US|JP|SG|TW|KR|UK|GB|CA|DE|FR|AU)(?:[^A-Za-z]|$)/;
  const isAiPreferredRegion = (name) => aiRegionZhEnRegex.test(name) || aiRegionCodeRegex.test(name);

  const validProxyObjs = config.proxies.filter((p) => {
    if (!p || !p.name || !p.server) return false;
    return !fakeServerRegex.test(String(p.server).trim());
  });
  const realProxyObjs = validProxyObjs.filter((p) => !infoNodeRegex.test(String(p.name)));

  // 直接从 config.proxies 剔除假节点与公告节点，防止污染 UI 下拉列表
  if (realProxyObjs.length > 0) {
    config.proxies = realProxyObjs;
  } else if (validProxyObjs.length > 0) {
    config.proxies = validProxyObjs;
  }

  const validProxyNames = dedupe(validProxyObjs.map((p) => p.name));
  const fallbackAllNames = dedupe(config.proxies.map((p) => p && p.name));
  const realProxies =
    realProxyObjs.length > 0
      ? dedupe(realProxyObjs.map((p) => p.name))
      : validProxyNames.length > 0
        ? validProxyNames
        : fallbackAllNames;

  // 常规倍率节点：剔除免费、低倍率下载、2x~9x 高倍率节点（避免日常浏览误烧 3x/5x 流量）
  const normalRateCandidates = realProxies.filter(
    (name) =>
      !freeNodeRegex.test(name) &&
      !ultraLowDownloadRegex.test(name) &&
      !midLowDownloadRegex.test(name) &&
      !highMultiplierRegex.test(name)
  );
  const normalRateProxies = normalRateCandidates.length > 0 ? normalRateCandidates : realProxies;
  const normalDedicatedProxies = normalRateProxies.filter(
    (name) => dedicatedNormalRegex.test(name) && !testNodeRegex.test(name)
  );
  const normalTestProxies = normalRateProxies.filter(
    (name) => dedicatedNormalRegex.test(name) && testNodeRegex.test(name)
  );

  // AI 专用节点：严格禁止 港/澳/俄/乌/印/中 等高风控地区与 DIRECT！
  // 排序：US01-ATT / US02-HOME 美国家宽 -> 其他干净原生IP/家宽 -> 常规专线/CF优选/海外中转 -> 其他干净主流地区 -> 其余干净节点
  const aiCleanCandidates = realProxies.filter((name) => !isAiBlockedNode(name));
  const aiPool = aiCleanCandidates.length > 0 ? aiCleanCandidates : realProxies;
  const usHomeCandidates = aiPool.filter((name) => usHomeRegex.test(name));
  const aiOtherResidential = aiPool.filter(
    (name) => !usHomeRegex.test(name) && otherResidentialRegex.test(name)
  );
  const aiDedicatedNormal = aiPool.filter(
    (name) =>
      !usHomeRegex.test(name) &&
      !otherResidentialRegex.test(name) &&
      !highMultiplierRegex.test(name) &&
      !testNodeRegex.test(name) &&
      dedicatedNormalRegex.test(name)
  );
  const aiRegionCandidates = aiPool.filter(
    (name) => !testNodeRegex.test(name) && isAiPreferredRegion(name)
  );

  // 流媒体节点：优先 油管免广 / NF / Emby / 流媒体 / 原生IP / 解锁
  const streamingCandidates = realProxies.filter((name) => streamingNodeRegex.test(name));

  // 下载低倍率节点：0.1/0.2倍率最前，0.5/0.6/0.7倍率其次
  const ultraLowDownload = realProxies.filter((name) => ultraLowDownloadRegex.test(name));
  const midLowDownload = realProxies.filter(
    (name) => !ultraLowDownloadRegex.test(name) && midLowDownloadRegex.test(name)
  );

  // ---------- 2. 构建策略组（AI 与漏网之鱼始终纯手动锁死；非 AI 自动容灾默认关闭，可按需开启） ----------
  const GROUP_AI = "🤖 AI 专用";
  const GROUP_STREAMING = "🎬 流媒体";
  const GROUP_PROXY = "🌐 通用代理";
  const GROUP_DOWNLOAD = "📥 海外下载";
  const GROUP_FALLBACK = "🎯 漏网之鱼";

  const nonAiAutoFailover =
    typeof TRAFFIC_LENS_FAILOVER === "object" &&
    TRAFFIC_LENS_FAILOVER !== null &&
    Boolean(TRAFFIC_LENS_FAILOVER.nonAiAutoFailover);

  const buildNonAiGroup = (name, selectProxies, failoverProxies) => {
    if (nonAiAutoFailover && failoverProxies.length > 0) {
      return {
        name,
        type: "fallback",
        url: "http://www.gstatic.com/generate_204",
        interval: 180,
        timeout: 5000,
        lazy: true,
        proxies: failoverProxies,
      };
    }
    return {
      name,
      type: "select",
      proxies: selectProxies,
    };
  };

  const proxyGroups = [
    {
      name: GROUP_AI,
      type: "select",
      proxies: dedupe([
        ...usHomeCandidates,
        ...aiOtherResidential,
        ...aiDedicatedNormal,
        ...aiRegionCandidates,
        ...aiPool,
      ]),
    },
    buildNonAiGroup(
      GROUP_STREAMING,
      dedupe([
        ...streamingCandidates,
        ...normalRateProxies,
        ...realProxies,
        "DIRECT",
      ]),
      dedupe([
        ...streamingCandidates,
        ...normalRateProxies,
        ...realProxies,
      ]),
    ),
    buildNonAiGroup(
      GROUP_PROXY,
      dedupe([
        ...normalDedicatedProxies,
        ...normalTestProxies,
        ...normalRateProxies,
        ...realProxies,
        "DIRECT",
      ]),
      dedupe([
        ...normalDedicatedProxies,
        ...normalTestProxies,
        ...normalRateProxies,
        ...realProxies,
      ]),
    ),
    buildNonAiGroup(
      GROUP_DOWNLOAD,
      dedupe([
        ...ultraLowDownload,
        ...midLowDownload,
        GROUP_PROXY,
        ...realProxies,
        "DIRECT",
      ]),
      dedupe([
        ...ultraLowDownload,
        ...midLowDownload,
        ...normalDedicatedProxies,
        ...realProxies,
      ]),
    ),
    {
      name: GROUP_FALLBACK,
      type: "select",
      proxies: [GROUP_AI, GROUP_PROXY],
    },
  ];

  config["proxy-groups"] = proxyGroups;

  const validTargets = new Set([
    "DIRECT",
    "REJECT",
    ...fallbackAllNames,
    ...proxyGroups.map((g) => g.name),
  ]);

  // 强制始终解析连接所属进程（即使所有单进程开关关闭，分流透视与日志也能完整记录 process / processPath）
  config["find-process-mode"] = "always";

  // ---------- 3. 加固 DNS & Sniffer 配置（防止 DoH 超时、直连 1.1.1.1 超时及 *.cn 绕过 fake-ip） ----------
  config.dns = Object.assign({}, config.dns || {}, {
    enable: true,
    ipv6: false,
    "enhanced-mode": "fake-ip",
    "fake-ip-range": "198.18.0.1/16",
    "default-nameserver": ["223.5.5.5", "119.29.29.29"],
    "proxy-server-nameserver": [
      "223.5.5.5",
      "119.29.29.29",
      "https://dns.alidns.com/dns-query",
      "https://doh.pub/dns-query",
    ],
    "direct-nameserver": [
      "223.5.5.5",
      "119.29.29.29",
      "https://dns.alidns.com/dns-query",
      "https://doh.pub/dns-query",
    ],
    nameserver: [
      "223.5.5.5",
      "119.29.29.29",
      "https://dns.alidns.com/dns-query",
      "https://doh.pub/dns-query",
    ],
    fallback: [
      `https://1.1.1.1/dns-query#${GROUP_AI}`,
      `https://8.8.8.8/dns-query#${GROUP_PROXY}`,
    ],
    "nameserver-policy": {
      "+.google.cn": [
        `https://1.1.1.1/dns-query#${GROUP_AI}`,
        `https://8.8.8.8/dns-query#${GROUP_PROXY}`,
      ],
      "+.googleapis.cn": [
        `https://1.1.1.1/dns-query#${GROUP_AI}`,
        `https://8.8.8.8/dns-query#${GROUP_PROXY}`,
      ],
      "+.gstatic.cn": [
        `https://1.1.1.1/dns-query#${GROUP_AI}`,
        `https://8.8.8.8/dns-query#${GROUP_PROXY}`,
      ],
      "+.openai.cn": [
        `https://1.1.1.1/dns-query#${GROUP_AI}`,
        `https://8.8.8.8/dns-query#${GROUP_PROXY}`,
      ],
      "+.anthropic.cn": [
        `https://1.1.1.1/dns-query#${GROUP_AI}`,
        `https://8.8.8.8/dns-query#${GROUP_PROXY}`,
      ],
      "+.claude.cn": [
        `https://1.1.1.1/dns-query#${GROUP_AI}`,
        `https://8.8.8.8/dns-query#${GROUP_PROXY}`,
      ],
      "+.gemini.cn": [
        `https://1.1.1.1/dns-query#${GROUP_AI}`,
        `https://8.8.8.8/dns-query#${GROUP_PROXY}`,
      ],
      "+.steamcontent.com": ["223.5.5.5", "119.29.29.29"],
      "+.steamserver.net": ["223.5.5.5", "119.29.29.29"],
      "clientconfig.akamai.steamstatic.com": ["223.5.5.5", "119.29.29.29"],
      "clientconfig.fastly.steamstatic.com": ["223.5.5.5", "119.29.29.29"],
      "client-update.fastly.steamstatic.com": ["223.5.5.5", "119.29.29.29"],
      "client-update.akamai.steamstatic.com": ["223.5.5.5", "119.29.29.29"],
      "geosite:steam@cn": ["223.5.5.5", "119.29.29.29"],
      "+.epicgamescdn.com": ["223.5.5.5", "119.29.29.29"],
      "epicgames-download1.akamaized.net": ["223.5.5.5", "119.29.29.29"],
      "download.epicgames.com": ["223.5.5.5", "119.29.29.29"],
      "fastly-download.epicgames.com": ["223.5.5.5", "119.29.29.29"],
      "+.dl.delivery.mp.microsoft.com": ["223.5.5.5", "119.29.29.29"],
      "assets1.xboxlive.com": ["223.5.5.5", "119.29.29.29"],
      "assets2.xboxlive.com": ["223.5.5.5", "119.29.29.29"],
      "dlassets.xboxlive.com": ["223.5.5.5", "119.29.29.29"],
      "xvcf1.xboxlive.com": ["223.5.5.5", "119.29.29.29"],
      "origin-a.akamaihd.net": ["223.5.5.5", "119.29.29.29"],
      "blzddist1-a.akamaihd.net": ["223.5.5.5", "119.29.29.29"],
      "+.riotcdn.net": ["223.5.5.5", "119.29.29.29"],
      "+.dl.playstation.net": ["223.5.5.5", "119.29.29.29"],
      "geosite:category-games@cn": ["223.5.5.5", "119.29.29.29"],
      "geosite:microsoft@cn": ["223.5.5.5", "119.29.29.29"],
      "geosite:apple-cn": ["223.5.5.5", "119.29.29.29"],
      "ota-downloads.nvidia.com": ["223.5.5.5", "119.29.29.29"],
      "+.download.nvidia.com": ["223.5.5.5", "119.29.29.29"],
      "+.gfe.nvidia.com": ["223.5.5.5", "119.29.29.29"],
      "cat-cn.wargaming.net": ["223.5.5.5", "119.29.29.29"],
      "geosite:cn": ["223.5.5.5", "119.29.29.29"],
      "+.cn": ["223.5.5.5", "119.29.29.29"],
    },
    "fallback-filter": {
      geoip: true,
      "geoip-code": "CN",
      ipcidr: ["240.0.0.0/4", "0.0.0.0/32", "127.0.0.1/32"],
    },
    // 规则模式 fake-ip：15 条 AI/Google 关键词强制 fake-ip（防新 .cn 马甲域名绕过），其余所有 *.cn 与国内/游戏 CDN 直接返回真实大陆 IP
    "fake-ip-filter-mode": "rule",
    "fake-ip-filter": dedupe([
      // AI / Google / 认证风控关键词强制保持 fake-ip
      "DOMAIN-KEYWORD,anthropic,fake-ip",
      "DOMAIN-KEYWORD,claude,fake-ip",
      "DOMAIN-KEYWORD,openai,fake-ip",
      "DOMAIN-KEYWORD,chatgpt,fake-ip",
      "DOMAIN-KEYWORD,oaiusercontent,fake-ip",
      "DOMAIN-KEYWORD,oaistatic,fake-ip",
      "DOMAIN-KEYWORD,antigravity,fake-ip",
      "DOMAIN-KEYWORD,gemini,fake-ip",
      "DOMAIN-KEYWORD,deepmind,fake-ip",
      "DOMAIN-KEYWORD,googleapis,fake-ip",
      "DOMAIN-KEYWORD,gstatic,fake-ip",
      "DOMAIN-KEYWORD,google,fake-ip",
      "DOMAIN-KEYWORD,githubcopilot,fake-ip",
      "DOMAIN-KEYWORD,statsig,fake-ip",
      "DOMAIN-KEYWORD,arkoselabs,fake-ip",
      // 其余全部 .cn 域名与国内 geosite 直接返回真实 IP（解决国服游戏如坦克世界 UDP 20013 Fake-IP 进不去的问题）
      "DOMAIN-SUFFIX,cn,real-ip",
      "GEOSITE,cn,real-ip",
      "GEOSITE,steam@cn,real-ip",
      "GEOSITE,category-games@cn,real-ip",
      "GEOSITE,microsoft@cn,real-ip",
      "GEOSITE,apple-cn,real-ip",
      // 本地 / 内网 / NTP / STUN
      "DOMAIN-SUFFIX,lan,real-ip",
      "DOMAIN-SUFFIX,local,real-ip",
      "DOMAIN-SUFFIX,localhost,real-ip",
      "DOMAIN-SUFFIX,arpa,real-ip",
      "DOMAIN-SUFFIX,home.arpa,real-ip",
      "DOMAIN-WILDCARD,ntp.*,real-ip",
      "DOMAIN-WILDCARD,time.*,real-ip",
      "DOMAIN-WILDCARD,stun.*.*,real-ip",
      // 非 .cn 国内常见 CDN 与游戏下载 CDN
      "DOMAIN-SUFFIX,msftconnecttest.com,real-ip",
      "DOMAIN-SUFFIX,msftncsi.com,real-ip",
      "DOMAIN-SUFFIX,aliyun.com,real-ip",
      "DOMAIN-SUFFIX,aliyuncs.com,real-ip",
      "DOMAIN-SUFFIX,tencent.com,real-ip",
      "DOMAIN-SUFFIX,myqcloud.com,real-ip",
      "DOMAIN-SUFFIX,qcloud.com,real-ip",
      "DOMAIN-SUFFIX,huaweicloud.com,real-ip",
      "DOMAIN-SUFFIX,qq.com,real-ip",
      "DOMAIN-SUFFIX,weixin.qq.com,real-ip",
      "DOMAIN-SUFFIX,gtimg.com,real-ip",
      "DOMAIN-SUFFIX,bilibili.com,real-ip",
      "DOMAIN-SUFFIX,bilivideo.com,real-ip",
      "DOMAIN-SUFFIX,hdslb.com,real-ip",
      "DOMAIN-SUFFIX,douyin.com,real-ip",
      "DOMAIN-SUFFIX,douyinvod.com,real-ip",
      "DOMAIN-SUFFIX,douyinpic.com,real-ip",
      "DOMAIN-SUFFIX,douyincdn.com,real-ip",
      "DOMAIN-SUFFIX,douyinstatic.com,real-ip",
      "DOMAIN-SUFFIX,iesdouyin.com,real-ip",
      "DOMAIN-SUFFIX,bytedance.com,real-ip",
      "DOMAIN-SUFFIX,byteimg.com,real-ip",
      "DOMAIN-SUFFIX,zijieapi.com,real-ip",
      "DOMAIN-SUFFIX,snssdk.com,real-ip",
      "DOMAIN-SUFFIX,bdurl.net,real-ip",
      "DOMAIN-SUFFIX,toutiao.com,real-ip",
      "DOMAIN-SUFFIX,ndcpp.com,real-ip",
      "DOMAIN-SUFFIX,xiaohongshu.com,real-ip",
      "DOMAIN-SUFFIX,xhscdn.com,real-ip",
      "DOMAIN-SUFFIX,steamcontent.com,real-ip",
      "DOMAIN-SUFFIX,steamserver.net,real-ip",
      "DOMAIN-SUFFIX,dl.steam.clngaa.com,real-ip",
      "DOMAIN-SUFFIX,pphimalayanrt.com,real-ip",
      "DOMAIN-SUFFIX,queniuqe.com,real-ip",
      "DOMAIN-SUFFIX,epicgamescdn.com,real-ip",
      "DOMAIN-SUFFIX,dl.delivery.mp.microsoft.com,real-ip",
      "DOMAIN-SUFFIX,cdn.ea.com,real-ip",
      "DOMAIN-SUFFIX,cdn.ubi.com,real-ip",
      "DOMAIN-SUFFIX,riotcdn.net,real-ip",
      "DOMAIN-SUFFIX,dl.playstation.net,real-ip",
      "DOMAIN-SUFFIX,aliyundrive.com,real-ip",
      "DOMAIN-SUFFIX,alipan.com,real-ip",
      "DOMAIN-SUFFIX,baidupcs.com,real-ip",
      "DOMAIN-SUFFIX,download.nvidia.com,real-ip",
      "DOMAIN-SUFFIX,gfe.nvidia.com,real-ip",
      "DOMAIN-SUFFIX,ouj.com,real-ip",
      // 精确域名
      "DOMAIN,clientconfig.akamai.steamstatic.com,real-ip",
      "DOMAIN,clientconfig.fastly.steamstatic.com,real-ip",
      "DOMAIN,client-update.fastly.steamstatic.com,real-ip",
      "DOMAIN,client-update.akamai.steamstatic.com,real-ip",
      "DOMAIN,st.dl.eccdnx.com,real-ip",
      "DOMAIN,st.dl.bscstorage.net,real-ip",
      "DOMAIN,st.dl.pinyuncloud.com,real-ip",
      "DOMAIN,steampipe.akamaized.net,real-ip",
      "DOMAIN,epicgames-download1.akamaized.net,real-ip",
      "DOMAIN,download.epicgames.com,real-ip",
      "DOMAIN,download2.epicgames.com,real-ip",
      "DOMAIN,download3.epicgames.com,real-ip",
      "DOMAIN,download4.epicgames.com,real-ip",
      "DOMAIN,fastly-download.epicgames.com,real-ip",
      "DOMAIN,cdn1.epicgames.com,real-ip",
      "DOMAIN,cdn2.epicgames.com,real-ip",
      "DOMAIN,assets1.xboxlive.com,real-ip",
      "DOMAIN,assets2.xboxlive.com,real-ip",
      "DOMAIN,dlassets.xboxlive.com,real-ip",
      "DOMAIN,dlassets2.xboxlive.com,real-ip",
      "DOMAIN,xvcf1.xboxlive.com,real-ip",
      "DOMAIN,xvcf2.xboxlive.com,real-ip",
      "DOMAIN,origin-a.akamaihd.net,real-ip",
      "DOMAIN,eaassets-a.akamaihd.net,real-ip",
      "DOMAIN,ubistatic-a.akamaihd.net,real-ip",
      "DOMAIN,blzddist1-a.akamaihd.net,real-ip",
      "DOMAIN,blzddist2-a.akamaihd.net,real-ip",
      "DOMAIN,blzddist3-a.akamaihd.net,real-ip",
      "DOMAIN,blzddistkr1-a.akamaihd.net,real-ip",
      "DOMAIN,ota-downloads.nvidia.com,real-ip",
      "DOMAIN,cat-cn.wargaming.net,real-ip",
      "DOMAIN,localhost.ptlogin2.qq.com,real-ip",
      ...USER_DIRECT_DOMAINS.map((d) =>
        d.includes("*") ? `DOMAIN-WILDCARD,${d},real-ip` : `DOMAIN-SUFFIX,${d},real-ip`
      ),
      "MATCH,fake-ip",
    ]),
  });

  config.sniffer = {
    enable: true,
    "force-dns-mapping": true,
    "parse-pure-ip": true,
    "override-destination": false,
    "skip-domain": ["Mijia Cloud", "+.push.apple.com"],
    sniff: {
      HTTP: {
        ports: [80, "8080-8880"],
        "override-destination": true,
      },
      TLS: {
        ports: [443, 8443],
      },
      QUIC: {
        ports: [443, 8443],
      },
    },
  };

  // ---------- 4. TUN 参数优化（保留界面开关控制，不强行覆盖 enable） ----------
  const prevTun = config.tun || {};
  config.tun = Object.assign({}, prevTun, {
    stack: "mixed",
    "auto-route": true,
    "auto-detect-interface": true,
    "dns-hijack": ["any:53", "tcp://any:53"],
    // 坦克世界国服 (8.133.124.0/22) 与 360 WGC (47.123.96.0/20) 直接走物理网卡绕过 TUN，解决 BigWorld UDP 20013 握手卡死
    "route-exclude-address": dedupe([
      ...(Array.isArray(prevTun["route-exclude-address"])
        ? prevTun["route-exclude-address"]
        : []),
      "8.133.124.0/22",
      "47.123.96.0/20",
    ]),
  });

  // ---------- 5. 分流规则（严格按优先级从上到下匹配） ----------
  const rules = [];

  // (1) 本地回环与局域网直连
  rules.push(
    "DOMAIN-SUFFIX,local,DIRECT",
    "DOMAIN-SUFFIX,localhost,DIRECT",
    "IP-CIDR,127.0.0.0/8,DIRECT,no-resolve",
    "IP-CIDR,10.0.0.0/8,DIRECT,no-resolve",
    "IP-CIDR,172.16.0.0/12,DIRECT,no-resolve",
    "IP-CIDR,192.168.0.0/16,DIRECT,no-resolve",
    "IP-CIDR,100.64.0.0/10,DIRECT,no-resolve",
    "IP-CIDR6,::1/128,DIRECT,no-resolve",
    "IP-CIDR6,fc00::/7,DIRECT,no-resolve",
    "IP-CIDR6,fe80::/10,DIRECT,no-resolve"
  );

  // (1.5) Traffic Lens 透视面板自定义规则（优先级高于内置规则，订阅更新不丢失）
  for (const r of TRAFFIC_LENS_RULES) {
    if (r && typeof r === "string" && r.trim()) {
      rules.push(r.trim());
    }
  }

  // (1.55) 用户自定义直连域名与服务器 IP（置于单进程硬锁之前，确保明确批准的特例始终直连）
  for (const domain of USER_DIRECT_DOMAINS) {
    if (domain && typeof domain === "string") {
      rules.push(`DOMAIN-SUFFIX,${domain.trim()},DIRECT`);
    }
  }
  for (const ip of USER_DIRECT_IPS) {
    if (ip && typeof ip === "string") {
      const cidr = ip.includes("/") ? ip.trim() : `${ip.trim()}/32`;
      const kind = cidr.includes(":") ? "IP-CIDR6" : "IP-CIDR";
      rules.push(`${kind},${cidr},DIRECT,no-resolve`);
    }
  }

  // (1.6) Traffic Lens 单进程代理开关（核心 AI 进程默认锁定 AI 专用，其余默认关闭）
  for (const sw of TRAFFIC_LENS_PROCESS_SWITCHES) {
    if (!sw || !sw.enabled || !sw.process || typeof sw.process !== "string") {
      continue;
    }
    const proc = sw.process.trim();
    if (!proc) continue;
    const target = validTargets.has(sw.policy) ? sw.policy : GROUP_AI;
    if (sw.bypassCN) {
      rules.push(
        `AND,((PROCESS-NAME,${proc}),(NOT,((GEOSITE,cn))),(NOT,((GEOIP,CN)))),${target}`
      );
    } else {
      rules.push(`PROCESS-NAME,${proc},${target}`);
    }
  }

  // (3) 国外流媒体（必须放在 GEOSITE,google 之前，确保 YouTube 走流媒体节点而不是 AI 节点）
  rules.push(
    `GEOSITE,youtube,${GROUP_STREAMING}`,
    `GEOSITE,netflix,${GROUP_STREAMING}`,
    `GEOSITE,disney,${GROUP_STREAMING}`,
    `GEOSITE,spotify,${GROUP_STREAMING}`,
    `GEOSITE,tiktok,${GROUP_STREAMING}`
  );
  const streamingDomains = [
    "yt3.ggpht.com",
    "youtube-nocookie.com",
    "nflxso.net",
    "disney-plus.net",
    "spotifycdn.com",
    "byteoversea.com",
    "twitch.tv",
    "twitchcdn.net",
    "ttvnw.net",
    "jtvnw.net",
    "hbo.com",
    "hbomax.com",
    "max.com",
    "hulu.com",
    "huluim.com",
    "primevideo.com",
    "aiv-cdn.net",
    "aiv-delivery.net",
    "crunchyroll.com",
    "vimeo.com",
    "vimeocdn.com",
    "nicovideo.jp",
    "abema.tv",
    "dailymotion.com",
    "emby.media",
    "tv.apple.com",
    "viu.com",
    "bahamut.com.tw",
    "gamer.com.tw",
    "pornhub.com",
    "phncdn.com",
    "xvideos.com",
    "missav.com",
    "jable.tv",
    "iwara.tv",
    "pv-cdn.net",
  ];
  for (const d of streamingDomains) {
    rules.push(`DOMAIN-SUFFIX,${d},${GROUP_STREAMING}`);
  }

  // (3.5) 大体积模型/仓库下载提前走低倍率下载组，避免被 GEOSITE,category-ai-!cn 抢走
  rules.push(
    `DOMAIN-SUFFIX,huggingface.co,${GROUP_DOWNLOAD}`,
    `DOMAIN-SUFFIX,hf.co,${GROUP_DOWNLOAD}`
  );

  // (4) AI 服务 / 反重力 / Google 登录认证 / 风控验证（必须放在 DOMAIN-SUFFIX,cn 与 GEOSITE,cn 之前！）
  const aiDomains = [
    // Antigravity / Google Gemini / Google AI / OAuth 登录认证 / 各类 Google 后缀
    "antigravity.google",
    "antigravity-unleash.goog",
    "goog",
    "google",
    "pki.goog",
    "pkg.dev",
    "generativelanguage.googleapis.com",
    "ai.google.dev",
    "aistudio.google.com",
    "gemini.google.com",
    "deepmind.google",
    "deepmind.com",
    "labs.google",
    "cloudcode-pa.googleapis.com",
    "daily-cloudcode-pa.googleapis.com",
    "autopush-cloudcode-pa.googleapis.com",
    "geller-pa.googleapis.com",
    "oauth2.googleapis.com",
    "googleapis.com",
    "googleapis.cn",
    "accounts.google.com",
    "gstatic.com",
    "gstatic.cn",
    "googleusercontent.com",
    "googlesource.com",
    "google.com",
    "google.cn",
    "google.com.hk",
    "google.co.jp",
    "google.com.sg",
    "google.com.tw",
    "google.co.uk",
    "g.co",
    "goo.gl",
    "gvt1.com",
    "gvt2.com",
    "gvt3.com",
    "ggpht.com",
    "withgoogle.com",
    "widevine.com",
    "recaptcha.net",
    "1e100.net",
    "firebaseio.com",
    "firebaseapp.com",
    "web.app",
    "appspot.com",
    "run.app",
    "cloudfunctions.net",
    // Claude / Anthropic
    "anthropic.com",
    "claude.ai",
    "claude.com",
    "clau.de",
    "claudeusercontent.com",
    "claude.gg",
    "beyondwickedmapping.org",
    "servd-anthropic-website.b-cdn.net",
    // OpenAI / Codex
    "openai.com",
    "chatgpt.com",
    "chat.com",
    "oaistatic.com",
    "oaiusercontent.com",
    "openaicom.imgix.net",
    "openaicom-api-bdcpf8c6d2e9atf6.z01.azurefd.net",
    "openaicomproductionae4b.blob.core.windows.net",
    "production-openaicom-storage.azureedge.net",
    "sora.com",
    "openai.azure.com",
    "livekit.cloud",
    "identrust.com",
    // 认证、人机验证、支付、Feature Flags 与风控遥测（与主 API 保持同一出口 IP，降低地区不一致风控）
    "auth0.com",
    "auth0.openai.com",
    "arkoselabs.com",
    "client-api.arkoselabs.com",
    "openai-api.arkoselabs.com",
    "funcaptcha.com",
    "challenges.cloudflare.com",
    "turnstile.cloudflare.com",
    "cloudflareinsights.com",
    "nel.cloudflare.com",
    "hcaptcha.com",
    "clerk.com",
    "clerk.dev",
    "clerk.accounts.dev",
    "okta.com",
    "oktacdn.com",
    "workos.com",
    "workoscdn.com",
    "stytch.com",
    "statsig.com",
    "statsigapi.net",
    "featuregates.org",
    "featureassets.org",
    "prodregistryv2.org",
    "intercom.io",
    "intercomcdn.com",
    "intercomassets.com",
    "sentry.io",
    "stripe.com",
    "stripe.network",
    "stripecdn.com",
    "segment.io",
    "segment.com",
    "datadoghq.com",
    "datadoghq.eu",
    "honeycomb.io",
    "launchdarkly.com",
    "posthog.com",
    "amplitude.com",
    "mixpanel.com",
    // VS Code AI / Copilot / Auth / Sync / Tunnels / Cursor / Windsurf / 海外 MCP 平台
    "githubcopilot.com",
    "copilot.github.com",
    "copilot-proxy.githubusercontent.com",
    "copilot-telemetry.githubusercontent.com",
    "origin-tracker.githubusercontent.com",
    "vscode-auth.github.com",
    "vscode.dev",
    "vscode-sync.trafficmanager.net",
    "vscode-sync-insiders.trafficmanager.net",
    "vscodeexperiments.azureedge.net",
    "default.exp-tas.com",
    "tunnels.api.visualstudio.com",
    "cursor.sh",
    "cursor.com",
    "windsurf.com",
    "codeium.com",
    "perplexity.ai",
    "x.ai",
    "grok.com",
    "groq.com",
    "mistral.ai",
    "cohere.com",
    "openrouter.ai",
    "context7.com",
    "modelcontextprotocol.io",
    "smithery.ai",
    "glama.ai",
    "mcp.so",
    "gemini-api-docs-mcp.dev",
  ];

  if (BLOCK_AI_QUIC) {
    for (const d of aiDomains) {
      rules.push(`AND,((NETWORK,UDP),(DST-PORT,443),(DOMAIN-SUFFIX,${d})),REJECT`);
    }
  }
  for (const d of aiDomains) {
    rules.push(`DOMAIN-SUFFIX,${d},${GROUP_AI}`);
  }
  // 高区分度 AI 关键词提前截胡（防 .cn 新马甲域名撞入下方直连规则，避开 ai/gpt/mcp/google 等易误伤短词）
  const aiKeywords = [
    "anthropic",
    "claude",
    "openai",
    "chatgpt",
    "oaiusercontent",
    "oaistatic",
    "antigravity",
    "gemini",
    "deepmind",
    "googleapis",
    "gstatic",
    "githubcopilot",
    "statsig",
    "arkoselabs",
  ];
  for (const kw of aiKeywords) {
    rules.push(`DOMAIN-KEYWORD,${kw},${GROUP_AI}`);
  }
  rules.push(
    `GEOSITE,openai,${GROUP_AI}`,
    `GEOSITE,anthropic,${GROUP_AI}`,
    `GEOSITE,category-ai-!cn,${GROUP_AI}`,
    `GEOSITE,google,${GROUP_AI}`,
    `GEOSITE,google-cn,${GROUP_AI}`,
    // Google 核心 IP 段兜底（防止反重力直连 IP 时漏掉）
    `IP-CIDR,142.250.0.0/15,${GROUP_AI},no-resolve`,
    `IP-CIDR,172.217.0.0/16,${GROUP_AI},no-resolve`,
    `IP-CIDR,172.253.0.0/16,${GROUP_AI},no-resolve`,
    `IP-CIDR,216.58.192.0/19,${GROUP_AI},no-resolve`,
    `IP-CIDR,216.239.32.0/19,${GROUP_AI},no-resolve`,
    `IP-CIDR,74.125.0.0/16,${GROUP_AI},no-resolve`,
    `IP-CIDR,64.233.160.0/19,${GROUP_AI},no-resolve`,
    `IP-CIDR,108.177.0.0/17,${GROUP_AI},no-resolve`
  );

  // (5) 海外开发仓库与下载源
  const downloadDomains = [
    "github.com",
    "githubusercontent.com",
    "githubassets.com",
    "github.io",
    "gitlab.com",
    "bitbucket.org",
    "npmjs.org",
    "npmjs.com",
    "yarnpkg.com",
    "pnpm.io",
    "pypi.org",
    "pythonhosted.org",
    "docker.io",
    "docker.com",
    "ghcr.io",
    "gcr.io",
    "crates.io",
    "rust-lang.org",
    "golang.org",
    "proxy.golang.org",
    "gopkg.in",
    "maven.org",
    "gradle.org",
    "nuget.org",
    "rubygems.org",
    "jsdelivr.net",
    "unpkg.com",
    "visualstudio.com",
    "vsassets.io",
    "vscode-cdn.net",
    "vscode-unpkg.net",
    "open-vsx.org",
    "az764295.vo.msecnd.net",
    "vscode.blob.core.windows.net",
    "builds.dotnet.microsoft.com",
    "packagist.org",
    "getcomposer.org",
    // JetBrains / Adobe / Blender / Unity 大体积安装包与插件下载
    "download.jetbrains.com",
    "download-cdn.jetbrains.com",
    "plugins.jetbrains.com",
    "cache-redirector.jetbrains.com",
    "ccmdls.adobe.com",
    "ccmdl.adobe.com",
    "prod-rel-ffc-ccm.oobesaas.adobe.com",
    "download.blender.org",
    "extensions.blender.org",
    "download.unity3d.com",
    "assetstorev1-prd-cdn.unity3d.com",
    "packages.unity.com",
    // 开发工具链 / 系统镜像 / 包管理器 / 海外网盘
    "brew.sh",
    "quay.io",
    "registry.k8s.io",
    "dl.k8s.io",
    "anaconda.org",
    "repo.anaconda.com",
    "astral.sh",
    "releases.ubuntu.com",
    "archive.ubuntu.com",
    "deb.debian.org",
    "dl.flathub.org",
    "sourceforge.net",
    "chocolatey.org",
    "winget.azureedge.net",
    "cdn.winget.microsoft.com",
    "nodejs.org",
    "python.org",
    "go.dev",
    "mega.nz",
    "mega.co.nz",
    "nightly.link",
  ];
  for (const d of downloadDomains) {
    rules.push(`DOMAIN-SUFFIX,${d},${GROUP_DOWNLOAD}`);
  }
  rules.push(
    `GEOSITE,onedrive,${GROUP_DOWNLOAD}`,
    `GEOSITE,dropbox,${GROUP_DOWNLOAD}`
  );

  // (5.45) 各大游戏平台下载 CDN 优先直连（位于 (5.5) 通用代理 xboxlive.com 及游戏平台 GEOSITE 之前）
  const gameDownloadDirectDomains = [
    // Epic Games
    "epicgames-download1.akamaized.net",
    "download.epicgames.com",
    "download2.epicgames.com",
    "download3.epicgames.com",
    "download4.epicgames.com",
    "fastly-download.epicgames.com",
    "epicgamescdn.com",
    "cdn1.epicgames.com",
    "cdn2.epicgames.com",
    // Xbox / Microsoft Store / Windows Update
    "assets1.xboxlive.com",
    "assets2.xboxlive.com",
    "dlassets.xboxlive.com",
    "dlassets2.xboxlive.com",
    "d1.xboxlive.com",
    "d2.xboxlive.com",
    "xvcf1.xboxlive.com",
    "xvcf2.xboxlive.com",
    "delivery.mp.microsoft.com",
    "windowsupdate.com",
    // EA / Origin
    "origin-a.akamaihd.net",
    "eaassets-a.akamaihd.net",
    "lvlt.cdn.ea.com",
    "akamai.cdn.ea.com",
    "ssl-lvlt.cdn.ea.com",
    // Ubisoft Connect
    "uplaypc-s-ubisoft.cdn.ubi.com",
    "ubistatic-a.akamaihd.net",
    "cdn.ubi.com",
    // Battle.net / Blizzard
    "blzddist1-a.akamaihd.net",
    "blzddist2-a.akamaihd.net",
    "blzddist3-a.akamaihd.net",
    "blzddistkr1-a.akamaihd.net",
    "level3.blizzard.com",
    "cdn.blz-contentstack.com",
    "battle.net.cn",
    "battlenet.com.cn",
    // Riot Games
    "l3cdn.riotgames.com",
    "riotgamespatcher-a.akamaihd.net",
    "riotgamespatcher-a.akamaized.net",
    "riotcdn.net",
    // Rockstar
    "patches.rockstargames.com",
    "gamedownloads-rockstargames-com.akamaized.net",
    // PlayStation / Nintendo / GOG
    "dl.playstation.net",
    "atum.hac.lp1.d4c.nintendo.net",
    "ctest-dl.lp1.ctest.srv.nintendo.net",
    "gog-cdn-fastly.gog.com",
    "gog-cdn-l3.gog.com",
  ];
  for (const d of gameDownloadDirectDomains) {
    rules.push(`DOMAIN-SUFFIX,${d},DIRECT`);
  }

  // (5.5) 明确归入通用代理的海外社交、IP 检测、DoH、Office 接口（减少污染漏网之鱼）
  rules.push(
    `GEOSITE,twitter,${GROUP_PROXY}`,
    `GEOSITE,telegram,${GROUP_PROXY}`,
    `GEOSITE,discord,${GROUP_PROXY}`,
    `GEOSITE,notion,${GROUP_PROXY}`,
    `GEOSITE,figma,${GROUP_PROXY}`,
    `GEOSITE,slack,${GROUP_PROXY}`,
    `GEOSITE,zoom,${GROUP_PROXY}`,
    `GEOSITE,jetbrains,${GROUP_PROXY}`,
    `GEOSITE,adobe,${GROUP_PROXY}`
  );
  const generalProxyDomains = [
    "ip.sb",
    "skk.moe",
    "ipapi.is",
    "ipapi.co",
    "ipwho.is",
    "geojs.io",
    "cloudflare-dns.com",
    "substrate.office.com",
    "reddit.com",
    "redd.it",
    "instagram.com",
    "facebook.com",
    "fbcdn.net",
    "threads.net",
    "whatsapp.com",
    "line.me",
    "bsky.app",
    "deepl.com",
    "crisp.chat",
    "login.live.com",
    "catalog.gamepass.com",
    "xboxlive.com",
    "odc.officeapps.live.com",
    "figma.com",
    "supabase.co",
    "obsidian.md",
    "linear.app",
    "atlassian.com",
    "atlassian.net",
    "jira.com",
    "trello.com",
    "miro.com",
    "airtable.com",
    "coda.io",
    "clickup.com",
    "asana.com",
    "monday.com",
    "loom.com",
    "canva.com",
    "dribbble.com",
    "behance.net",
    "framer.com",
    "webflow.com",
    "sketch.com",
    "spline.design",
    "postman.com",
    "getpostman.com",
    "insomnia.rest",
    "vercel.com",
    "vercel.app",
    "netlify.com",
    "netlify.app",
    "railway.app",
    "render.com",
    "fly.io",
    "heroku.com",
    "dash.cloudflare.com",
    "developers.cloudflare.com",
    "stackoverflow.com",
    "stackexchange.com",
    "sstatic.net",
    "medium.com",
    "dev.to",
    "news.ycombinator.com",
    "mozilla.org",
    "w3schools.com",
    "grammarly.com",
    "raycast.com",
    "1password.com",
    "bitwarden.com",
    "tailscale.com",
    "ngrok.com",
    "ngrok.io",
    "ifconfig.me",
    "ipinfo.io",
    // 海外创作 / 艺术 / 资产平台（避免占用 AI 住宅节点流量）
    "pixiv.net",
    "pixiv.org",
    "pximg.net",
    "ads-pixiv.net",
    "booth.pm",
    "vroid.com",
    "patreon.com",
    "patreonusercontent.com",
    "deviantart.com",
    "deviantart.net",
    "wixmp.com",
    // 通用 Web / 开发基础设施
    "schemastore.org",
    "herokuapp.com",
    "zdassets.com",
    "parastorage.com",
    "cookielaw.org",
    "onesignal.com",
    "awswaf.com",
    "cat.wargaming.net",
    // 海外广告 / RTB 竞价域名（避免每天 400+ 次竞价请求污染 AI 住宅 IP）
    "criteo.com",
    "criteo.net",
    "rubiconproject.com",
    "openx.net",
    "pubmatic.com",
    "adnxs.com",
    "adsafeprotected.com",
    "doubleverify.com",
    "flashtalking.com",
    "quantserve.com",
    "quantcount.com",
    "smartadserver.com",
    "creativecdn.com",
    "media.net",
    "mgid.com",
    "geniee.jp",
    "genieesspv.jp",
    "pbstck.com",
    "ad-score.com",
    "smilewanted.com",
    "sparteo.com",
    "1rx.io",
    "seedtag.com",
    "advolve.io",
    "rapidtag.net",
    "adbind.net",
    "unrulymedia.com",
    "tabmo.io",
    "mc.yandex.ru",
  ];
  for (const d of generalProxyDomains) {
    rules.push(`DOMAIN-SUFFIX,${d},${GROUP_PROXY}`);
  }
  rules.push(`GEOSITE,pixiv,${GROUP_PROXY}`);

  // (5.6) Steam 精准分流：仅商店 / 市场 / 社区与前端静态资源走通用代理，下载与更新留给下方 (6) 直连
  const steamProxyDomains = [
    "store.steampowered.com",
    "checkout.steampowered.com",
    "help.steampowered.com",
    "login.steampowered.com",
    "store.akamai.steamstatic.com",
    "store.fastly.steamstatic.com",
    "store.cloudflare.steamstatic.com",
    "community.steamstatic.com",
    "community.akamai.steamstatic.com",
    "community.fastly.steamstatic.com",
    "community.cloudflare.steamstatic.com",
    "shared.steamstatic.com",
    "shared.akamai.steamstatic.com",
    "shared.fastly.steamstatic.com",
    "shared.cloudflare.steamstatic.com",
    "avatars.steamstatic.com",
    "avatars.akamai.steamstatic.com",
    "avatars.fastly.steamstatic.com",
    "avatars.cloudflare.steamstatic.com",
    "clan.akamai.steamstatic.com",
    "clan.fastly.steamstatic.com",
    "clan.cloudflare.steamstatic.com",
    "video.akamai.steamstatic.com",
    "video.fastly.steamstatic.com",
  ];
  rules.push(`DOMAIN-SUFFIX,steamcommunity.com,${GROUP_PROXY}`);
  for (const d of steamProxyDomains) {
    rules.push(`DOMAIN,${d},${GROUP_PROXY}`);
  }
  rules.push("DOMAIN,disabled.invalid,REJECT");

  // (5.65) 各大游戏平台大陆可直连下载域名（位于 Steam 商店代理规则之后）
  rules.push("GEOSITE,category-games@cn,DIRECT");

  // (5.66) 各大游戏平台商店 / 登录 / 社区走通用代理（下载 CDN 已在 (5.45) 提前直连）
  rules.push(
    `GEOSITE,epicgames,${GROUP_PROXY}`,
    `GEOSITE,ea,${GROUP_PROXY}`,
    `GEOSITE,ubisoft,${GROUP_PROXY}`,
    `GEOSITE,blizzard,${GROUP_PROXY}`,
    `GEOSITE,riot,${GROUP_PROXY}`
  );

  // (6) 国内云厂商、开发镜像站、常用国内站点（直连，含 SSH 22 端口）
  const directDomains = [
    // 阿里云 / 阿里系
    "aliyun.com",
    "aliyuncs.com",
    "alibabacloud.com",
    "alicdn.com",
    "alidns.com",
    "alibaba.com",
    "taobao.com",
    "tmall.com",
    "dingtalk.com",
    // 腾讯云 / 腾讯系
    "tencent.com",
    "myqcloud.com",
    "qcloud.com",
    "qcloudcdn.com",
    "gtimg.com",
    "qq.com",
    "wechat.com",
    "weixin.qq.com",
    // 其他国内云 & 开发镜像源
    "huaweicloud.com",
    "hwdns.net",
    "baidubce.com",
    "volcengine.com",
    "ucloud.cn",
    "qiniu.com",
    "qiniucdn.com",
    "jdcloud.com",
    "ctyun.cn",
    "bt.cn",
    "rsproxy.cn",
    "gh-proxy.com",
    "gh-proxy.org",
    "npmmirror.com",
    "registry.npmmirror.com",
    "tuna.tsinghua.edu.cn",
    "mirrors.ustc.edu.cn",
    "mirrors.aliyun.com",
    "mirrors.cloud.tencent.com",
    "gitee.com",
    "csdn.net",
    // B站 / 抖音 / 字节 / 小红书 / 常见国内站点
    "bilibili.com",
    "biliapi.com",
    "biliapi.net",
    "biligame.com",
    "biligame.net",
    "bilivideo.com",
    "bilivideo.cn",
    "hdslb.com",
    "b23.tv",
    "acgvideo.com",
    "douyin.com",
    "douyinpic.com",
    "douyinvod.com",
    "douyincdn.com",
    "douyinstatic.com",
    "iesdouyin.com",
    "bytedance.com",
    "byteimg.com",
    "bytecdn.cn",
    "byted-static.com",
    "snssdk.com",
    "zijieapi.com",
    "toutiao.com",
    "toutiaopic.com",
    "bdurl.net",
    "pstatp.com",
    "amemv.com",
    "ixigua.com",
    "xiaohongshu.com",
    "xhscdn.com",
    "xhslink.com",
    "zhihu.com",
    "weibo.com",
    "jd.com",
    "163.com",
    "126.com",
    "baidu.com",
    "bdstatic.com",
    "feishu.cn",
    "edge.microsoft.com",
    "storeedgefd.dsx.mp.microsoft.com",
    "fd.api.iris.microsoft.com",
    "events.data.microsoft.com",
    "client.wns.windows.com",
    "activity.windows.com",
    "settings-win.data.microsoft.com",
    "cs.dds.microsoft.com",
    "pti.store.microsoft.com",
    "win1910.ipv6.microsoft.com",
    "sogou.com",
    "qpic.cn",
    "ts-crl.ws.symantec.com",
    "ts-ocsp.ws.symantec.com",
    "crl3.digicert.com",
    "ocsp.digicert.com",
    "crl.quovadisglobal.com",
    "ocsp.quovadisglobal.com",
    "crl.comodoca.com",
    "ocsp.comodoca.com",
    "ocsp.sectigo.com",
    "ocsp.intel.com",
    "c.lencr.org",
    "kaizen.nvidia.com",
    "ota.nvidia.com",
    "download.nvidia.com",
    "ota-downloads.nvidia.com",
    "gfe.nvidia.com",
    "nvidia.cn",
    "msedge.api.cdp.microsoft.com",
    "displaycatalog.mp.microsoft.com",
    "oneocsp.microsoft.com",
    "ocsp.rootca1.amazontrust.com",
    "telemetry.visualstudio.microsoft.com",
    "windows.policies.live.net",
    "storecatalogrevocation.storequality.microsoft.com",
    "ocsp-certum.com",
    // 坦克世界国服 & 360 Wargaming 直连
    "wotgame.cn",
    "wggames.cn",
    "cat-cn.wargaming.net",
    "ouj.com",
    // 国内办公生产力与网盘直连
    "wps.cn",
    "wps.com",
    "wpscdn.cn",
    "ksord.com",
    "kdocs.cn",
    "larkoffice.com",
    "feishucdn.com",
    "yuque.com",
    "lanhuapp.com",
    "js.design",
    "mastergo.com",
    "apifox.cn",
    "apifox.com",
    "alipan.com",
    "aliyundrive.com",
    "baidupcs.com",
    "quark.cn",
    "ndcpp.com",
    "pool.ntp.org",
    "time.windows.com",
    "edge-consumer-static.azureedge.net",
    "go.microsoft.com",
    "smartscreen.microsoft.com",
    "prod.do.dsp.mp.microsoft.com",
    "config.edge.skype.com",
    "ngx.download.nvidia.com",
    "ops-gx.nvidia.com",
    "t1.kakaocdn.net",
    "stat.tiara.kakao.com",
    // Steam 下载 / 客户端更新 / CM 调度 / 大陆 CDN 直连（位于 (5.6) 商店/市场代理规则之后）
    "steamcontent.com",
    "steamserver.net",
    "steam-chat.com",
    "steamconnecttest.com",
    "steamstatic.com",
    "steampowered.com",
    "steampipe.akamaized.net",
    "steampipe-kr.akamaized.net",
    "steampipe-partner.akamaized.net",
    "st.dl.eccdnx.com",
    "st.dl.bscstorage.net",
    "st.dl.pinyuncloud.com",
    "dl.steam.clngaa.com",
    "pphimalayanrt.com",
    "queniuqe.com",
    "cn",
  ];
  for (const d of directDomains) {
    rules.push(`DOMAIN-SUFFIX,${d},DIRECT`);
  }
  rules.push(
    "PROCESS-NAME,QQ.exe,DIRECT",
    "PROCESS-NAME,Weixin.exe,DIRECT",
    "PROCESS-NAME,HipsDaemon.exe,DIRECT"
  );

  // (7) 国内域名与国内 IP 兜底直连（确保未列出的国内站点、国内云 SSH 22、国内 MCP 均直连）
  rules.push("GEOSITE,steam@cn,DIRECT");
  rules.push("GEOSITE,microsoft@cn,DIRECT");
  rules.push("GEOSITE,apple-cn,DIRECT");
  rules.push("GEOSITE,cn,DIRECT");
  rules.push("GEOIP,CN,DIRECT");

  // (8) 其余海外流量与海外 MCP 统一走漏网之鱼（默认与 AI 专用保持同一网络环境，防漏网跨区风控）
  rules.push(`MATCH,${GROUP_FALLBACK}`);

  config.rules = rules;
  return config;
}
