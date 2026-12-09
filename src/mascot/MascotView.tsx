import React, { useEffect } from 'react';
import {
  GestureResponderEvent,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import { Image } from 'expo-image';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { MascotSpriteKey } from '@/types';
import { AKColors, AKFonts } from '@/theme/tokens';
import { MASCOT_RIG, MASCOT_SPRITES } from './assets';

interface MascotViewProps {
  sprite: MascotSpriteKey;
  dialogue?: string;
  height?: number;
  motionEnabled?: boolean;
  isPlaying?: boolean;
  showBubble?: boolean;
  onPat?: () => void;
  onPoke?: () => void;
  onDismissBubble?: () => void;
  style?: StyleProp<ViewStyle>;
}

export const MascotView: React.FC<MascotViewProps> = ({
  sprite,
  dialogue,
  height = 240,
  motionEnabled = true,
  isPlaying = false,
  showBubble = true,
  onPat,
  onPoke,
  onDismissBubble,
  style,
}) => {
  const rig = MASCOT_RIG[sprite];
  const aspectRatio = rig ? rig.size[0] / rig.size[1] : 500 / 640;
  const width = Math.round(height * aspectRatio);

  const breath = useSharedValue(0);
  const bounce = useSharedValue(0);

  useEffect(() => {
    if (!motionEnabled) {
      breath.value = withTiming(0, { duration: 200 });
      bounce.value = withTiming(0, { duration: 200 });
      return;
    }

    breath.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 1900, easing: Easing.inOut(Easing.sin) }),
        withTiming(0, { duration: 1900, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      false
    );

    if (isPlaying) {
      bounce.value = withRepeat(
        withSequence(
          withTiming(-4, { duration: 420, easing: Easing.inOut(Easing.quad) }),
          withTiming(0, { duration: 420, easing: Easing.inOut(Easing.quad) })
        ),
        -1,
        false
      );
    } else {
      bounce.value = withTiming(0, { duration: 300 });
    }
  }, [motionEnabled, isPlaying, breath, bounce]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: bounce.value - breath.value * 2.5 },
      { scaleY: 1 + breath.value * 0.012 },
    ],
  }));

  const handlePress = (e: GestureResponderEvent) => {
    const tapY = e.nativeEvent.locationY;
    // Use rig.json ear/ahoge/eyes geometry to distinguish head pat vs body poke
    const headThresholdRatio = rig?.eyes
      ? Math.max(0.28, (rig.eyes[0][1] + 20) / rig.size[1])
      : 0.36;

    if (tapY <= height * headThresholdRatio) {
      onPat?.();
    } else {
      onPoke?.();
    }
  };

  return (
    <View style={[styles.container, style]}>
      {showBubble && dialogue ? (
        <Pressable
          onPress={onDismissBubble}
          style={styles.bubble}
        >
          <View style={styles.bubbleHeader}>
            <View style={styles.bubbleDot} />
            <Text style={styles.bubbleTag}>ASSISTANT // SIGNAL</Text>
          </View>
          <Text style={styles.bubbleText} numberOfLines={3}>
            {dialogue}
          </Text>
        </Pressable>
      ) : null}

      <Pressable onPress={handlePress}>
        <Animated.View style={[{ width, height }, animStyle]}>
          <Image
            source={MASCOT_SPRITES[sprite]}
            style={{ width, height }}
            contentFit="contain"
            transition={120}
            cachePolicy="memory-disk"
          />
        </Animated.View>
      </Pressable>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  bubble: {
    backgroundColor: 'rgba(21, 24, 30, 0.94)',
    borderWidth: 1,
    borderColor: AKColors.cyan,
    borderLeftWidth: 3,
    paddingHorizontal: 10,
    paddingVertical: 7,
    marginBottom: 8,
    maxWidth: 230,
  },
  bubbleHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 3,
  },
  bubbleDot: {
    width: 5,
    height: 5,
    backgroundColor: AKColors.yellow,
  },
  bubbleTag: {
    fontFamily: AKFonts.mono,
    fontSize: 9,
    color: AKColors.cyanBright,
    letterSpacing: 0.8,
  },
  bubbleText: {
    fontSize: 12,
    color: AKColors.textPrimary,
    lineHeight: 17,
  },
});
