import { AntDesign } from "@expo/vector-icons";
import { Tabs } from "expo-router";

const _layout = () => {
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: "",
        tabBarActiveBackgroundColor: "",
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
    </Tabs>
  );
};

export default _layout;
