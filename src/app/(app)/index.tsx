import AnalyticsSection from "@/components/AnalyticsSection";
import FeaturedArticles from "@/components/FeaturedArticle";
import FeaturedWorkouts from "@/components/FeaturedWorkouts";
import History from "@/components/History";
import SafeAreaView from "@/components/SafeAreaView";
import { useUser } from "@clerk/expo";
import { router } from "expo-router";
import {
  Alert,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

const Index = () => {
  const { user } = useUser();

  const profileInitial = (
    user?.fullName?.trim() ||
    user?.primaryEmailAddress?.emailAddress ||
    "U"
  )
    .charAt(0)
    .toUpperCase();

  return (
    <SafeAreaView style={styles.container}>
      {/* Dashboard Header */}
      <View style={styles.flexRow}>
        <Image
          source={require("../../../assets/images/logo.png")}
          resizeMode="contain"
          style={styles.logoImage}
        />

        <TouchableOpacity
          style={styles.profileButtonContainer}
          activeOpacity={0.8}
          onPress={() => router.navigate("/screens/profile")}
        >
          {user?.imageUrl ? (
            <Image
              src={user?.imageUrl}
              style={{ width: "100%", height: "100%" }}
            />
          ) : (
            <Text style={styles.profileButtonText}>{profileInitial}</Text>
          )}
        </TouchableOpacity>
      </View>

      {/* Dashboard Content */}
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        <AnalyticsSection />

        <FeaturedWorkouts
          onExercisePress={(exercise) => {
            Alert.alert(exercise.name, exercise.description);
          }}
        />

        <FeaturedArticles
          onArticlePress={(article) => {
            Alert.alert(article.title, article.summary);
          }}
        />

        <History />
      </ScrollView>
    </SafeAreaView>
  );
};

export default Index;

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },

  scrollContent: {
    paddingBottom: 24,
  },

  logoImage: {
    width: 120,
    height: 60,
  },

  flexRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },

  profileButtonContainer: {
    backgroundColor: "#ededed",
    borderRadius: 99,
    width: 50,
    height: 50,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "white",
    overflow: "hidden",
  },

  profileButtonText: {
    fontWeight: "600",
    fontSize: 24,
    color: "#262626",
  },
});
