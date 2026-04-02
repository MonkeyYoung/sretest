import { Card, Col, Row, Tag } from "antd";
import { useAppPreferences } from "../context/app-provider";

const SECURITY_RULES = [
  {
    scope: "Auth",
    titleEn: "Login throttling",
    titleZh: "登录限流",
    bulletsEn: ["60 seconds max 5 attempts per IP + username", "Repeated failures receive HTTP 429"],
    bulletsZh: ["同一 IP + 用户名 60 秒最多 5 次", "连续失败会返回 HTTP 429"]
  },
  {
    scope: "Monitors",
    titleEn: "Monitor write throttling",
    titleZh: "监控项写操作限流",
    bulletsEn: [
      "Create: 30 seconds max 5 requests per user + IP",
      "Update: 30 seconds max 10 requests per user + IP",
      "Delete: 30 seconds max 5 requests per user + IP",
      "Probe interval must be at least 10 seconds",
      "Probe timeout must stay within 500 - 30000 ms",
      "HTTP/TCP targets follow the same resolved-address policy as developer tools",
      "HTTP probes prefer curl and fall back to the Node client",
      "Site-like HTTPS entry URLs may default to following redirects; API and callback-like targets should usually keep redirects disabled"
    ],
    bulletsZh: [
      "创建：同一用户 + IP，30 秒最多 5 次",
      "编辑：同一用户 + IP，30 秒最多 10 次",
      "删除：同一用户 + IP，30 秒最多 5 次",
      "巡检间隔最短 10 秒",
      "探测超时时间必须在 500 - 30000 毫秒之间",
      "HTTP/TCP 目标和开发者工具共用同一套解析后地址安全校验",
      "HTTP 探测优先使用 curl，失败后回退到 Node 客户端",
      "形似站点入口的 HTTPS 地址会默认建议开启重定向；API、回调等固定接口通常建议关闭"
    ]
  },
  {
    scope: "Boards",
    titleEn: "Live board mutation throttling",
    titleZh: "实时看板写操作限流",
    bulletsEn: [
      "Create: 30 seconds max 5 requests per user + IP",
      "Update: 30 seconds max 10 requests per user + IP",
      "Delete: 30 seconds max 5 requests per user + IP",
      "Add or remove board items: 10 seconds max 10 requests per user + IP",
      "Board probe intervals follow the same 10-second minimum and 30-second timeout ceiling",
      "Board HTTP/TCP items follow the same resolved-address policy and HTTP request strategy as developer tools",
      "Board HTTP items can also choose whether to follow redirects"
    ],
    bulletsZh: [
      "创建：同一用户 + IP，30 秒最多 5 次",
      "编辑：同一用户 + IP，30 秒最多 10 次",
      "删除：同一用户 + IP，30 秒最多 5 次",
      "新增或删除看板项目：同一用户 + IP，10 秒最多 10 次",
      "看板中的探测项同样遵循最短 10 秒间隔与 30000 毫秒超时上限",
      "看板里的 HTTP/TCP 探测项与开发者工具共用相同的解析后地址校验和 HTTP 请求策略",
      "看板中的 HTTP 探测项同样可以按需开启或关闭重定向"
    ]
  },
  {
    scope: "Proxy",
    titleEn: "Developer tools guardrails",
    titleZh: "开发者工具代理防护",
    bulletsEn: [
      "Viewer: 5 seconds max 1 request; Admin: 2 seconds max 1 request",
      "Viewer HTTP mode is limited to GET; TCP remains available",
      "Allows RFC1918 intranet HTTP/TCP targets, but still blocks localhost, loopback, 0.0.0.0, and link-local targets",
      "HTTP proxy requests can optionally follow redirects and time out within 30 seconds",
      "Site-like HTTPS entry URLs may default to following redirects; API and callback-like targets should usually keep redirects disabled"
    ],
    bulletsZh: [
      "只读用户 5 秒 1 次；管理员 2 秒 1 次",
      "只读用户在 HTTP 模式下仅允许 GET，请求 TCP 仍然可用",
      "允许探测 RFC1918 内网 HTTP/TCP 目标，但仍然阻止 localhost、回环、0.0.0.0 与链路本地风险目标",
      "HTTP 代理请求可按需开启自动跟随重定向，且超时时间不超过 30 秒",
      "形似站点入口的 HTTPS 地址会默认建议开启重定向；API、回调等固定接口通常建议关闭"
    ]
  },
  {
    scope: "Sessions",
    titleEn: "Session and credential protections",
    titleZh: "会话与凭据保护",
    bulletsEn: [
      "Passwords are stored with scrypt hashes",
      "Sessions expire after 2 hours idle time and 24 hours absolute lifetime",
      "Protected routes require a valid session cookie"
    ],
    bulletsZh: [
      "密码使用 scrypt 哈希存储",
      "会话空闲 2 小时失效，最长 24 小时失效",
      "受保护接口必须携带有效会话 Cookie"
    ]
  }
];

export function SecurityRulesPage() {
  const { locale, t } = useAppPreferences();

  return (
    <div className="space-y-6">
      <div className="page-header-block">
        <h1 className="page-heading">{t("securityRulesTitle")}</h1>
        <p className="page-description">{t("securityRulesSubtitle")}</p>
      </div>

      <Row gutter={[16, 16]}>
        {SECURITY_RULES.map((rule) => (
          <Col key={rule.titleEn} xs={24} md={12}>
            <Card className="surface-card h-full">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="page-title text-lg font-semibold">
                  {locale === "zh" ? rule.titleZh : rule.titleEn}
                </h2>
                <Tag className="security-rule-scope-tag">{rule.scope}</Tag>
              </div>
              <div className="space-y-2">
                {(locale === "zh" ? rule.bulletsZh : rule.bulletsEn).map((item) => (
                  <p key={item} className="page-description !mb-0">
                    {item}
                  </p>
                ))}
              </div>
            </Card>
          </Col>
        ))}
      </Row>
    </div>
  );
}
