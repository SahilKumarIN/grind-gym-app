import SafeAreaView from "@/components/SafeAreaView";
import { hygraphRequest } from "@/services/hygraph";
import { useUser } from "@clerk/expo";
import { Feather, MaterialCommunityIcons } from "@expo/vector-icons";
import { useFocusEffect } from "expo-router";
import { useCallback, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

type DateFilter = "ALL" | "TODAY" | "LAST_7_DAYS" | "LAST_30_DAYS";

interface WorkoutSet {
  weight: number;
  reps: number;
  completed: boolean;
}

interface WorkoutExercise {
  exerciseId: string;
  name: string;
  slug: string;
  sets: WorkoutSet[];
}

interface Workout {
  id: string;
  name: string;
  clerkId: string;
  startedAt: string;
  completedAt: string;
  duration: number;
  exercises: unknown;
  totalSets: number;
  totalReps: number;
  totalVolumeKg: number;
  notes: string | null;
}

interface WorkoutHistoryResponse {
  workoutsConnection: {
    edges: {
      node: Workout;
    }[];
    pageInfo: {
      hasNextPage: boolean;
      endCursor: string | null;
    };
  };
}

const GET_WORKOUT_HISTORY = `
  query GetWorkoutHistory(
    $clerkId: String!
    $after: String
  ) {
    workoutsConnection(
      stage: DRAFT
      where: {
        clerkId: $clerkId
      }
      first: 100
      after: $after
      orderBy: completedAt_DESC
    ) {
      edges {
        node {
          id
          name
          clerkId
          startedAt
          completedAt
          duration
          exercises
          totalSets
          totalReps
          totalVolumeKg
          notes
        }
      }
      pageInfo {
        hasNextPage
        endCursor
      }
    }
  }
`;

const PAGE_SIZE = 5;

const DATE_FILTERS: {
  label: string;
  value: DateFilter;
}[] = [
  {
    label: "All Time",
    value: "ALL",
  },
  {
    label: "Today",
    value: "TODAY",
  },
  {
    label: "Last 7 Days",
    value: "LAST_7_DAYS",
  },
  {
    label: "Last 30 Days",
    value: "LAST_30_DAYS",
  },
];

// Format workout duration
const formatDuration = (seconds: number) => {
  const hours = Math.floor(seconds / 3600);

  const minutes = Math.floor((seconds % 3600) / 60);

  const remainingSeconds = seconds % 60;

  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }

  if (minutes > 0) {
    return `${minutes}m ${remainingSeconds}s`;
  }

  return `${remainingSeconds}s`;
};

// Format workout date
const formatDate = (date: string) => {
  return new Date(date).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
};

// Format workout time
const formatTime = (date: string) => {
  return new Date(date).toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
};

// Format numbers
const formatNumber = (value: number) => {
  return value.toLocaleString("en-IN", {
    maximumFractionDigits: 1,
  });
};

// Parse Hygraph JSON exercise field
const parseExercises = (exercises: unknown): WorkoutExercise[] => {
  let data = exercises;

  if (typeof data === "string") {
    try {
      data = JSON.parse(data);
    } catch {
      return [];
    }
  }

  if (!Array.isArray(data)) {
    return [];
  }

  return data.filter(
    (item): item is WorkoutExercise =>
      item !== null &&
      typeof item === "object" &&
      typeof item.name === "string" &&
      Array.isArray(item.sets),
  );
};

// Date filtering
const matchesDateFilter = (date: string, filter: DateFilter) => {
  if (filter === "ALL") return true;

  const workoutDate = new Date(date);
  const today = new Date();

  const startDate = new Date(today);

  startDate.setHours(0, 0, 0, 0);

  if (filter === "LAST_7_DAYS") {
    startDate.setDate(startDate.getDate() - 6);
  }

  if (filter === "LAST_30_DAYS") {
    startDate.setDate(startDate.getDate() - 29);
  }

  return workoutDate >= startDate && workoutDate <= today;
};

