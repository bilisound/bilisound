/**
 * 不适合写成 lint 规则的仓库约定。失败信息说明原因；确有必要改动时，连同这里一起改。
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const APP_ROOT = join(__dirname, "..");
const readJson = (path: string) => JSON.parse(readFileSync(path, "utf8"));

describe("UI stack", () => {
  it("does not grow the Gluestack wrapper layer (new shared components go to components/ui-next)", () => {
    expect(readdirSync(join(APP_ROOT, "components/ui")).sort()).toEqual([
      "actionsheet",
      "alert-dialog",
      "android-ripple.ts",
      "box",
      "button",
      "checkbox",
      "form-control",
      "gluestack-ui-provider",
      "heading",
      "menu",
      "modal",
      "pressable",
      "skeleton",
      "slider",
      "switch",
      "text",
      "utils",
      "vstack",
    ]);
  });

  it("pins nativewind and react-native-css as the exact pair nativewind expects", () => {
    const deps = readJson(join(APP_ROOT, "package.json")).dependencies;
    const nativewind = readJson(join(APP_ROOT, "node_modules/nativewind/package.json"));
    expect(deps.nativewind).toMatch(/^\d/);
    expect(deps["react-native-css"]).toMatch(/^\d/);
    expect(nativewind.peerDependencies["react-native-css"]).toBe(deps["react-native-css"]);
  });

  it("keeps rem at 16px on native (NativeWind v5 defaults to 14 and would shrink every rem size)", () => {
    expect(readFileSync(join(APP_ROOT, "metro.config.js"), "utf8")).toMatch(/inlineRem:\s*16\b/);
  });

  it("does not give theme channel variables CSS defaults (react-native-css would inline them at build time)", () => {
    const css = readFileSync(join(APP_ROOT, "global.css"), "utf8");
    const channelDefaults = css.match(/^\s*--(?!color-)[a-z]+-\d{2,3}\s*:/gm) ?? [];
    expect(channelDefaults).toEqual([]);
  });
});
