const { defineConfig } = require("eslint/config");
const expoConfig = require("eslint-config-expo/flat");
const eslintPluginPrettierRecommended = require("eslint-plugin-prettier/recommended");

const typeScriptConfig = expoConfig.find(config => config.files?.includes("**/*.ts"));

const SOURCE_FILES = ["**/*.{ts,tsx}"];
const TEST_FILES = ["**/__tests__/**", "**/*.test.{ts,tsx}", "**/*.type-test.ts"];

// no-restricted-imports / no-restricted-syntax 在 flat config 里后者覆盖前者，不会合并，
// 所以每个目录的限制都在这里显式叠加。
function restrictImports(...sets) {
  return [
    "error",
    {
      paths: sets.flatMap(set => set.paths ?? []),
      patterns: sets.flatMap(set => set.patterns ?? []),
    },
  ];
}

const allSourceImports = {
  paths: [
    {
      name: "react-native-safe-area-context",
      importNames: ["useSafeAreaFrame"],
      message:
        "Use ~/hooks/useWindowSize: useSafeAreaFrame can update hundreds of ms after rotation and mixes portrait/landscape layouts with breakpoint classes.",
    },
  ],
  patterns: [{ group: ["../*"], message: "Import through the ~/ alias instead of parent-relative paths." }],
};

const uiLayerImports = {
  paths: [
    { name: "@bilisound/player", message: "UI uses ~/features/player or ~/features/playback, not the player module." },
    { name: "@bilisound/sdk", message: "UI uses ~/features/bilibili; SDK DTOs stay behind that boundary." },
  ],
  patterns: [
    {
      group: ["@bilisound/player/*", "@bilisound/sdk/*", "~/storage", "~/storage/*", "~/api", "~/api/*"],
      message:
        "UI reaches business capabilities only through ~/features/<domain> (storage keys and API clients stay inside features).",
    },
    {
      group: ["~/features/*/*", "!~/features/theme/*", "!~/features/theme/components/*"],
      message:
        "Import the feature's public API from ~/features/<domain> (its index.ts). features/theme has no index and is the only exception.",
    },
  ],
};

const storeImports = {
  patterns: [
    {
      group: ["~/features", "~/features/*", "~/storage", "~/storage/*", "~/api", "~/api/*", "@bilisound/*"],
      message: "store/ holds UI-only interaction state; business state belongs in features/<domain>.",
    },
  ],
};

const uiNextImports = {
  paths: [
    { name: "nativewind", message: "components/ui-next is StyleSheet-only." },
    { name: "react-native-css", message: "components/ui-next is StyleSheet-only." },
  ],
  patterns: [
    { group: ["nativewind/*", "react-native-css/*"], message: "components/ui-next is StyleSheet-only." },
    {
      group: ["@gluestack-ui/*", "~/components/ui", "~/components/ui/*"],
      message: "components/ui-next must not depend on the Gluestack layer it replaces.",
    },
  ],
};

const migrationImports = {
  paths: [
    {
      name: "~/storage/sqlite/schema",
      message:
        "Historical migration steps must use SQL frozen at their version; the live Drizzle schema gains columns that do not exist yet at that step.",
    },
  ],
};

// 只检查 RN 组件（大写开头）；<pre> 等 DOM 元素只在 Web 分支里渲染。
const NATIVE_CLASS_NAME = "JSXOpeningElement[name.name=/^[A-Z]/] > JSXAttribute[name.name='className']";
const nativeUnsupportedClasses = {
  "flex-0": "Tailwind v4 flex-0 is flex: 0 (flexBasis 0%) and collapses the element on native.",
  "basis-auto": "Dropped on native (no React Native equivalent).",
  "overflow-auto": "Dropped on native (no React Native equivalent).",
  fixed: "Dropped on native (no React Native equivalent).",
};
const classNameUtilitySelectors = Object.entries(nativeUnsupportedClasses).flatMap(([cls, message]) => {
  const pattern = `/(^|\\s)${cls}(\\s|$)/`;
  return [
    { selector: `${NATIVE_CLASS_NAME} Literal[value=${pattern}]`, message: `"${cls}": ${message}` },
    { selector: `${NATIVE_CLASS_NAME} TemplateElement[value.raw=${pattern}]`, message: `"${cls}": ${message}` },
  ];
});

const allSourceSyntax = [
  ...classNameUtilitySelectors,
  {
    selector: "JSXOpeningElement[name.name='TabList']:not(:has(JSXAttribute[name.name='asChild']))",
    message:
      "TabList renders a SafeAreaView since expo-router 58; without asChild the side insets are applied twice and the landscape rail overflows.",
  },
];

const uiNextSyntax = [
  ...allSourceSyntax,
  {
    selector: "JSXAttribute[name.name='className']",
    message: "components/ui-next uses StyleSheet.create, not className.",
  },
  {
    selector: "CallExpression[callee.name='forwardRef'], CallExpression[callee.property.name='forwardRef']",
    message: "React 19: accept ref as a regular prop.",
  },
];

module.exports = defineConfig([
  expoConfig,
  eslintPluginPrettierRecommended,

  {
    ignores: ["dist/*", ".expo/**/*"],
  },
  {
    ...typeScriptConfig,
    files: ["scripts/**/*.mts"],
  },
  {
    rules: {
      "react/display-name": "off",
      "react-hooks/immutability": "off",
      "react-hooks/refs": "off",
      "react-hooks/set-state-in-effect": "off",
      "react-hooks/purity": "off",
    },
  },

  // 架构边界
  {
    files: SOURCE_FILES,
    ignores: TEST_FILES,
    rules: {
      "no-restricted-imports": restrictImports(allSourceImports),
      "no-restricted-syntax": ["error", ...allSourceSyntax],
    },
  },
  {
    files: ["app/**/*.{ts,tsx}", "components/**/*.{ts,tsx}", "hooks/**/*.{ts,tsx}"],
    ignores: TEST_FILES,
    rules: { "no-restricted-imports": restrictImports(allSourceImports, uiLayerImports) },
  },
  {
    files: ["components/ui-next/**/*.{ts,tsx}"],
    ignores: TEST_FILES,
    rules: {
      "no-restricted-imports": restrictImports(allSourceImports, uiLayerImports, uiNextImports),
      "no-restricted-syntax": ["error", ...uiNextSyntax],
    },
  },
  {
    files: ["store/**/*.{ts,tsx}"],
    ignores: TEST_FILES,
    rules: { "no-restricted-imports": restrictImports(allSourceImports, storeImports) },
  },
  {
    files: ["utils/migration/**/*.{ts,tsx}"],
    ignores: TEST_FILES,
    rules: { "no-restricted-imports": restrictImports(allSourceImports, migrationImports) },
  },
  {
    // 顶层 import / export 会把它变成模块，`declare module "*.png"` 随之失去全局效果。
    files: ["global.d.ts"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector:
            "Program > :matches(ImportDeclaration, ExportNamedDeclaration, ExportDefaultDeclaration, ExportAllDeclaration)",
          message: 'global.d.ts must stay a global script; use inline import("...").Type instead.',
        },
      ],
    },
  },
]);
