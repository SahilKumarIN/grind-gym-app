import React from "react";
import { StyleProp, View, ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const SafeAreaView = ({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) => {
  const { top, bottom } = useSafeAreaInsets();

  return (
    <View
      style={[
        {
          flex: 1,
          paddingTop: top,
          paddingBottom: bottom,
          paddingHorizontal: 16,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
};

export default SafeAreaView;
