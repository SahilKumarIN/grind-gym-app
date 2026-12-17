import { hygraphRequest } from "@/services/hygraph";
import { Feather, MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Image,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

export interface Exercise {
  id: string;
  name: string;
  slug: string;
  description: string;
  muscleGroup: string | null;
  equipment: string | null;
  thumbnail: {
    url: string;
  } | null;
}

interface FeaturedWorkoutsResponse {
  exercises: Exercise[];
}

interface FeaturedWorkoutsProps {
  onExercisePress?: (exercise: Exercise) => void;
}

const GET_FEATURED_WORKOUTS = `
  query GetFeaturedWorkouts {
    exercises(
      where: { isFeatured: true }
      stage: PUBLISHED
      first: 3
    ) {
      id
      name
      slug
      description
      muscleGroup
      equipment
      thumbnail {
        url
      }
    }
  }
`;

const formatLabel = (value: string | null) => {
  if (!value) return "Not specified";

  return value
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/\b\w/g, (char) => char.toUpperCase());
};

const FeaturedWorkouts = ({ onExercisePress }: FeaturedWorkoutsProps) => {
  const [exercises, setExercises] = useState<Exercise[]>([]);

  const [loading, setLoading] = useState(true);

  const [error, setError] = useState<string | null>(null);

  const [retryCount, setRetryCount] = useState(0);

  // Fetch featured exercises from Hygraph
  useEffect(() => {
    const controller = new AbortController();

    const fetchFeaturedWorkouts = async () => {
      try {
        setLoading(true);
        setError(null);

        const data = await hygraphRequest<FeaturedWorkoutsResponse>(
          GET_FEATURED_WORKOUTS,
          {},
          controller.signal,
        );

        if (!controller.signal.aborted) {
          setExercises(data.exercises);
        }
      } catch (error) {
        if (controller.signal.aborted) return;

        console.error("Featured workouts error:", error);

        setError("Unable to load featured workouts.");
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    };

    fetchFeaturedWorkouts();

    return () => controller.abort();
  }, [retryCount]);

  // Render individual exercise card
  const renderExercise = ({ item }: { item: Exercise }) => {
    return (
      <View style={styles.exerciseCard}>
        {/* Exercise Thumbnail */}
        <View style={styles.thumbnailContainer}>
          {item.thumbnail?.url ? (
            <Image
              source={{ uri: item.thumbnail.url }}
              style={styles.thumbnail}
              resizeMode="cover"
            />
          ) : (
            <View style={styles.thumbnailPlaceholder}>
              <MaterialCommunityIcons
                name="dumbbell"
                size={48}
                color="#166534"
              />
            </View>
          )}

          {/* Featured Badge */}
          <View style={styles.featuredBadge}>
            <Feather name="star" size={12} color="white" />

            <Text style={styles.featuredBadgeText}>Featured</Text>
          </View>
        </View>

        {/* Exercise Details */}
        <View style={styles.cardContent}>
          {/* Muscle Group */}
          <View style={styles.muscleGroupContainer}>
            <MaterialCommunityIcons
              name="arm-flex-outline"
              size={14}
              color="#166534"
            />

            <Text style={styles.muscleGroupText}>
              {formatLabel(item.muscleGroup)}
            </Text>
          </View>

          {/* Exercise Name */}
          <Text style={styles.exerciseName} numberOfLines={1}>
            {item.name}
          </Text>

          {/* Exercise Description */}
          <Text style={styles.description} numberOfLines={2}>
            {item.description}
          </Text>

          {/* Equipment */}
          <View style={styles.equipmentContainer}>
            <MaterialCommunityIcons name="dumbbell" size={15} color="#737373" />

            <Text style={styles.equipmentText} numberOfLines={1}>
              {formatLabel(item.equipment)}
            </Text>
          </View>

          {/* View Exercise Button */}
          <TouchableOpacity
            style={[
              styles.exerciseButton,
              !onExercisePress && styles.disabledButton,
            ]}
            activeOpacity={0.8}
            disabled={!item.slug}
            onPress={() =>
              router.navigate({
                pathname: "/screens/workout/[slug]",
                params: {
                  slug: item.slug,
                },
              })
            }
          >
            <Text style={styles.exerciseButtonText}>View Exercise</Text>

            <Feather name="arrow-right" size={17} color="white" />
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  return (
    <View style={styles.section}>
      {/* Section Header */}
      <View style={styles.sectionHeader}>
        <View style={styles.sectionIcon}>
          <MaterialCommunityIcons name="dumbbell" size={26} color="#166534" />
        </View>

        <View style={styles.sectionTitleContainer}>
          <Text style={styles.sectionHeading}>Featured Workouts</Text>

          <Text style={styles.sectionSubHeading}>
            Challenge yourself today.
          </Text>
        </View>
      </View>

      {/* Loading State */}
      {loading ? (
        <View style={styles.stateContainer}>
          <ActivityIndicator size="large" color="#166534" />

          <Text style={styles.stateDescription}>
            Finding workouts for you...
          </Text>
        </View>
      ) : error ? (
        /* Error State */
        <View style={styles.stateContainer}>
          <View style={styles.stateIcon}>
            <Feather name="wifi-off" size={30} color="#166534" />
          </View>

          <Text style={styles.stateHeading}>Something went wrong</Text>

          <Text style={styles.stateDescription}>{error}</Text>

          <TouchableOpacity
            style={styles.retryButton}
            activeOpacity={0.8}
            onPress={() => setRetryCount((prev) => prev + 1)}
          >
            <Feather name="refresh-cw" size={16} color="#166534" />

            <Text style={styles.retryButtonText}>Try Again</Text>
          </TouchableOpacity>
        </View>
      ) : exercises.length === 0 ? (
        /* Empty State */
        <View style={styles.stateContainer}>
          <View style={styles.stateIcon}>
            <MaterialCommunityIcons
              name="weight-lifter"
              size={34}
              color="#166534"
            />
          </View>

          <Text style={styles.stateHeading}>No featured workouts</Text>

          <Text style={styles.stateDescription}>
            New workouts will appear here soon.
          </Text>
        </View>
      ) : (
        /* Featured Exercise List */
        <FlatList
          data={exercises}
          renderItem={renderExercise}
          keyExtractor={(item) => item.id}
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.listContainer}
          ItemSeparatorComponent={() => <View style={{ width: 12 }} />}
        />
      )}
    </View>
  );
};

export default FeaturedWorkouts;

const styles = StyleSheet.create({
  // Section
  section: {
    backgroundColor: "white",
    borderRadius: 16,
    padding: 16,
    marginVertical: 8,
  },

  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 20,
  },

  sectionIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: "#F0FDF4",
    alignItems: "center",
    justifyContent: "center",
  },

  sectionTitleContainer: {
    flex: 1,
  },

  sectionHeading: {
    fontSize: 22,
    fontWeight: "700",
    color: "#171717",
  },

  sectionSubHeading: {
    fontSize: 12,
    color: "#737373",
    marginTop: 3,
  },

  // Exercise List
  listContainer: {
    paddingBottom: 4,
  },

  exerciseCard: {
    width: 220,
    backgroundColor: "white",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#E5E5E5",
    overflow: "hidden",
  },

  // Thumbnail
  thumbnailContainer: {
    width: "100%",
    height: 150,
    backgroundColor: "#F0FDF4",
    position: "relative",
  },

  thumbnail: {
    width: "100%",
    height: "100%",
  },

  thumbnailPlaceholder: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },

  featuredBadge: {
    position: "absolute",
    top: 10,
    left: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#166534",
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 6,
  },

  featuredBadgeText: {
    fontSize: 10,
    fontWeight: "600",
    color: "white",
  },

  // Card Content
  cardContent: {
    flex: 1,
    padding: 12,
    gap: 9,
  },

  muscleGroupContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },

  muscleGroupText: {
    fontSize: 11,
    fontWeight: "600",
    color: "#166534",
    textTransform: "uppercase",
  },

  exerciseName: {
    fontSize: 17,
    fontWeight: "700",
    color: "#171717",
  },

  description: {
    fontSize: 12,
    lineHeight: 18,
    color: "#737373",
    minHeight: 36,
  },

  equipmentContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginVertical: 3,
  },

  equipmentText: {
    flex: 1,
    fontSize: 12,
    fontWeight: "500",
    color: "#737373",
  },

  // Exercise Button
  exerciseButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#166534",
    minHeight: 42,
    borderRadius: 9,
    marginTop: "auto",
  },

  exerciseButtonText: {
    fontSize: 13,
    fontWeight: "600",
    color: "white",
  },

  disabledButton: {
    opacity: 0.5,
  },

  // Loading, Error and Empty States
  stateContainer: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 30,
    paddingHorizontal: 12,
    gap: 10,
  },

  stateIcon: {
    width: 65,
    height: 65,
    borderRadius: 33,
    backgroundColor: "#F0FDF4",
    alignItems: "center",
    justifyContent: "center",
  },

  stateHeading: {
    fontSize: 16,
    fontWeight: "600",
    color: "#262626",
  },

  stateDescription: {
    fontSize: 13,
    color: "#737373",
    textAlign: "center",
    lineHeight: 20,
  },

  retryButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#F0FDF4",
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
    marginTop: 5,
  },

  retryButtonText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#166534",
  },
});
