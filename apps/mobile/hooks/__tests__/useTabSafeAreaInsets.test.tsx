import React from "react";
import TestRenderer, { act } from "react-test-renderer";

import { TabSafeAreaContext, useTabSafeAreaInsets } from "../useTabSafeAreaInsets";

let mockUseNativeTabs = false;
const providerInsets = { top: 62, bottom: 139, left: 0, right: 0 };

jest.mock("~/constants/platform", () => ({
  IS_ANDROID_RIPPLE_ENABLED: false,
  get USE_NATIVE_TABS() {
    return mockUseNativeTabs;
  },
}));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => providerInsets,
}));

function readInsets(contextInsets: typeof providerInsets) {
  let result: ReturnType<typeof useTabSafeAreaInsets> | undefined;
  function Probe() {
    result = useTabSafeAreaInsets();
    return null;
  }
  act(() => {
    TestRenderer.create(
      <TabSafeAreaContext.Provider value={contextInsets}>
        <Probe />
      </TabSafeAreaContext.Provider>,
    );
  });
  return result;
}

describe("useTabSafeAreaInsets", () => {
  const contextInsets = { top: 47, bottom: 0, left: 0, right: 0 };

  it("native tabs 模式下返回当前页面 safe area provider 的值", () => {
    mockUseNativeTabs = true;
    expect(readInsets(contextInsets)).toEqual(providerInsets);
  });

  it("其它情况下返回 TabSafeAreaContext 的值", () => {
    mockUseNativeTabs = false;
    expect(readInsets(contextInsets)).toEqual(contextInsets);
  });
});
