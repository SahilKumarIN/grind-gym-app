import { Stack } from "expo-router";

const _layout = () => {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="profile" />
      <Stack.Screen name="workout/[slug]" />
      <Stack.Screen name="article/[slug]" />
    </Stack>
  );
};

export default _layout;
