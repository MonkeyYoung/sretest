import { GlobalOutlined, MoonOutlined, SunOutlined } from "@ant-design/icons";
import { Alert, Button, Form, Input, Typography } from "antd";
import { useState } from "react";
import { MAX_USERNAME_LENGTH } from "../config/limits";
import { useAppPreferences } from "../context/app-provider";
import { useAuth } from "../context/auth-provider";

export function LoginPage() {
  const { login } = useAuth();
  const { locale, setLocale, setTheme, t, theme } = useAppPreferences();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  return (
    <div className="login-screen px-5 py-5 md:px-8 md:py-8">
      <div className="login-shell">
        <section className="login-hero">
          <div className="login-hero-toolbar">
            <div className="login-brand">
              <div className="login-brand-icon">
                <span />
              </div>
              <div>
                <div className="login-brand-title">{t("loginBrandTitle")}</div>
                <div className="login-brand-subtitle">{t("loginBrandSubtitle")}</div>
              </div>
            </div>
            <div className="toolbar-action-row">
              <Button
                className="toolbar-action-button"
                icon={theme === "dark" ? <MoonOutlined /> : <SunOutlined />}
                title={theme === "dark" ? t("themeDark") : t("themeLight")}
                onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
              >
                {theme === "dark" ? t("themeDark") : t("themeLight")}
              </Button>
              <Button
                className="toolbar-action-button"
                icon={<GlobalOutlined />}
                onClick={() => setLocale(locale === "en" ? "zh" : "en")}
              >
                {locale === "en" ? t("languageEnglish") : t("languageChinese")}
              </Button>
            </div>
          </div>
          <div className="login-hero-content">
            <div className="login-eyebrow">{t("loginEyebrow")}</div>
            <Typography.Title level={1} className="login-hero-title">
              {t("loginHeroTitle")}
            </Typography.Title>
            <Typography.Paragraph className="login-hero-copy">
              {t("loginHeroSubtitle")}
            </Typography.Paragraph>
            <div className="login-stat-grid">
              <article className="login-stat-card">
                <div className="login-stat-label">{t("loginMetricAssets")}</div>
                <div className="login-stat-value">{t("loginMetricAssetsValue")}</div>
                <div className="login-stat-copy">{t("loginMetricAssetsCopy")}</div>
              </article>
              <article className="login-stat-card">
                <div className="login-stat-label">{t("loginMetricSignals")}</div>
                <div className="login-stat-value">{t("loginMetricSignalsValue")}</div>
                <div className="login-stat-copy">{t("loginMetricSignalsCopy")}</div>
              </article>
              <article className="login-stat-card">
                <div className="login-stat-label">{t("loginMetricStatus")}</div>
                <div className="login-stat-value">{t("loginMetricStatusValue")}</div>
                <div className="login-stat-copy">{t("loginMetricStatusCopy")}</div>
              </article>
            </div>
            <div className="login-hero-footer">{t("loginFooterCopy")}</div>
          </div>
        </section>

        <section className="login-panel">
          <div className="login-panel-card">
            <div className="space-y-2">
              <Typography.Title level={2} className="login-panel-title">
                {t("loginTitle")}
              </Typography.Title>
              <Typography.Paragraph className="login-panel-copy">
                {t("loginSubtitle")}
              </Typography.Paragraph>
            </div>

            <Form
              className="mt-8"
              layout="vertical"
              onFinish={async (values: { username: string; password: string }) => {
                try {
                  setError(null);
                  setLoading(true);
                  await login(values);
                } catch (value) {
                  setError(value instanceof Error ? value.message : t("loginFailed"));
                } finally {
                  setLoading(false);
                }
              }}
            >
              <Form.Item
                label={t("loginUsername")}
                name="username"
                rules={[{ required: true, message: t("loginUsername") }]}
              >
                <Input
                  aria-label={t("loginUsername")}
                  autoComplete="username"
                  className="login-input"
                  maxLength={MAX_USERNAME_LENGTH}
                />
              </Form.Item>

              <Form.Item
                label={t("loginPassword")}
                name="password"
                rules={[{ required: true, message: t("loginPassword") }]}
              >
                <Input.Password
                  aria-label={t("loginPassword")}
                  autoComplete="current-password"
                  className="login-input"
                />
              </Form.Item>

              {error ? <Alert className="mb-4" type="error" message={error} /> : null}

              <div className="login-submit-row">
                <Button htmlType="submit" loading={loading} className="login-submit-button">
                  {t("loginSubmit")}
                </Button>
              </div>
            </Form>
          </div>
        </section>
      </div>
    </div>
  );
}
