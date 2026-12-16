import SafeAreaView from "@/components/SafeAreaView";
import { StyleSheet, Text } from "react-native";

const workouts = () => {
  return (
    <SafeAreaView style={styles.container}>
      <Text>Workouts</Text>
    </SafeAreaView>
  );
};

export default workouts;

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
