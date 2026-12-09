import React, { useMemo, useRef, useState } from 'react';
import {
  Dimensions,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { MascotSpriteKey } from '@/types';
import { AKColors, AKFonts } from '@/theme/tokens';
import { MASCOT_SPRITES } from './assets';

interface FloatingMascotDockProps {
  visible: boolean;
  sprite: MascotSpriteKey;
  dialogue: string;
  dockSide: 'left' | 'right';
  onChangeDockSide: (side: 'left' | 'right') => void;
  onTap: () => void;
}

export const FloatingMascotDock: React.FC<FloatingMascotDockProps> = ({
  visible,
  sprite,
  dialogue,
  dockSide,
  onChangeDockSide,
  onTap,
}) => {
  const { width: screenW, height: screenH } = Dimensions.get('window');
  const [posY, setPosY] = useState(Math.round(screenH * 0.56));
  const [peeking, setPeeking] = useState(false);
  const dragStartY = useRef(posY);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) =>
          Math.abs(g.dx) > 8 || Math.abs(g.dy) > 8,
        onPanResponderGrant: () => {
          dragStartY.current = posY;
        },
        onPanResponderMove: (_, g) => {
          const clamped = Math.max(
            90,
            Math.min(screenH - 210, dragStartY.current + g.dy)
          );
          setPosY(clamped);
        },
        onPanResponderRelease: (_, g) => {
          const finalX = dockSide === 'left' ? g.dx : screenW + g.dx;
          onChangeDockSide(finalX < screenW / 2 ? 'left' : 'right');
        },
      }),
    [posY, screenH, screenW, dockSide, onChangeDockSide]
  );

  if (!visible) return null;

  const dockedSprite: MascotSpriteKey = peeking
    ? dockSide === 'left'
      ? 'edge_left_peek'
      : 'edge_right_peek'
    : sprite === 'searching' ||
        sprite === 'thinking' ||
        sprite === 'reading' ||
        sprite === 'running' ||
        sprite === 'oops'
      ? sprite
      : dockSide === 'left'
        ? 'edge_left'
        : 'edge_right';

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.wrapper,
        { top: posY },
        dockSide === 'left' ? { left: 0 } : { right: 0 },
      ]}
      {...panResponder.panHandlers}
    >
      {peeking && dialogue ? (
        <View
          style={[
            styles.miniBubble,
            dockSide === 'left' ? { left: 56 } : { right: 56 },
          ]}
        >
          <Text style={styles.miniBubbleText} numberOfLines={2}>
            {dialogue}
          </Text>
        </View>
      ) : null}

      <Pressable
        onPress={() => {
          setPeeking((p) => !p);
          onTap();
        }}
        style={styles.touchTarget}
      >
        <Image
          source={MASCOT_SPRITES[dockedSprite]}
          style={styles.sprite}
          contentFit="contain"
          transition={100}
        />
      </Pressable>
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    zIndex: 40,
    flexDirection: 'row',
    alignItems: 'center',
  },
  touchTarget: {
    width: 58,
    height: 92,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sprite: {
    width: 56,
    height: 90,
  },
  miniBubble: {
    position: 'absolute',
    width: 168,
    backgroundColor: 'rgba(13, 15, 18, 0.94)',
    borderWidth: 1,
    borderColor: AKColors.cyan,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  miniBubbleText: {
    fontFamily: AKFonts.sans,
    fontSize: 11,
    color: AKColors.textPrimary,
    lineHeight: 15,
  },
});
