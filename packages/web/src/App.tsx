import {
  ApiOutlined,
  AuditOutlined,
  DashboardOutlined,
  FileSearchOutlined,
  FundProjectionScreenOutlined,
  GlobalOutlined,
  HeartOutlined,
  LogoutOutlined,
  MoonOutlined,
  SunOutlined,
  ToolOutlined,
  UserOutlined
} from "@ant-design/icons";
import { Button, Layout, Menu, Spin, Typography } from "antd";
import { useLocation, useNavigate } from "react-router-dom";
import { useAppPreferences } from "./context/app-provider";
import { useAuth } from "./context/auth-provider";
import { LoginPage } from "./pages/login-page";
import { AppRoutes } from "./router";

export default function App() {
  const location = useLocation();
  const navigate = useNavigate();
  const { locale, setLocale, setTheme, t, theme } = useAppPreferences();
  const { isLoading, logout, user } = useAuth();
  const isLiveBoardScreen = /^\/boards\/[^/]+\/live$/.test(location.pathname);
  const selectedKey = location.pathname === "/" ? "/" : `/${location.pathname.split("/")[1]}`;
  const toolbarStyle = {
    background: "#2e8087",
    borderColor: "transparent",
    boxShadow: "0 12px 20px rgba(17, 111, 118, 0.18)"
  } as const;
  const navigationItems = [
    { key: "/", label: t("overview"), icon: <DashboardOutlined /> },
    { key: "/monitors", label: t("monitors"), icon: <ApiOutlined /> },
    { key: "/boards", label: t("liveBoards"), icon: <FundProjectionScreenOutlined /> },
    { key: "/tools", label: t("developerTools"), icon: <ToolOutlined /> }
  ];

  if (user?.role === "admin") {
    navigationItems.push({ key: "/system-health", label: t("systemHealth"), icon: <HeartOutlined /> });
    navigationItems.push({ key: "/audit-logs", label: t("auditLogs"), icon: <FileSearchOutlined /> });
  }

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Spin size="large" />
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  if (isLiveBoardScreen) {
    return (
      <div className="live-board-screen-shell">
        <AppRoutes />
      </div>
    );
  }

  return (
    <Layout className="app-shell min-h-screen px-4 py-4 md:px-6 md:py-6">
      <div className="workspace-shell">
        <Layout.Sider
          width={273}
          className="workspace-sidebar workspace-divider border-r"
          data-testid="workspace-sidebar"
          data-sidebar-fixed="sticky"
          data-sidebar-fill="viewport"
        >
          <div className="flex h-full flex-col">
            <div className="workspace-divider border-b px-5 py-5">
              <div className="workspace-brand-mark">
                SRE Monitor
              </div>
              <Typography.Title level={4} className="workspace-sidebar-title !mb-1 !mt-3">
                {t("workspaceTitle")}
              </Typography.Title>
              <Typography.Paragraph className="workspace-sidebar-copy !mb-0">
                {t("workspaceCopy")}
              </Typography.Paragraph>
            </div>
            <div className="workspace-sidebar-nav px-3 py-4">
              <div className="workspace-section-label px-3 pb-2">
                Workspace
              </div>
              <Menu
                mode="inline"
                theme="light"
                selectedKeys={[selectedKey]}
                items={navigationItems}
                className="workspace-nav border-0 bg-transparent"
                onClick={({ key }) => {
                  if (key === "/tools") {
                    navigate("/tools/api-console");
                    return;
                  }

                  navigate(String(key));
                }}
              />
            </div>
          </div>
        </Layout.Sider>
        <Layout className="workspace-main">
          <Layout.Header
            className="workspace-toolbar workspace-divider flex h-14 items-center justify-between border-b px-5"
            data-testid="workspace-toolbar"
            data-toolbar-rounded="true"
            style={toolbarStyle}
          >
            <div className="toolbar-cluster toolbar-cluster--nav">
              <Button
                className="toolbar-nav-button"
                data-testid="toolbar-security-rules-button"
                onClick={() => navigate("/security-rules")}
              >
                {t("securityRules")}
              </Button>
            </div>
            <div className="toolbar-action-row" data-testid="toolbar-user-panel">
              <div className="toolbar-cluster toolbar-cluster--preferences">
                <Button
                  className="toolbar-preference-button"
                  icon={theme === "dark" ? <MoonOutlined /> : <SunOutlined />}
                  title={theme === "dark" ? t("themeDark") : t("themeLight")}
                  onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
                >
                  {theme === "dark" ? t("themeDark") : t("themeLight")}
                </Button>
                <span className="toolbar-divider" aria-hidden="true" />
                <Button
                  className="toolbar-preference-button"
                  icon={<GlobalOutlined />}
                  onClick={() => setLocale(locale === "en" ? "zh" : "en")}
                >
                  {locale === "en" ? t("languageEnglish") : t("languageChinese")}
                </Button>
              </div>
              <div className="toolbar-cluster toolbar-cluster--account">
                <div className="toolbar-user-chip" data-testid="toolbar-user-button">
                  <span className="toolbar-user-icon" aria-hidden="true">
                    <UserOutlined />
                  </span>
                  <span className="toolbar-user-chip__name">{user.username}</span>
                </div>
                <Button className="toolbar-logout-button" icon={<LogoutOutlined />} onClick={() => void logout()}>
                  {t("logout")}
                </Button>
              </div>
            </div>
          </Layout.Header>
          <Layout.Content className="workspace-content px-5 py-5 md:px-6">
            <AppRoutes />
          </Layout.Content>
        </Layout>
      </div>
    </Layout>
  );
}
