import {
  isActionHandled,
  StackRouter,
  type NavigationState,
  type ParamListBase,
  type StackNavigationState,
} from "expo-router/react-navigation";

import { createPlaylistDetailResetAction, shouldRepeatPlaylistEditNavigation } from "../playlistStack";

function createStack(routes: NavigationState["routes"]): StackNavigationState<ParamListBase> {
  return {
    key: "navigator:playlist",
    routeKeySeq: 4,
    index: routes.length - 1,
    routeNames: ["playlist", "detail/[id]", "meta/[id]"],
    routes,
    stale: false,
    type: "stack",
  };
}

function createRoot(playlistStack: NavigationState): NavigationState {
  return {
    key: "navigator:root",
    routeKeySeq: 0,
    index: 0,
    routeNames: ["(main)"],
    routes: [
      {
        key: "main:0",
        name: "(main)",
        state: {
          key: "navigator:tabs",
          routeKeySeq: 0,
          index: 0,
          routeNames: ["(playlist)", "index"],
          routes: [{ key: "playlist-tab:0", name: "(playlist)", state: playlistStack }],
          stale: false,
          type: "tab",
        },
      },
    ],
    stale: false,
    type: "stack",
  };
}

describe("createPlaylistDetailResetAction", () => {
  it("元数据页在顶层时，一次移除旧详情和其上的页面", () => {
    const playlist = { key: "playlist:0", name: "playlist" };
    const stack = createStack([
      playlist,
      { key: "detail-a", name: "detail/[id]", params: { id: "1" } },
      { key: "meta-a", name: "meta/[id]", params: { id: "1" } },
    ]);

    const action = createPlaylistDetailResetAction(createRoot(stack), 2);

    expect(action?.type).toBe("RESET");
    expect(action?.target).toBe(stack.key);
    const nextState = action?.payload as NavigationState;
    expect(nextState.index).toBe(1);
    expect(nextState.routes).toHaveLength(2);
    expect(nextState.routes[0]).toBe(playlist);
    expect(nextState.routes[1]).toEqual({ name: "detail/[id]", params: { id: "2" } });

    const result = StackRouter({}).getStateForAction(stack, action!, {
      routeNames: stack.routeNames,
      routeGetIdList: {},
    });
    expect(isActionHandled(result)).toBe(true);
    if (isActionHandled(result)) {
      expect(result.state.routes.map(route => route.name)).toEqual(["playlist", "detail/[id]"]);
      expect(result.state.routes[0].key).toBe("playlist:0");
      expect(result.state.routes[1].key).toEqual(expect.any(String));
      expect(result.state.routes[1].key).not.toBe("detail-a");
    }
  });

  it("冷深链只有元数据页时，也不会制造重复详情", () => {
    const stack = createStack([
      { key: "playlist:0", name: "playlist" },
      { key: "meta-a", name: "meta/[id]", params: { id: "1" } },
    ]);

    const action = createPlaylistDetailResetAction(createRoot(stack), 1);
    const nextState = action?.payload as NavigationState;

    expect(nextState.routes.map(route => route.name)).toEqual(["playlist", "detail/[id]"]);
    expect(nextState.routes[1].params).toEqual({ id: "1" });
  });

  it("找不到歌单 Stack 时不产生 action", () => {
    const stack = createStack([{ key: "other:0", name: "other" }]);
    expect(createPlaylistDetailResetAction(createRoot(stack), 1)).toBeNull();
  });
});

describe("shouldRepeatPlaylistEditNavigation", () => {
  it.each(["GO_BACK", "POP", "POP_TO_TOP"])("%s 只退出编辑，不继续导航", type => {
    expect(shouldRepeatPlaylistEditNavigation({ type })).toBe(false);
  });

  it.each(["REPLACE", "RESET", "NAVIGATE"])("%s 退出编辑后继续原导航", type => {
    expect(shouldRepeatPlaylistEditNavigation({ type })).toBe(true);
  });
});
