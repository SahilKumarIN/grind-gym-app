import {
  AntDesign,
  Ionicons,
  MaterialCommunityIcons,
} from "@expo/vector-icons";
import { Tabs } from "expo-router";

const _layout = () => {
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: "green",
        tabBarActiveBackgroundColor: "#a5d4c5",
        tabBarItemStyle: {
          borderRadius: 12,
          overflow: "hidden",
          marginHorizontal: 12,
        },
        headerShown: false,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          tabBarIcon: ({ color }: { color: any }) => (
            <AntDesign name="home" size={18} color={color} />
          ),
          title: "Home",
        }}
      />
      <Tabs.Screen
        name="workouts"
        options={{
          tabBarIcon: ({ color }: { color: any }) => (
            <MaterialCommunityIcons
              name="weight-lifter"
              size={18}
              color={color}
            />
          ),
          title: "Workouts",
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          tabBarIcon: ({ color }: { color: any }) => (
            <Ionicons name="person" size={18} color={color} />
          ),
          title: "Profile",
        }}
      />
    </Tabs>
  );
};

export default _layout;
