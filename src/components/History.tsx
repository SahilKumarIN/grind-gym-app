import { hygraphRequest } from "@/services/hygraph";
import { useUser } from "@clerk/expo";
import { Feather, MaterialCommunityIcons } from "@expo/vector-icons";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

interface Workout {
  id: string;
  name: string;
  completedAt: string;
  duration: number;
  totalSets: number;
  totalReps: number;
  totalVolumeKg: number;
  exercises: unknown;
}

interface WorkoutHistoryResponse {
  workouts: Workout[];
}

const GET_RECENT_WORKOUTS = `
  query GetRecentWorkouts($clerkId: String!) {
    workouts(
      stage: DRAFT
      where: { clerkId: $clerkId }
      orderBy: completedAt_DESC
      first: 3
    ) {
      id
      name
      completedAt
      duration
      totalSets
      totalReps
      totalVolumeKg
      exercises
    }
  }
`;

const formatDuration = (seconds: number) => {
  const hours = Math.floor(seconds / 3600);

  const minutes = Math.floor((seconds % 3600) / 60);

  const remainingSeconds = seconds % 60;

  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }

  return `${minutes}m ${remainingSeconds}s`;
};

const formatDate = (date: string) => {
  return new Date(date).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
};

const formatVolume = (volume: number) => {
  return volume.toLocaleString("en-IN", {
    maximumFractionDigits: 1,
  });
};

const getExerciseCount = (exercises: unknown) => {
  if (Array.isArray(exercises)) {
    return exercises.length;
  }

  if (typeof exercises === "string") {
    try {
      const parsed = JSON.parse(exercises);

      return Array.isArray(parsed) ? parsed.length : null;
    } catch {
      return null;
    }
  }

  return null;
};

