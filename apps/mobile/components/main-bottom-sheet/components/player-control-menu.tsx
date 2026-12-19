import React from "react";
import { useShallow } from "zustand/shallow";
import { useCurrentTrack } from "~/features/player";
import { useActionSheetStore } from "~/components/main-bottom-sheet/stores";
import { usePlaybackSpeed } from "~/features/playback";
import { View } from "react-native";
import {
  Actionsheet,
  ActionsheetBackdrop,
  ActionsheetContent,
  ActionsheetDragIndicator,
  ActionsheetDragIndicatorWrapper,
} from "~/components/ui/actionsheet";
import { ActionSheetCurrent } from "~/components/action-sheet-current";
import { formatSecond } from "~/utils/datetime";
import { SPEED_PRESETS } from "~/components/main-bottom-sheet/constants";
import { Button, ButtonOuter, ButtonText } from "~/components/ui/button";
import { Checkbox, CheckboxIcon, CheckboxIndicator, CheckboxLabel } from "~/components/ui/checkbox";
import CheckIcon from "~/assets/icons/check.svg";
import { SpeedControlPanel } from "./speed-control-panel";
import { usePlayerControlActions } from "./player-control-actions";
import { ActionMenu } from "~/components/action-menu";
import { Text } from "~/components/ui/text";

export function PlayerControlMenu() {
  const currentTrack = useCurrentTrack();
  const { showActionSheet, showSpeedActionSheet, handleClose, handleSpeedClose } = useActionSheetStore(
    useShallow(state => ({
      showActionSheet: state.showActionSheet,
      showSpeedActionSheet: state.showSpeedActionSheet,
      handleClose: state.handleClose,
      handleSpeedClose: state.handleSpeedClose,
    })),
  );
  const { speedValue, retainPitch, applySpeed } = usePlaybackSpeed();
  const { menuItems } = usePlayerControlActions();

  return (
    <>
      {/* 操作菜单 */}
      <Actionsheet isOpen={showActionSheet} onClose={handleClose}>
        <ActionsheetBackdrop />
        <ActionsheetContent>
          <ActionsheetDragIndicatorWrapper>
            <ActionsheetDragIndicator />
          </ActionsheetDragIndicatorWrapper>
          {!!currentTrack && (
            <ActionSheetCurrent
              line1={currentTrack.title ?? ""}
              line2={formatSecond(currentTrack.duration ?? 0)}
              image={currentTrack.artworkUri}
            />
          )}
          <ActionMenu menuItems={menuItems} />
        </ActionsheetContent>
      </Actionsheet>

      {/* 速度菜单 */}
      <Actionsheet isOpen={showSpeedActionSheet} onClose={handleSpeedClose}>
        <ActionsheetBackdrop />
        <ActionsheetContent>
          <ActionsheetDragIndicatorWrapper>
            <ActionsheetDragIndicator />
          </ActionsheetDragIndicatorWrapper>
          <View className={"w-full px-4 pt-4 pb-6"}>
            {/*<Text className={"font-semibold text-lg leading-tight"}>调节播放速度</Text>*/}
            <SpeedControlPanel />
            <View className="flex-row flex-wrap justify-center gap-2 mt-4">
              {SPEED_PRESETS.map(item => {
                const button = (
                  <ButtonOuter key={item.text}>
                    <Button
                      className={"w-14 p-0"}
                      variant={"outline"}
                      size={"sm"}
                      onPress={() => {
                        applySpeed(item.speed, retainPitch);
                      }}
                    >
                      <ButtonText>{item.text}</ButtonText>
                    </Button>
                  </ButtonOuter>
                );

                if (item.speed === 1) {
                  return (
                    <View className={"gap-1 items-center"} key={item.text}>
                      {button}
                      <Text className={"text-primary-500 text-xs"}>正常速度</Text>
                    </View>
                  );
                }

                return button;
              })}
            </View>
            <Checkbox
              size="md"
              isInvalid={false}
              isDisabled={false}
              value={""}
              isChecked={retainPitch}
              onChange={e => {
                applySpeed(speedValue, e);
              }}
              className={"mt-4"}
            >
              <CheckboxIndicator>
                <CheckboxIcon as={CheckIcon} />
              </CheckboxIndicator>
              <CheckboxLabel className={"text-sm"}>变速不变调</CheckboxLabel>
            </Checkbox>
          </View>
        </ActionsheetContent>
      </Actionsheet>
    </>
  );
}
