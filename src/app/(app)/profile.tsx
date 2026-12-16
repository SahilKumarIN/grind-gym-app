import SafeAreaView from "@/components/SafeAreaView";
import { StyleSheet, Text } from "react-native";

const profile = () => {
  return (
    <SafeAreaView style={styles.container}>
      <Text>Profile</Text>
    </SafeAreaView>
  );
};

export default profile;

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
