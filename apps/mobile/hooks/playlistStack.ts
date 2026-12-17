import { CommonActions, type NavigationState, type PartialState } from "expo-router/react-navigation";

type AnyNavigationState = NavigationState | PartialState<NavigationState>;

function findPlaylistStack(state: AnyNavigationState): NavigationState | null {
  if (
    state.stale === false &&
    state.type === "stack" &&
    state.routes[0]?.name === "playlist" &&
    state.routeNames.includes("detail/[id]")
  ) {
    return state;
  }

  const focusedRoute = state.routes[state.index ?? state.routes.length - 1];
  return focusedRoute?.state ? findPlaylistStack(focusedRoute.state) : null;
}

/** 生成只针对右栏 Stack 的 RESET：保留列表栈底，以全新详情替换其上的所有页面。 */
export function createPlaylistDetailResetAction(rootState: NavigationState, id: number) {
  const stack = findPlaylistStack(rootState);
  if (!stack) {
    return null;
  }

  return {
    ...CommonActions.reset({
      ...stack,
      index: 1,
      // RESET 会为没有 key 的新详情补 key；保留 playlist 的 key 则不重建栈底。
      routes: [stack.routes[0], { name: "detail/[id]", params: { id: String(id) } }],
    } as NavigationState),
    target: stack.key,
  };
}