const History = () => {
  const { user, isLoaded } = useUser();

  const userId = user?.id;

  const [workouts, setWorkouts] = useState<Workout[]>([]);

  const [loading, setLoading] = useState(true);

  const [error, setError] = useState<string | null>(null);

  const [retryCount, setRetryCount] = useState(0);

  // Fetch latest workouts whenever HomeScreen
  // comes into focus.
  useFocusEffect(
    useCallback(() => {
      if (!isLoaded) return;

      if (!userId) {
        setWorkouts([]);
        setError(null);
        setLoading(false);
        return;
      }

      let active = true;

      const fetchWorkoutHistory = async () => {
        try {
          setLoading(true);
          setError(null);
          setWorkouts([]);

          const data = await hygraphRequest<WorkoutHistoryResponse>(
            GET_RECENT_WORKOUTS,
            {
              clerkId: userId,
            },
          );

          if (active) {
            setWorkouts(data.workouts ?? []);
          }
        } catch (error) {
          console.error("Workout history error:", error);

          if (active) {
            setError("Unable to load workout history.");
          }
        } finally {
          if (active) {
            setLoading(false);
          }
        }
      };

      fetchWorkoutHistory();

      return () => {
        active = false;
      };
    }, [isLoaded, userId, retryCount]),
  );

  return (
    <View style={styles.container}>
      {/* Section Header */}
      <View style={styles.header}>
        <View style={styles.headingContainer}>
          <MaterialCommunityIcons name="history" size={26} color="#166534" />

          <Text style={styles.heading}>Workout History</Text>
        </View>

        <TouchableOpacity
          hitSlop={10}
          disabled={loading}
          accessibilityLabel="Refresh workout history"
          onPress={() => setRetryCount((prev) => prev + 1)}
        >
          <Feather name="refresh-cw" size={18} color="#166534" />
        </TouchableOpacity>
      </View>

      <Text style={styles.subHeading}>Look back at your recent grind.</Text>

      {/* Loading State */}
      {loading ? (
        <View style={styles.stateContainer}>
          <ActivityIndicator size="small" color="#166534" />

          <Text style={styles.stateDescription}>
            Loading workout history...
          </Text>
        </View>
      ) : !userId ? (
        <View style={styles.stateContainer}>
          <Feather name="user" size={30} color="#737373" />

          <Text style={styles.stateDescription}>
            Sign in to view your workouts.
          </Text>
        </View>
      ) : error ? (
        /* Error State */
        <View style={styles.stateContainer}>
          <Feather name="alert-circle" size={30} color="#DC2626" />

          <Text style={styles.stateHeading}>Something went wrong</Text>

          <Text style={styles.stateDescription}>{error}</Text>

          <TouchableOpacity
            style={styles.retryButton}
            onPress={() => setRetryCount((prev) => prev + 1)}
          >
            <Feather name="refresh-cw" size={14} color="#166534" />

            <Text style={styles.retryText}>Try Again</Text>
          </TouchableOpacity>
        </View>
      ) : workouts.length === 0 ? (
        /* Empty State */
        <View style={styles.stateContainer}>
          <View style={styles.emptyIcon}>
            <MaterialCommunityIcons name="dumbbell" size={32} color="#166534" />
          </View>

          <Text style={styles.stateHeading}>No workouts yet</Text>

          <Text style={styles.stateDescription}>
            Complete your first workout and it will appear here.
          </Text>
        </View>
      ) : (
        /* Workout History Cards */
        <View style={styles.workoutList}>
          {workouts.map((workout) => {
            const exerciseCount = getExerciseCount(workout.exercises);

            return (
              <View key={workout.id} style={styles.workoutCard}>
                {/* Workout Information */}
                <View style={styles.cardHeader}>
                  <View style={styles.workoutIcon}>
                    <MaterialCommunityIcons
                      name="dumbbell"
                      size={26}
                      color="#166534"
                    />
                  </View>

                  <View style={styles.workoutInfo}>
                    <Text style={styles.workoutName} numberOfLines={1}>
                      {workout.name}
                    </Text>

                    <Text style={styles.workoutDate}>
                      {formatDate(workout.completedAt)}

                      {exerciseCount !== null
                        ? ` · ${exerciseCount} ${
                            exerciseCount === 1 ? "exercise" : "exercises"
                          }`
                        : ""}
                    </Text>
                  </View>

                  <Feather name="check-circle" size={21} color="#166534" />
                </View>

                <View style={styles.divider} />

                {/* Workout Statistics */}
                <View style={styles.statsContainer}>
                  {/* Duration */}
                  <View style={styles.statItem}>
                    <Feather name="clock" size={17} color="#166534" />

                    <Text
                      style={styles.statValue}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                    >
                      {formatDuration(workout.duration)}
                    </Text>

                    <Text style={styles.statLabel}>Duration</Text>
                  </View>

                  <View style={styles.statDivider} />

                  {/* Total Sets */}
                  <View style={styles.statItem}>
                    <Feather name="layers" size={17} color="#166534" />

                    <Text style={styles.statValue}>{workout.totalSets}</Text>

                    <Text style={styles.statLabel}>Sets</Text>
                  </View>

                  <View style={styles.statDivider} />

                  {/* Total Reps */}
                  <View style={styles.statItem}>
                    <Feather name="repeat" size={17} color="#166534" />

                    <Text style={styles.statValue}>{workout.totalReps}</Text>

                    <Text style={styles.statLabel}>Reps</Text>
                  </View>

                  <View style={styles.statDivider} />

                  {/* Total Volume */}
                  <View style={styles.statItem}>
                    <MaterialCommunityIcons
                      name="weight-kilogram"
                      size={19}
                      color="#166534"
                    />

                    <Text
                      style={styles.statValue}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                    >
                      {formatVolume(workout.totalVolumeKg)}
                    </Text>

                    <Text style={styles.statLabel}>Volume (kg)</Text>
                  </View>
                </View>
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
};

export default History;

const styles = StyleSheet.create({
  container: {
    backgroundColor: "white",
    borderRadius: 12,
    padding: 12,
    marginVertical: 8,
  },

  // Section Header
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },

  headingContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },

  heading: {
    fontSize: 22,
    fontWeight: "700",
    color: "#171717",
  },

  subHeading: {
    fontSize: 13,
    color: "#737373",
    marginTop: 5,
    marginBottom: 16,
  },

  // Workout List
  workoutList: {
    gap: 12,
  },

  workoutCard: {
    backgroundColor: "white",
    borderWidth: 1,
    borderColor: "#E5E5E5",
    borderRadius: 14,
    padding: 12,
  },

  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },

  workoutIcon: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: "#F0FDF4",
    alignItems: "center",
    justifyContent: "center",
  },

  workoutInfo: {
    flex: 1,
    gap: 5,
  },

  workoutName: {
    fontSize: 15,
    fontWeight: "700",
    color: "#171717",
  },

  workoutDate: {
    fontSize: 11,
    color: "#737373",
  },

  divider: {
    height: 1,
    backgroundColor: "#E5E5E5",
    marginVertical: 14,
  },

  // Workout Statistics
  statsContainer: {
    flexDirection: "row",
    alignItems: "center",
  },

  statItem: {
    flex: 1,
    minWidth: 0,
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 3,
  },

  statValue: {
    fontSize: 15,
    fontWeight: "700",
    color: "#171717",
  },

  statLabel: {
    fontSize: 10,
    color: "#737373",
    textAlign: "center",
  },

  statDivider: {
    width: 1,
    height: 34,
    backgroundColor: "#E5E5E5",
  },

  // Loading, Empty and Error States
  stateContainer: {
    minHeight: 160,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#F5F6F5",
    borderRadius: 12,
    padding: 20,
    gap: 10,
  },

  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: "#DCFCE7",
    alignItems: "center",
    justifyContent: "center",
  },

  stateHeading: {
    fontSize: 16,
    fontWeight: "700",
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
    gap: 6,
    backgroundColor: "#DCFCE7",
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
  },

  retryText: {
    color: "#166534",
    fontSize: 13,
    fontWeight: "600",
  },
});
