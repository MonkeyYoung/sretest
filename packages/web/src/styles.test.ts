import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const styles = readFileSync(resolve(__dirname, "./styles.css"), "utf8");

describe("theme styles", () => {
  it("defines dark-mode overrides for login surfaces", () => {
    expect(styles).toContain(":root[data-theme=\"dark\"] .login-screen");
    expect(styles).toContain(":root[data-theme=\"dark\"] .login-shell");
    expect(styles).toContain(":root[data-theme=\"dark\"] .login-panel-card");
    expect(styles).toContain(":root[data-theme=\"dark\"] .login-stat-card");
  });

  it("defines dark-mode overrides for toolbar buttons", () => {
    expect(styles).toContain(".workspace-toolbar::before");
    expect(styles).toContain(".toolbar-logout-button.ant-btn");
    expect(styles).toContain("[data-theme=\"dark\"] .workspace-toolbar::before");
  });

  it("applies the compact desktop scale", () => {
    expect(styles).toContain("html {");
    expect(styles).toContain("zoom: 0.81");
  });

  it("defines the refined login card and submit interactions", () => {
    expect(styles).toContain(".login-stat-card:hover");
    expect(styles).toContain(".login-submit-button.ant-btn:hover");
    expect(styles).toContain(".ant-btn:hover:not(.login-submit-button)");
    expect(styles).toContain(".ant-btn-primary:hover:not(.login-submit-button)");
    expect(styles).toContain("transform: translateY(-2px)");
    expect(styles).toContain("box-shadow: 0 16px 28px rgba(21, 32, 63, 0.09)");
    expect(styles).toContain("width: 100%");
    expect(styles).toContain("filter: none");
    expect(styles).toContain("background: linear-gradient(135deg, #0d6773 0%, #0f6f79 100%) !important");
  });

  it("defines branded colors for recent request method tags", () => {
    expect(styles).toContain(".api-console-method-tag.ant-tag");
    expect(styles).toContain(".api-console-method-tag.ant-tag-green");
  });

  it("defines refined warning colors for live board and overall health rings", () => {
    expect(styles).toContain(".live-board-card--warning:hover");
    expect(styles).toContain("#b88a2f");
    expect(styles).toContain("#f3e7c5");
    expect(styles).toContain(".overall-health-card--attention .overall-health-card__ring");
  });
});
