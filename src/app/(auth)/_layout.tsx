import { Stack } from "expo-router";
import { useEffect } from "react";
import { StatusBar } from "react-native";

const _layout = () => {
  useEffect(() => {
    StatusBar.setBarStyle("light-content");
  }, []);

  return (
    <Stack
      screenOptions={{
        headerShown: false,
      }}
    >
      <Stack.Screen name="index" />
      <Stack.Screen name="signup" />
    </Stack>
  );
};

export default _layout;