const History = () => {
  const { user, isLoaded } = useUser();

  const userId = user?.id;

  // Workout records
  const [workouts, setWorkouts] = useState<Workout[]>([]);

  const [loadedUserId, setLoadedUserId] = useState<string | null>(null);

  // Loading states
  const [loading, setLoading] = useState(true);

  const [refreshing, setRefreshing] = useState(false);

  const [error, setError] = useState<string | null>(null);

  // Search and filters
  const [searchQuery, setSearchQuery] = useState("");

  const [selectedFilter, setSelectedFilter] = useState<DateFilter>("ALL");

  const [page, setPage] = useState(1);
  const listRef = useRef<FlatList<Workout>>(null);

  // Expanded workout cards
  const [expandedWorkouts, setExpandedWorkouts] = useState<string[]>([]);

  const requestRef = useRef<AbortController | null>(null);

  // Fetch all workouts for signed-in user
  const fetchWorkoutHistory = useCallback(
    async (isRefreshing = false) => {
      if (!isLoaded) return;

      requestRef.current?.abort();

      if (!userId) {
        setWorkouts([]);
        setLoadedUserId(null);
        setLoading(false);
        setRefreshing(false);
        setError(null);
        return;
      }

      const controller = new AbortController();

      requestRef.current = controller;

      try {
        setPage(1);
        setError(null);
        setLoading(!isRefreshing);
        setRefreshing(isRefreshing);

        const allWorkouts: Workout[] = [];

        let cursor: string | null = null;
        let hasNextPage = true;

        // Fetch every page of workout history
        while (hasNextPage) {
          if (controller.signal.aborted) return;

          const data: any = await hygraphRequest<WorkoutHistoryResponse>(
            GET_WORKOUT_HISTORY,
            {
              clerkId: userId,
              after: cursor,
            },
            controller.signal,
          );

          if (controller.signal.aborted) return;

          const connection = data.workoutsConnection;

          allWorkouts.push(...connection.edges.map((edge: any) => edge.node));

          hasNextPage = connection.pageInfo.hasNextPage;

          const nextCursor = connection.pageInfo.endCursor;

          if (hasNextPage && (!nextCursor || nextCursor === cursor)) {
            throw new Error("Invalid workout pagination cursor.");
          }

          cursor = nextCursor;
        }

        // Remove duplicate records
        const uniqueWorkouts = Array.from(
          new Map(
            allWorkouts
              .filter((workout) => workout.clerkId === userId)
              .map((workout) => [workout.id, workout]),
          ).values(),
        );

        if (!controller.signal.aborted) {
          setWorkouts(uniqueWorkouts);
          setLoadedUserId(userId);
        }
      } catch (error) {
        if (controller.signal.aborted) return;

        console.error("Workout history error:", error);

        setError("Unable to load workout history.");
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [isLoaded, userId],
  );

  // Refresh when screen comes into focus
  useFocusEffect(
    useCallback(() => {
      setExpandedWorkouts([]);

      fetchWorkoutHistory();

      return () => {
        requestRef.current?.abort();
      };
    }, [fetchWorkoutHistory]),
  );

  // Prevent previously loaded user records
  // from appearing after an account change
  const userWorkouts = useMemo(
    () => (userId && loadedUserId === userId ? workouts : []),
    [workouts, userId, loadedUserId],
  );

  // Overall workout statistics
  const statistics = useMemo(() => {
    return userWorkouts.reduce(
      (stats, workout) => ({
        totalWorkouts: stats.totalWorkouts + 1,

        totalDuration: stats.totalDuration + workout.duration,

        totalSets: stats.totalSets + workout.totalSets,

        totalReps: stats.totalReps + workout.totalReps,

        totalVolume: stats.totalVolume + workout.totalVolumeKg,
      }),
      {
        totalWorkouts: 0,
        totalDuration: 0,
        totalSets: 0,
        totalReps: 0,
        totalVolume: 0,
      },
    );
  }, [userWorkouts]);

  // Filter workouts by name, exercise and date
  const filteredWorkouts = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return userWorkouts.filter((workout) => {
      const exercises = parseExercises(workout.exercises);

      const matchesSearch =
        !query ||
        workout.name.toLowerCase().includes(query) ||
        exercises.some((exercise) =>
          exercise.name.toLowerCase().includes(query),
        );

      const matchesDate = matchesDateFilter(
        workout.completedAt,
        selectedFilter,
      );

      return matchesSearch && matchesDate;
    });
  }, [userWorkouts, searchQuery, selectedFilter]);

  const totalPages = Math.max(
    1,
    Math.ceil(filteredWorkouts.length / PAGE_SIZE),
  );
  const currentPage = Math.min(page, totalPages);
  const startIndex = (currentPage - 1) * PAGE_SIZE;
  const paginatedWorkouts = filteredWorkouts.slice(
    startIndex,
    startIndex + PAGE_SIZE,
  );

  const changePage = (nextPage: number) => {
    setPage(Math.max(1, Math.min(nextPage, totalPages)));
    listRef.current?.scrollToOffset({ offset: 0, animated: true });
  };

  const handleSearchChange = (value: string) => {
    setSearchQuery(value);
    setPage(1);
  };

  // Expand or collapse workout
  const toggleWorkout = (workoutId: string) => {
    setExpandedWorkouts((prev) =>
      prev.includes(workoutId)
        ? prev.filter((id) => id !== workoutId)
        : [...prev, workoutId],
    );
  };

  // Clear search and filters
  const handleClearFilters = () => {
    setSearchQuery("");
    setSelectedFilter("ALL");
    setPage(1);
  };

  // Overall statistics card
  const renderStatistics = () => (
    <View style={styles.statisticsCard}>
      <View style={styles.statisticsHeader}>
        <Text style={styles.statisticsLabel}>YOUR JOURNEY</Text>

        <Feather name="trending-up" size={22} color="#BBF7D0" />
      </View>

      <View style={styles.statisticsRow}>
        <View style={styles.statisticsItem}>
          <MaterialCommunityIcons name="dumbbell" size={23} color="#BBF7D0" />

          <Text style={styles.statisticsValue}>{statistics.totalWorkouts}</Text>

          <Text style={styles.statisticsTitle}>Total Workouts</Text>
        </View>

        <View style={styles.statisticsItem}>
          <Feather name="clock" size={22} color="#BBF7D0" />

          <Text
            style={styles.statisticsValue}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {formatDuration(statistics.totalDuration)}
          </Text>

          <Text style={styles.statisticsTitle}>Total Duration</Text>
        </View>
      </View>

      <View style={styles.statisticsDivider} />

      <View style={styles.statisticsRow}>
        <View style={styles.statisticsItem}>
          <Feather name="layers" size={22} color="#BBF7D0" />

          <Text style={styles.statisticsValue}>
            {formatNumber(statistics.totalSets)}
          </Text>

          <Text style={styles.statisticsTitle}>Completed Sets</Text>
        </View>

        <View style={styles.statisticsItem}>
          <MaterialCommunityIcons
            name="weight-kilogram"
            size={25}
            color="#BBF7D0"
          />

          <Text
            style={styles.statisticsValue}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {formatNumber(statistics.totalVolume)}
          </Text>

          <Text style={styles.statisticsTitle}>Total Volume (kg)</Text>
        </View>
      </View>
    </View>
  );

  // Search and filter controls
  const renderFilters = () => (
    <View style={styles.filtersContainer}>
      {/* Search */}
      <View style={styles.searchContainer}>
        <Feather name="search" size={20} color="#737373" />

        <TextInput
          style={styles.searchInput}
          placeholder="Search workouts..."
          placeholderTextColor="#A3A3A3"
          value={searchQuery}
          onChangeText={handleSearchChange}
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
        />

        {searchQuery.length > 0 && (
          <TouchableOpacity
            hitSlop={10}
            accessibilityLabel="Clear search"
            onPress={() => handleSearchChange("")}
          >
            <Feather name="x-circle" size={18} color="#737373" />
          </TouchableOpacity>
        )}
      </View>

      {/* Date Filters */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.filterContent}
      >
        {DATE_FILTERS.map((filter) => {
          const isSelected = selectedFilter === filter.value;

          return (
            <TouchableOpacity
              key={filter.value}
              style={[
                styles.filterChip,
                isSelected && styles.selectedFilterChip,
              ]}
              activeOpacity={0.8}
              onPress={() => {
                setSelectedFilter(filter.value);
                setPage(1);
              }}
            >
              <Text
                style={[
                  styles.filterText,
                  isSelected && styles.selectedFilterText,
                ]}
              >
                {filter.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );

  // Render individual workout card
  const renderWorkout = ({ item }: { item: Workout }) => {
    const isExpanded = expandedWorkouts.includes(item.id);

    const exercises = parseExercises(item.exercises);

    return (
      <View style={styles.workoutCard}>
        {/* Workout Header */}
        <TouchableOpacity
          style={styles.workoutHeader}
          activeOpacity={0.8}
          onPress={() => toggleWorkout(item.id)}
          accessibilityRole="button"
          accessibilityState={{
            expanded: isExpanded,
          }}
        >
          <View style={styles.workoutIcon}>
            <MaterialCommunityIcons name="dumbbell" size={25} color="#166534" />
          </View>

          <View style={styles.workoutInfo}>
            <Text style={styles.workoutName}>{item.name}</Text>

            <Text style={styles.workoutDate}>
              {formatDate(item.completedAt)}
              {" · "}
              {formatTime(item.completedAt)}
            </Text>

            <Text style={styles.exerciseCount}>
              {exercises.length}{" "}
              {exercises.length === 1 ? "exercise" : "exercises"}
            </Text>
          </View>

          <Feather
            name={isExpanded ? "chevron-up" : "chevron-down"}
            size={23}
            color="#166534"
          />
        </TouchableOpacity>

        <View style={styles.divider} />

        {/* Workout Statistics */}
        <View style={styles.workoutStats}>
          <View style={styles.statItem}>
            <Feather name="clock" size={16} color="#166534" />

            <Text
              style={styles.statValue}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {formatDuration(item.duration)}
            </Text>

            <Text style={styles.statLabel}>Duration</Text>
          </View>

          <View style={styles.statDivider} />

          <View style={styles.statItem}>
            <Feather name="layers" size={16} color="#166534" />

            <Text style={styles.statValue}>{item.totalSets}</Text>

            <Text style={styles.statLabel}>Sets</Text>
          </View>

          <View style={styles.statDivider} />

          <View style={styles.statItem}>
            <Feather name="repeat" size={16} color="#166534" />

            <Text style={styles.statValue}>{item.totalReps}</Text>

            <Text style={styles.statLabel}>Reps</Text>
          </View>

          <View style={styles.statDivider} />

          <View style={styles.statItem}>
            <MaterialCommunityIcons
              name="weight-kilogram"
              size={18}
              color="#166534"
            />

            <Text
              style={styles.statValue}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {formatNumber(item.totalVolumeKg)}
            </Text>

            <Text style={styles.statLabel}>Volume (kg)</Text>
          </View>
        </View>

        {/* Expanded Workout Details */}
        {isExpanded && (
          <View style={styles.expandedContent}>
            <View style={styles.divider} />

            <View style={styles.detailsHeader}>
              <MaterialCommunityIcons
                name="weight-lifter"
                size={21}
                color="#166534"
              />

              <Text style={styles.detailsHeading}>Completed Exercises</Text>
            </View>

            {exercises.length === 0 && (
              <Text style={styles.stateDescription}>
                No exercise details available.
              </Text>
            )}

            {/* Individual Exercises */}
            {exercises.map((exercise, index) => {
              const completedSets = exercise.sets.filter(
                (set) =>
                  set?.completed === true &&
                  Number.isFinite(set.weight) &&
                  Number.isFinite(set.reps),
              );

              const exerciseVolume = completedSets.reduce(
                (total, set) => total + set.weight * set.reps,
                0,
              );

              return (
                <View
                  key={`${exercise.exerciseId}-${index}`}
                  style={styles.exerciseCard}
                >
                  <View style={styles.exerciseHeader}>
                    <View style={styles.exerciseNumber}>
                      <Text style={styles.exerciseNumberText}>{index + 1}</Text>
                    </View>

                    <View style={styles.exerciseInfo}>
                      <Text style={styles.exerciseName}>{exercise.name}</Text>

                      <Text style={styles.exerciseMeta}>
                        {completedSets.length} sets
                        {" · "}
                        {formatNumber(exerciseVolume)} kg volume
                      </Text>
                    </View>
                  </View>

                  {/* Sets Table Header */}
                  <View style={styles.tableHeader}>
                    {["SET", "KG", "REPS", "DONE"].map((heading) => (
                      <Text key={heading} style={styles.tableHeading}>
                        {heading}
                      </Text>
                    ))}
                  </View>

                  {/* Completed Sets */}
                  {completedSets.map((set, setIndex) => (
                    <View key={`${index}-${setIndex}`} style={styles.setRow}>
                      <Text style={styles.setValue}>{setIndex + 1}</Text>

                      <Text style={styles.setValue}>
                        {formatNumber(set.weight)}
                      </Text>

                      <Text style={styles.setValue}>{set.reps}</Text>

                      <View style={styles.setStatus}>
                        <Feather
                          name="check-circle"
                          size={18}
                          color="#166534"
                        />
                      </View>
                    </View>
                  ))}
                </View>
              );
            })}

            {/* Workout Notes */}
            {item.notes?.trim() && (
              <View style={styles.notesCard}>
                <View style={styles.notesHeader}>
                  <Feather name="file-text" size={16} color="#166534" />

                  <Text style={styles.notesHeading}>Workout Notes</Text>
                </View>

                <Text style={styles.notesText}>{item.notes}</Text>
              </View>
            )}

            {/* Completed Status */}
            <View style={styles.completedBadge}>
              <Feather name="check-circle" size={15} color="#166534" />

              <Text style={styles.completedText}>Workout Completed</Text>
            </View>
          </View>
        )}
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* Screen Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.heading}>History</Text>

          <Text style={styles.subHeading}>Every session counts.</Text>
        </View>

        <View style={styles.headerIcon}>
          <MaterialCommunityIcons name="history" size={29} color="#166534" />
        </View>
      </View>

      {/* Loading State */}
      {!isLoaded || loading ? (
        <View style={styles.stateContainer}>
          <ActivityIndicator size="large" color="#166534" />

          <Text style={styles.stateDescription}>
            Loading workout history...
          </Text>
        </View>
      ) : !userId ? (
        /* Unauthenticated State */
        <View style={styles.stateContainer}>
          <View style={styles.stateIcon}>
            <Feather name="user" size={34} color="#166534" />
          </View>

          <Text style={styles.stateHeading}>Sign in required</Text>

          <Text style={styles.stateDescription}>
            Sign in to view your workout history.
          </Text>
        </View>
      ) : error && userWorkouts.length === 0 ? (
        /* Error State */
        <View style={styles.stateContainer}>
          <View style={styles.stateIcon}>
            <Feather name="wifi-off" size={34} color="#737373" />
          </View>

          <Text style={styles.stateHeading}>Unable to load history</Text>

          <Text style={styles.stateDescription}>{error}</Text>

          <TouchableOpacity
            style={styles.retryButton}
            onPress={() => fetchWorkoutHistory()}
          >
            <Feather name="refresh-cw" size={16} color="white" />

            <Text style={styles.retryButtonText}>Try Again</Text>
          </TouchableOpacity>
        </View>
      ) : (
        /* Workout History List */
        <FlatList
          ref={listRef}
          data={paginatedWorkouts}
          renderItem={renderWorkout}
          keyExtractor={(item) => item.id}
          extraData={expandedWorkouts}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.listContent}
          ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => fetchWorkoutHistory(true)}
              tintColor="#166534"
              colors={["#166534"]}
            />
          }
          ListHeaderComponent={
            <View>
              {error && (
                <View style={styles.errorBanner}>
                  <Text style={styles.errorText}>
                    Refresh failed. Showing previously loaded workouts.
                  </Text>
                </View>
              )}

              {/* Overall Statistics */}
              {renderStatistics()}

              {/* Search and Filters */}
              {renderFilters()}

              {/* Session Heading */}
              <View style={styles.sectionHeader}>
                <View>
                  <Text style={styles.sectionHeading}>Workout Sessions</Text>

                  <Text style={styles.sessionCount}>
                    {filteredWorkouts.length}{" "}
                    {filteredWorkouts.length === 1 ? "session" : "sessions"}
                  </Text>
                </View>

                {(searchQuery.length > 0 || selectedFilter !== "ALL") && (
                  <TouchableOpacity onPress={handleClearFilters}>
                    <Text style={styles.clearFilterText}>Clear Filters</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
          }
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <View style={styles.stateIcon}>
                <MaterialCommunityIcons
                  name={userWorkouts.length === 0 ? "dumbbell" : "magnify"}
                  size={38}
                  color="#166534"
                />
              </View>

              <Text style={styles.stateHeading}>
                {userWorkouts.length === 0
                  ? "No workouts yet"
                  : "No workouts found"}
              </Text>

              <Text style={styles.stateDescription}>
                {userWorkouts.length === 0
                  ? "Complete your first workout to begin tracking your fitness journey."
                  : "Try a different search or change your date filter."}
              </Text>

              {userWorkouts.length > 0 && (
                <TouchableOpacity
                  style={styles.retryButton}
                  onPress={handleClearFilters}
                >
                  <Text style={styles.retryButtonText}>Clear Filters</Text>
                </TouchableOpacity>
              )}
            </View>
          }
          ListFooterComponent={
            totalPages > 1 ? (
              <View style={styles.pagination}>
                <TouchableOpacity
                  style={[
                    styles.pageButton,
                    currentPage === 1 && styles.pageDisabled,
                  ]}
                  disabled={currentPage === 1}
                  accessibilityRole="button"
                  accessibilityLabel="Previous page"
                  onPress={() => changePage(currentPage - 1)}
                >
                  <Feather name="chevron-left" size={23} color="white" />
                </TouchableOpacity>
                <View style={styles.pageInfo}>
                  <Text style={styles.pageTitle}>
                    Page {currentPage} of {totalPages}
                  </Text>
                  <Text style={styles.pageCaption}>
                    Showing {startIndex + 1}–
                    {Math.min(startIndex + PAGE_SIZE, filteredWorkouts.length)}{" "}
                    of {filteredWorkouts.length}
                  </Text>
                </View>
                <TouchableOpacity
                  style={[
                    styles.pageButton,
                    currentPage === totalPages && styles.pageDisabled,
                  ]}
                  disabled={currentPage === totalPages}
                  accessibilityRole="button"
                  accessibilityLabel="Next page"
                  onPress={() => changePage(currentPage + 1)}
                >
                  <Feather name="chevron-right" size={23} color="white" />
                </TouchableOpacity>
              </View>
            ) : undefined
          }
          initialNumToRender={6}
          maxToRenderPerBatch={6}
          windowSize={7}
        />
      )}
    </SafeAreaView>
  );
};

export default History;

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },

  // Screen Header
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 24,
    paddingTop: 8,
  },

  heading: {
    fontSize: 28,
    fontWeight: "700",
    color: "#171717",
  },

  subHeading: {
    fontSize: 13,
    color: "#737373",
    marginTop: 5,
  },

  headerIcon: {
    width: 50,
    height: 50,
    borderRadius: 14,
    backgroundColor: "#DCFCE7",
    alignItems: "center",
    justifyContent: "center",
  },

  listContent: {
    flexGrow: 1,
    paddingBottom: 24,
  },

  pagination: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 20,
    gap: 12,
  },
  pageButton: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: "#166534",
    alignItems: "center",
    justifyContent: "center",
  },
  pageDisabled: { backgroundColor: "#A3A3A3" },
  pageInfo: { flex: 1, alignItems: "center", gap: 4 },
  pageTitle: { fontSize: 14, fontWeight: "700", color: "#166534" },
  pageCaption: { fontSize: 12, color: "#737373", textAlign: "center" },

  // Overall Statistics
  statisticsCard: {
    backgroundColor: "#166534",
    borderRadius: 20,
    padding: 20,
    marginBottom: 22,
  },

  statisticsHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 24,
  },

  statisticsLabel: {
    color: "#DCFCE7",
    fontSize: 11,
    fontWeight: "600",
    letterSpacing: 1.2,
  },

  statisticsRow: {
    flexDirection: "row",
    gap: 16,
  },

  statisticsItem: {
    flex: 1,
    minWidth: 0,
    gap: 7,
  },

  statisticsValue: {
    fontSize: 27,
    fontWeight: "700",
    color: "white",
    fontVariant: ["tabular-nums"],
  },

  statisticsTitle: {
    fontSize: 12,
    color: "#DCFCE7",
  },

  statisticsDivider: {
    height: 1,
    backgroundColor: "rgba(255,255,255,0.2)",
    marginVertical: 20,
  },

  // Search and Filters
  filtersContainer: {
    gap: 14,
    marginBottom: 24,
  },

  searchContainer: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "white",
    borderWidth: 1,
    borderColor: "#E5E5E5",
    borderRadius: 12,
    paddingHorizontal: 14,
    minHeight: 52,
    gap: 10,
  },

  searchInput: {
    flex: 1,
    fontSize: 14,
    color: "#171717",
    paddingVertical: 12,
  },

  filterContent: {
    gap: 8,
    paddingRight: 4,
  },

  filterChip: {
    paddingHorizontal: 15,
    paddingVertical: 10,
    backgroundColor: "white",
    borderWidth: 1,
    borderColor: "#E5E5E5",
    borderRadius: 99,
  },

  selectedFilterChip: {
    backgroundColor: "#166534",
    borderColor: "#166534",
  },

  filterText: {
    fontSize: 12,
    fontWeight: "500",
    color: "#525252",
  },

  selectedFilterText: {
    color: "white",
    fontWeight: "600",
  },

  // Section Header
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 16,
  },

  sectionHeading: {
    fontSize: 21,
    fontWeight: "700",
    color: "#171717",
  },

  sessionCount: {
    fontSize: 12,
    color: "#737373",
    marginTop: 5,
  },

  clearFilterText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#166534",
  },

  // Workout Card
  workoutCard: {
    backgroundColor: "white",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E5E5E5",
    padding: 14,
  },

  workoutHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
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
    fontSize: 16,
    fontWeight: "700",
    color: "#171717",
  },

  workoutDate: {
    fontSize: 11,
    color: "#737373",
  },

  exerciseCount: {
    fontSize: 11,
    fontWeight: "500",
    color: "#166534",
  },

  divider: {
    height: 1,
    backgroundColor: "#E5E5E5",
    marginVertical: 16,
  },

  // Workout Statistics
  workoutStats: {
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
    fontSize: 14,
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
    height: 35,
    backgroundColor: "#E5E5E5",
  },

  // Expanded Workout
  expandedContent: {
    gap: 12,
  },

  detailsHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },

  detailsHeading: {
    fontSize: 15,
    fontWeight: "700",
    color: "#166534",
  },

  // Exercise Details
  exerciseCard: {
    backgroundColor: "#F5F6F5",
    borderRadius: 12,
    padding: 12,
  },

  exerciseHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 16,
  },

  exerciseNumber: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: "#DCFCE7",
    alignItems: "center",
    justifyContent: "center",
  },

  exerciseNumberText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#166534",
  },

  exerciseInfo: {
    flex: 1,
    gap: 4,
  },

  exerciseName: {
    fontSize: 14,
    fontWeight: "700",
    color: "#171717",
  },

  exerciseMeta: {
    fontSize: 11,
    color: "#737373",
  },

  // Sets Table
  tableHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 8,
  },

  tableHeading: {
    flex: 1,
    textAlign: "center",
    fontSize: 10,
    fontWeight: "600",
    color: "#737373",
  },

  setRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "white",
    borderRadius: 8,
    paddingVertical: 11,
    marginBottom: 6,
  },

  setValue: {
    flex: 1,
    textAlign: "center",
    fontSize: 13,
    fontWeight: "600",
    color: "#404040",
  },

  setStatus: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },

  // Workout Notes
  notesCard: {
    backgroundColor: "#F0FDF4",
    borderLeftWidth: 3,
    borderLeftColor: "#166534",
    borderRadius: 10,
    padding: 14,
    gap: 10,
  },

  notesHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },

  notesHeading: {
    fontSize: 13,
    fontWeight: "700",
    color: "#166534",
  },

  notesText: {
    fontSize: 13,
    lineHeight: 21,
    color: "#404040",
  },

  completedBadge: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    backgroundColor: "#F0FDF4",
    borderRadius: 8,
  },

  completedText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#166534",
  },

  // Loading and Empty States
  stateContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 12,
  },

  emptyContainer: {
    minHeight: 250,
    backgroundColor: "white",
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 12,
  },

  stateIcon: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: "#F0FDF4",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 6,
  },

  stateHeading: {
    fontSize: 18,
    fontWeight: "700",
    color: "#262626",
    textAlign: "center",
  },

  stateDescription: {
    fontSize: 13,
    lineHeight: 21,
    color: "#737373",
    textAlign: "center",
  },

  retryButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#166534",
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 10,
    gap: 8,
    marginTop: 8,
  },

  retryButtonText: {
    fontSize: 14,
    fontWeight: "600",
    color: "white",
  },

  errorBanner: {
    backgroundColor: "#FEF2F2",
    borderRadius: 10,
    padding: 12,
    marginBottom: 14,
  },

  errorText: {
    fontSize: 12,
    color: "#DC2626",
    lineHeight: 18,
  },
});
