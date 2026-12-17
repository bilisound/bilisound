import { getPlaylistSplit } from "../usePlaylistSplit";

jest.mock("~/constants/platform", () => ({ USE_NATIVE_TABS: false }));
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: jest.fn() }));

const noInsets = { contentLeft: 0, insetLeft: 0, insetRight: 0 };

describe("getPlaylistSplit", () => {
  it("横向折叠屏展开：分界线在窗口正中（折痕处），右栏扣掉原生标签栏占的安全区", () => {
    // iPhone Duo 内屏横向，标签栏在右侧占 85pt
    const split = getPlaylistSplit({ windowWidth: 951, windowHeight: 669, ...noInsets, insetRight: 85 });
    expect(split?.listWidth).toBe(475.5);
    expect(split?.list).toEqual({ width: 475.5, edges: { left: true, right: false } });
    expect(split?.detail).toEqual({ width: 390.5, edges: { left: false, right: true } });
  });

  it("自绘侧边标签栏占掉的宽度算在左栏里，分界线仍在窗口正中", () => {
    const split = getPlaylistSplit({ windowWidth: 800, windowHeight: 700, ...noInsets, contentLeft: 64 });
    expect(split?.listWidth).toBe(336);
    expect(64 + split!.listWidth).toBe(400);
    expect(split?.detail.width).toBe(400);
  });

  it("平板横屏：列表栏定宽，其余给详情", () => {
    const split = getPlaylistSplit({ windowWidth: 1180, windowHeight: 820, ...noInsets });
    expect(split?.listWidth).toBe(360);
    expect(split?.detail.width).toBe(820);
  });

  it("列表栏的左侧安全区不占它的可用宽度", () => {
    const split = getPlaylistSplit({ windowWidth: 1180, windowHeight: 820, ...noInsets, insetLeft: 40 });
    expect(split?.listWidth).toBe(400);
    expect(split?.list.width).toBe(360);
  });

  it("对半分后列表太窄时保证列表的最小宽度", () => {
    const split = getPlaylistSplit({ windowWidth: 673, windowHeight: 841, ...noInsets, contentLeft: 64 });
    expect(split?.listWidth).toBe(280);
    expect(split?.detail.width).toBe(329);
  });

  it.each([
    ["竖屏手机", 390, 844],
    ["横屏手机（短边太矮）", 915, 412],
    ["折叠屏外屏横向", 678, 466],
  ])("%s 不分栏", (_, windowWidth, windowHeight) => {
    expect(getPlaylistSplit({ windowWidth, windowHeight, ...noInsets })).toBeNull();
  });

  it("详情栏放不下最小宽度时不分栏", () => {
    expect(
      getPlaylistSplit({ windowWidth: 640, windowHeight: 640, contentLeft: 64, insetLeft: 0, insetRight: 40 }),
    ).toBeNull();
  });
});
