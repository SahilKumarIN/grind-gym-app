import { Feather } from "@expo/vector-icons";
import { useEffect, useRef, useState } from "react";
import { Animated, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type AlertType = "SUCCESS" | "ERROR" | "WARNING" | "GENERAL";

interface AlertBoxProps {
  message: string;
  type?: AlertType;
  duration?: number;
  onDismiss?: () => void;
}

const ALERT_CONFIG = {
  SUCCESS: {
    backgroundColor: "#F0FDF4",
    borderColor: "#BBF7D0",
    color: "#15803D",
    icon: "check-circle",
    title: "Success",
  },
  ERROR: {
    backgroundColor: "#FEF2F2",
    borderColor: "#FECACA",
    color: "#DC2626",
    icon: "x-circle",
    title: "Error",
  },
  WARNING: {
    backgroundColor: "#FFFBEB",
    borderColor: "#FDE68A",
    color: "#A16207",
    icon: "alert-triangle",
    title: "Warning",
  },
  GENERAL: {
    backgroundColor: "#EFF6FF",
    borderColor: "#BFDBFE",
    color: "#2563EB",
    icon: "info",
    title: "Information",
  },
} as const;

const AlertBox = ({
  message,
  type = "GENERAL",
  duration = 3000,
  onDismiss,
}: AlertBoxProps) => {
  const { top } = useSafeAreaInsets();

  const [visible, setVisible] = useState(false);

  const translateY = useRef(new Animated.Value(-200)).current;
  const opacity = useRef(new Animated.Value(0)).current;

  const onDismissRef = useRef(onDismiss);

  useEffect(() => {
    onDismissRef.current = onDismiss;
  }, [onDismiss]);

  useEffect(() => {
    if (!message.trim()) {
      setVisible(false);
      return;
    }

    setVisible(true);

    translateY.setValue(-200);
    opacity.setValue(0);

    const animation = Animated.sequence([
      // Slide down
      Animated.parallel([
        Animated.spring(translateY, {
          toValue: 0,
          tension: 65,
          friction: 9,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 1,
          duration: 250,
          useNativeDriver: true,
        }),
      ]),

      // Stay visible for 3 seconds
      Animated.delay(duration),

      // Slide back up
      Animated.parallel([
        Animated.timing(translateY, {
          toValue: -200,
          duration: 300,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 0,
          duration: 300,
          useNativeDriver: true,
        }),
      ]),
    ]);

    animation.start(({ finished }) => {
      if (finished) {
        setVisible(false);
        onDismissRef.current?.();
      }
    });

    return () => animation.stop();
  }, [message, type, duration, translateY, opacity]);

  if (!visible || !message.trim()) return null;

  const config = ALERT_CONFIG[type];

  return (
    <Animated.View
      pointerEvents="none"
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={[
        styles.container,
        {
          top: top + 12,
          backgroundColor: config.backgroundColor,
          borderColor: config.borderColor,
          opacity,
          transform: [{ translateY }],
        },
      ]}
    >
      <Feather name={config.icon} size={22} color={config.color} />

      <View style={styles.contentContainer}>
        <Text style={[styles.title, { color: config.color }]}>
          {config.title}
        </Text>

        <Text style={[styles.message, { color: config.color }]}>{message}</Text>
      </View>
    </Animated.View>
  );
};

export default AlertBox;

const styles = StyleSheet.create({
  container: {
    position: "absolute",
    left: 16,
    right: 16,
    zIndex: 9999,
    elevation: 8,
    flexDirection: "row",
    alignItems: "flex-start",
    padding: 14,
    borderWidth: 1,
    borderRadius: 12,
    gap: 12,

    // iOS shadow
    shadowColor: "#000",
    shadowOffset: {
      width: 0,
      height: 4,
    },
    shadowOpacity: 0.12,
    shadowRadius: 8,
  },
  contentContainer: {
    flex: 1,
    gap: 4,
  },
  title: {
    fontSize: 14,
    fontWeight: "700",
  },
  message: {
    fontSize: 13,
    fontWeight: "400",
    lineHeight: 20,
  },
});
