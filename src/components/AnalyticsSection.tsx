import { hygraphRequest } from "@/services/hygraph";
import { useUser } from "@clerk/expo";
import { Feather, MaterialCommunityIcons } from "@expo/vector-icons";
import { ProgressRings } from "expo-charts";
import { useFocusEffect } from "expo-router";
import type { ComponentProps } from "react";
import { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

// ======================================================
// TYPES
// ======================================================

type AnalyticsType = "weight" | "reps" | "sets" | "duration";

interface Workout {
  id: string;
  clerkId: string;
  completedAt: string;
  duration: number;
  totalSets: number;
  totalReps: number;
  totalVolumeKg: number;
}

interface UserProfile {
  clerkId: string;
  fitnessGoal: string | null;
  weeklyWorkoutGoal: number | null;
  weightKg: number | null;
  targetWeightKg: number | null;
}

interface AnalyticsResponse {
  workouts: Workout[];
  userProfile: UserProfile | null;
}

interface DailyWorkout {
  date: string;
  label: string;
  weight: number;
  reps: number;
  sets: number;
  duration: number;
}

// ======================================================
// CONSTANTS
// ======================================================

const GREEN = "#166534";

const RING_COLORS = ["#FF6B6B", "#4D96FF", "#6BCB77"];

const PAGE_SIZE = 100;

const ANALYTICS_CONFIG = {
  weight: {
    label: "Training Volume",
    title: "Volume (kg)",
    unit: "kg",
  },
  reps: {
    label: "Repetitions",
    title: "Total Reps",
    unit: "reps",
  },
  sets: {
    label: "Sets Completed",
    title: "Total Sets",
    unit: "sets",
  },
  duration: {
    label: "Workout Duration",
    title: "Duration (mins)",
    unit: "min",
  },
};

const FILTER_OPTIONS: {
  label: string;
  value: AnalyticsType;
  icon: ComponentProps<typeof MaterialCommunityIcons>["name"];
}[] = [
  {
    label: "Training Volume",
    value: "weight",
    icon: "dumbbell",
  },
  {
    label: "Repetitions",
    value: "reps",
    icon: "repeat",
  },
  {
    label: "Sets Completed",
    value: "sets",
    icon: "layers-outline",
  },
  {
    label: "Workout Duration",
    value: "duration",
    icon: "timer-outline",
  },
];

// ======================================================
// HYGRAPH QUERIES
// ======================================================

const WORKOUT_FIELDS = `
  id
  clerkId
  completedAt
  duration
  totalSets
  totalReps
  totalVolumeKg
`;

const GET_ANALYTICS = `
  query GetAnalytics(
    $clerkId: String!
    $first: Int!
  ) {
    workouts(
      where: { clerkId: $clerkId }
      stage: DRAFT
      orderBy: completedAt_DESC
      first: $first
    ) {
      ${WORKOUT_FIELDS}
    }

    userProfile(
      where: { clerkId: $clerkId }
      stage: DRAFT
    ) {
      clerkId
      fitnessGoal
      weeklyWorkoutGoal
      weightKg
      targetWeightKg
    }
  }
`;

const GET_MORE_WORKOUTS = `
  query GetMoreWorkouts(
    $clerkId: String!
    $first: Int!
    $skip: Int!
  ) {
    workouts(
      where: { clerkId: $clerkId }
      stage: DRAFT
      orderBy: completedAt_DESC
      first: $first
      skip: $skip
    ) {
      ${WORKOUT_FIELDS}
    }
  }
`;

// ======================================================
// HELPER FUNCTIONS
// ======================================================

const formatLabel = (value: string) => {
  return value
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/\b\w/g, (char) => char.toUpperCase());
};

const formatNumber = (value: number) => {
  return value.toLocaleString("en-IN", {
    maximumFractionDigits: 1,
  });
};

// Uses the user's local timezone.
const getDateKey = (date: Date) => {
  const year = date.getFullYear();

  const month = String(date.getMonth() + 1).padStart(2, "0");

  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
};

// Monday is considered the beginning of the week.
const getStartOfWeek = () => {
  const date = new Date();

  const day = date.getDay();

  const difference = day === 0 ? 6 : day - 1;

  date.setDate(date.getDate() - difference);
  date.setHours(0, 0, 0, 0);

  return date;
};

const getEndOfWeek = () => {
  const date = getStartOfWeek();

  date.setDate(date.getDate() + 7);

  return date;
};

const safeNumber = (value: number | null | undefined) => {
  const number = Number(value ?? 0);

  return Number.isFinite(number) ? Math.max(0, number) : 0;
};

// ======================================================
// ANALYTICS COMPONENT
// ======================================================

const AnalyticsSection = () => {
  const { user, isLoaded } = useUser();

  const userId = user?.id;

  // ====================================================
  // STATES
  // ====================================================

  const [selectedFilter, setSelectedFilter] = useState<AnalyticsType>("weight");

  const [showFilterModal, setShowFilterModal] = useState(false);

  const [workouts, setWorkouts] = useState<Workout[]>([]);

  const [profile, setProfile] = useState<UserProfile | null>(null);

  const [loading, setLoading] = useState(true);

  const [error, setError] = useState<string | null>(null);

  const [loadedUserId, setLoadedUserId] = useState<string | null>(null);

  const [retryCount, setRetryCount] = useState(0);

  // ====================================================
  // FETCH USER PROFILE AND WORKOUT HISTORY
  // ====================================================

  useFocusEffect(
    useCallback(() => {
      if (!isLoaded) return;

      if (!userId) {
        setWorkouts([]);
        setProfile(null);
        setLoadedUserId(null);
        setLoading(false);
        setError(null);

        return;
      }

      const controller = new AbortController();

      const fetchAnalytics = async () => {
        try {
          setLoading(true);
          setError(null);

          const data = await hygraphRequest<AnalyticsResponse>(
            GET_ANALYTICS,
            {
              clerkId: userId,
              first: PAGE_SIZE,
            },
            controller.signal,
          );

          let allWorkouts = [...data.workouts];

          let lastPage = data.workouts;

          let skip = lastPage.length;

          // Fetch additional pages if necessary.
          while (lastPage.length === PAGE_SIZE && !controller.signal.aborted) {
            const nextPage = await hygraphRequest<{
              workouts: Workout[];
            }>(
              GET_MORE_WORKOUTS,
              {
                clerkId: userId,
                first: PAGE_SIZE,
                skip,
              },
              controller.signal,
            );

            lastPage = nextPage.workouts;

            allWorkouts.push(...lastPage);

            skip += lastPage.length;
          }

          if (controller.signal.aborted) return;

          // Avoid duplicate workout entries.
          const uniqueWorkouts = Array.from(
            new Map(
              allWorkouts.map((workout) => [workout.id, workout]),
            ).values(),
          );

          setWorkouts(
            uniqueWorkouts.filter((workout) => workout.clerkId === userId),
          );

          setProfile(
            data.userProfile?.clerkId === userId ? data.userProfile : null,
          );

          setLoadedUserId(userId);
        } catch (error) {
          if (controller.signal.aborted) return;

          console.error("Analytics fetch error:", error);

          setError("Unable to load your analytics. Please try again.");
        } finally {
          if (!controller.signal.aborted) {
            setLoading(false);
          }
        }
      };

      fetchAnalytics();

      return () => controller.abort();
    }, [isLoaded, userId, retryCount]),
  );

  // ====================================================
  // GROUP WORKOUTS BY DATE
  // ====================================================

  const dailyWorkouts = useMemo(() => {
    const grouped = new Map<string, DailyWorkout>();

    workouts.forEach((workout) => {
      const date = new Date(workout.completedAt);

      if (Number.isNaN(date.getTime())) return;

      const dateKey = getDateKey(date);

      const existing = grouped.get(dateKey) ?? {
        date: dateKey,

        label: date.toLocaleDateString("en-IN", {
          day: "numeric",
          month: "short",
        }),

        weight: 0,
        reps: 0,
        sets: 0,
        duration: 0,
      };

      existing.weight += safeNumber(workout.totalVolumeKg);

      existing.reps += safeNumber(workout.totalReps);

      existing.sets += safeNumber(workout.totalSets);

      // Hygraph stores duration in seconds.
      existing.duration += safeNumber(workout.duration) / 60;

      grouped.set(dateKey, existing);
    });

    return Array.from(grouped.values()).sort((a, b) =>
      a.date.localeCompare(b.date),
    );
  }, [workouts]);

  // ====================================================
  // LAST THREE WORKOUT DAYS
  // ====================================================

  const recentWorkoutDays = useMemo(() => {
    return dailyWorkouts.slice(-3);
  }, [dailyWorkouts]);

  // ====================================================
  // DYNAMIC ANALYTICS
  // ====================================================

  const analytics = useMemo(() => {
    const config = ANALYTICS_CONFIG[selectedFilter];

    const entries = recentWorkoutDays.map((day, index) => ({
      id: day.date,
      label: day.label,
      value: day[selectedFilter],
      color: RING_COLORS[index],
    }));

    const total = entries.reduce((sum, entry) => sum + entry.value, 0);

    const average = entries.length ? total / entries.length : 0;

    const best = entries.length
      ? Math.max(...entries.map((entry) => entry.value))
      : 0;

    // Normalize ring values to 0–100.
    // Actual values are displayed in the legend.
    const rings = entries.map((entry) => ({
      label: entry.label,
      color: entry.color,
      value: best > 0 ? (entry.value / best) * 100 : 0,
    }));

    return {
      ...config,
      entries,
      rings,
      total,
      average,
      best,
    };
  }, [selectedFilter, recentWorkoutDays]);

  // ====================================================
  // WEEKLY WORKOUT GOAL
  // ====================================================

  const weeklyAnalytics = useMemo(() => {
    const startOfWeek = getStartOfWeek();
    const endOfWeek = getEndOfWeek();

    const weeklyWorkouts = workouts.filter((workout) => {
      const date = new Date(workout.completedAt);

      return date >= startOfWeek && date < endOfWeek;
    });

    // Multiple sessions on one day count as one
    // training day toward the weekly goal.
    const completedDays = new Set(
      weeklyWorkouts.map((workout) =>
        getDateKey(new Date(workout.completedAt)),
      ),
    ).size;

    const savedGoal = profile?.weeklyWorkoutGoal;

    const goal =
      typeof savedGoal === "number" &&
      Number.isInteger(savedGoal) &&
      savedGoal >= 1 &&
      savedGoal <= 7
        ? savedGoal
        : null;

    const remaining = goal ? Math.max(goal - completedDays, 0) : 0;

    const percentage = goal ? Math.min((completedDays / goal) * 100, 100) : 0;

    return {
      goal,
      completedDays,
      remaining,
      percentage,
      sessions: weeklyWorkouts.length,

      totalSets: weeklyWorkouts.reduce(
        (sum, workout) => sum + safeNumber(workout.totalSets),
        0,
      ),

      totalReps: weeklyWorkouts.reduce(
        (sum, workout) => sum + safeNumber(workout.totalReps),
        0,
      ),

      duration:
        weeklyWorkouts.reduce(
          (sum, workout) => sum + safeNumber(workout.duration),
          0,
        ) / 60,
    };
  }, [workouts, profile]);

  // ====================================================
  // BODY WEIGHT GOAL
  // ====================================================

  const weightGoal = useMemo(() => {
    const current = profile?.weightKg;

    const target = profile?.targetWeightKg;

    if (
      current == null ||
      target == null ||
      !Number.isFinite(current) ||
      !Number.isFinite(target) ||
      current <= 0 ||
      target <= 0
    ) {
      return null;
    }

    const difference = target - current;

    return {
      current,
      target,
      difference: Math.abs(difference),

      direction:
        Math.abs(difference) < 0.05
          ? "maintain"
          : difference > 0
            ? "gain"
            : "lose",
    };
  }, [profile]);

  // ====================================================
  // PERSONALIZED MESSAGE
  // ====================================================

  const personalizedMessage = useMemo(() => {
    if (!profile?.fitnessGoal) {
      return "Every workout brings you closer to your goals.";
    }

    const goal = profile.fitnessGoal.toLowerCase();

    if (goal.includes("muscle") || goal.includes("bulk")) {
      return "Build consistency and gradually progress your training volume.";
    }

    if (
      goal.includes("loss") ||
      goal.includes("lose") ||
      goal.includes("fat")
    ) {
      return "Stay consistent with training, nutrition and recovery.";
    }

    if (goal.includes("strength")) {
      return "Focus on good technique and gradual strength progression.";
    }

    if (goal.includes("endurance")) {
      return "Gradually build your training duration and endurance.";
    }

    return "Keep showing up and building healthier habits.";
  }, [profile]);

  // ====================================================
  // LOADING STATE
  // ====================================================

  if (!isLoaded || loading) {
    return (
      <View style={styles.section}>
        <Text style={styles.sectionHeading}>Analytics</Text>

        <View style={styles.stateContainer}>
          <ActivityIndicator size="large" color={GREEN} />

          <Text style={styles.stateDescription}>Loading your progress...</Text>
        </View>
      </View>
    );
  }

  // ====================================================
  // UNAUTHENTICATED STATE
  // ====================================================

  if (!userId) {
    return (
      <View style={styles.section}>
        <View style={styles.stateContainer}>
          <Feather name="user" size={36} color={GREEN} />

          <Text style={styles.stateHeading}>Sign in required</Text>

          <Text style={styles.stateDescription}>
            Sign in to view your workout analytics.
          </Text>
        </View>
      </View>
    );
  }

  // ====================================================
  // ERROR STATE
  // ====================================================

  if (error || loadedUserId !== userId) {
    return (
      <View style={styles.section}>
        <Text style={styles.sectionHeading}>Analytics</Text>

        <View style={styles.stateContainer}>
          <Feather name="wifi-off" size={36} color="#737373" />

          <Text style={styles.stateHeading}>Unable to load analytics</Text>

          <Text style={styles.stateDescription}>
            {error || "Please try again."}
          </Text>

          <TouchableOpacity
            style={styles.retryButton}
            onPress={() => setRetryCount((prev) => prev + 1)}
          >
            <Feather name="refresh-cw" size={16} color="white" />

            <Text style={styles.retryText}>Try Again</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  // ====================================================
  // MAIN UI
  // ====================================================

  return (
    <>
      <View style={styles.section}>
        {/* Section Header */}

        <View style={styles.sectionHeader}>
          <View style={styles.sectionTitleContainer}>
            <View style={styles.sectionIcon}>
              <MaterialCommunityIcons name="abacus" size={26} color={GREEN} />
            </View>

            <View style={{ flex: 1 }}>
              <Text style={styles.sectionHeading}>Analytics</Text>

              <Text style={styles.sectionSubHeading}>
                Your progress, your pace.
              </Text>
            </View>
          </View>

          <TouchableOpacity
            style={styles.filterIconButton}
            onPress={() => setShowFilterModal(true)}
            activeOpacity={0.7}
            accessibilityLabel="Select analytics filter"
          >
            <Feather name="sliders" size={20} color={GREEN} />
          </TouchableOpacity>
        </View>

        {/* ============================================ */}
        {/* WEEKLY WORKOUT GOAL                         */}
        {/* ============================================ */}

        <View style={styles.weeklyGoalCard}>
          <View style={styles.weeklyGoalHeader}>
            <View style={styles.weeklyGoalTitle}>
              <Feather name="target" size={20} color={GREEN} />

              <Text style={styles.weeklyGoalLabel}>Weekly Workout Goal</Text>
            </View>

            {weeklyAnalytics.goal !== null && (
              <Text style={styles.weeklyGoalValue}>
                {weeklyAnalytics.completedDays}/{weeklyAnalytics.goal}
              </Text>
            )}
          </View>

          {weeklyAnalytics.goal !== null ? (
            <>
              {/* Weekly Progress Segments */}

              <View style={styles.progressContainer}>
                {Array.from({ length: weeklyAnalytics.goal }, (_, index) => (
                  <View
                    key={index}
                    style={[
                      styles.progressSegment,
                      index < weeklyAnalytics.completedDays &&
                        styles.completedSegment,
                    ]}
                  />
                ))}
              </View>

              <View style={styles.weeklyGoalFooter}>
                <Text style={styles.weeklyGoalDescription}>
                  {weeklyAnalytics.remaining === 0
                    ? "Weekly goal achieved!"
                    : `${weeklyAnalytics.remaining} more training ${
                        weeklyAnalytics.remaining === 1 ? "day" : "days"
                      } to reach your goal.`}
                </Text>

                <Text style={styles.percentageText}>
                  {Math.round(weeklyAnalytics.percentage)}%
                </Text>
              </View>
            </>
          ) : (
            <Text style={styles.weeklyGoalDescription}>
              Set your weekly workout goal in your profile to track your
              consistency.
            </Text>
          )}
        </View>

        {/* ============================================ */}
        {/* USER FITNESS PREFERENCES                    */}
        {/* ============================================ */}

        <View style={styles.preferencesContainer}>
          {/* Fitness Goal */}

          <View style={styles.preferenceCard}>
            <View style={styles.preferenceIcon}>
              <Feather name="target" size={19} color={GREEN} />
            </View>

            <Text style={styles.preferenceLabel}>Fitness Goal</Text>

            <Text style={styles.preferenceValue}>
              {profile?.fitnessGoal
                ? formatLabel(profile.fitnessGoal)
                : "Not set"}
            </Text>
          </View>

          {/* Target Weight */}

          <View style={styles.preferenceCard}>
            <View style={styles.preferenceIcon}>
              <MaterialCommunityIcons
                name="scale-bathroom"
                size={21}
                color={GREEN}
              />
            </View>

            <Text style={styles.preferenceLabel}>Target Weight</Text>

            <Text style={styles.preferenceValue}>
              {weightGoal ? `${formatNumber(weightGoal.target)} kg` : "Not set"}
            </Text>

            {weightGoal && (
              <Text style={styles.preferenceHint}>
                {weightGoal.direction === "maintain"
                  ? "Target reached"
                  : `${formatNumber(
                      weightGoal.difference,
                    )} kg to ${weightGoal.direction}`}
              </Text>
            )}
          </View>
        </View>

        {/* ============================================ */}
        {/* THIS WEEK SUMMARY                           */}
        {/* ============================================ */}

        <Text style={styles.smallSectionHeading}>This Week</Text>

        <View style={styles.weeklyStatsContainer}>
          <View style={styles.weeklyStatItem}>
            <MaterialCommunityIcons
              name="weight-lifter"
              size={22}
              color={GREEN}
            />

            <Text style={styles.weeklyStatValue}>
              {weeklyAnalytics.sessions}
            </Text>

            <Text style={styles.weeklyStatLabel}>Workouts</Text>
          </View>

          <View style={styles.verticalDivider} />

          <View style={styles.weeklyStatItem}>
            <MaterialCommunityIcons
              name="layers-outline"
              size={22}
              color={GREEN}
            />

            <Text style={styles.weeklyStatValue}>
              {weeklyAnalytics.totalSets}
            </Text>

            <Text style={styles.weeklyStatLabel}>Sets</Text>
          </View>

          <View style={styles.verticalDivider} />

          <View style={styles.weeklyStatItem}>
            <Feather name="clock" size={21} color={GREEN} />

            <Text style={styles.weeklyStatValue}>
              {formatNumber(weeklyAnalytics.duration)}
            </Text>

            <Text style={styles.weeklyStatLabel}>Minutes</Text>
          </View>
        </View>

        <View style={styles.divider} />

        {/* ============================================ */}
        {/* ANALYTICS FILTER                            */}
        {/* ============================================ */}

        <TouchableOpacity
          style={styles.filterButton}
          onPress={() => setShowFilterModal(true)}
          activeOpacity={0.8}
        >
          <View style={styles.filterButtonContent}>
            <Text style={styles.filterLabel}>Tracking by</Text>

            <Text style={styles.filterValue}>{analytics.label}</Text>
          </View>

          <Feather name="chevron-down" size={20} color={GREEN} />
        </TouchableOpacity>

        {/* ============================================ */}
        {/* WORKOUT HISTORY CHART                       */}
        {/* ============================================ */}

        {analytics.entries.length > 0 ? (
          <>
            <Text style={styles.chartPeriod}>
              Last {analytics.entries.length} workout{" "}
              {analytics.entries.length === 1 ? "day" : "days"}
            </Text>

            {/* Existing ProgressRings component */}

            {analytics.best > 0 ? (
              <ProgressRings
                key={`${selectedFilter}-${analytics.entries
                  .map((entry) => `${entry.id}:${entry.value}`)
                  .join("|")}`}
                centerTitle={analytics.title}
                gap={1}
                rings={analytics.rings}
              />
            ) : (
              <View style={styles.emptyContainer}>
                <MaterialCommunityIcons
                  name="chart-donut"
                  size={42}
                  color="#A3A3A3"
                />

                <Text style={styles.stateHeading}>
                  No recorded {analytics.label.toLowerCase()}
                </Text>

                <Text style={styles.stateDescription}>
                  Your recorded values for these workout days are zero.
                </Text>
              </View>
            )}

            {/* Chart Legend */}

            <View style={styles.legendContainer}>
              {analytics.entries.map((entry) => (
                <View key={entry.id} style={styles.legendItem}>
                  <View
                    style={[
                      styles.legendDot,
                      {
                        backgroundColor: entry.color,
                      },
                    ]}
                  />

                  <View>
                    <Text style={styles.legendLabel}>{entry.label}</Text>

                    <Text style={styles.legendValue}>
                      {formatNumber(entry.value)} {analytics.unit}
                    </Text>
                  </View>
                </View>
              ))}
            </View>

            <Text style={styles.chartHint}>
              Rings compare each day with your best day in this period.
            </Text>

            <View style={styles.divider} />

            {/* Summary Statistics */}

            <View style={styles.statsContainer}>
              <View style={styles.statItem}>
                <Text style={styles.statLabel}>Total</Text>

                <Text
                  style={styles.statValue}
                  adjustsFontSizeToFit
                  numberOfLines={1}
                >
                  {formatNumber(analytics.total)}
                </Text>

                <Text style={styles.statUnit}>{analytics.unit}</Text>
              </View>

              <View style={styles.verticalDivider} />

              <View style={styles.statItem}>
                <Text style={styles.statLabel}>Average</Text>

                <Text
                  style={styles.statValue}
                  adjustsFontSizeToFit
                  numberOfLines={1}
                >
                  {formatNumber(analytics.average)}
                </Text>

                <Text style={styles.statUnit}>{analytics.unit}</Text>
              </View>

              <View style={styles.verticalDivider} />

              <View style={styles.statItem}>
                <Text style={styles.statLabel}>Best</Text>

                <Text
                  style={styles.statValue}
                  adjustsFontSizeToFit
                  numberOfLines={1}
                >
                  {formatNumber(analytics.best)}
                </Text>

                <Text style={styles.statUnit}>{analytics.unit}</Text>
              </View>
            </View>
          </>
        ) : (
          // Empty Workout History

          <View style={styles.emptyContainer}>
            <View style={styles.emptyIcon}>
              <MaterialCommunityIcons
                name="chart-donut"
                size={42}
                color={GREEN}
              />
            </View>

            <Text style={styles.stateHeading}>No workout data yet</Text>

            <Text style={styles.stateDescription}>
              Complete your first workout to start tracking your progress.
            </Text>
          </View>
        )}

        {/* ============================================ */}
        {/* PERSONALIZED FITNESS MESSAGE                */}
        {/* ============================================ */}

        <View style={styles.motivationCard}>
          <View style={styles.motivationIcon}>
            <MaterialCommunityIcons
              name="lightning-bolt"
              size={24}
              color={GREEN}
            />
          </View>

          <View style={{ flex: 1, gap: 5 }}>
            <Text style={styles.motivationTitle}>Keep Grinding!</Text>

            <Text style={styles.motivationText}>{personalizedMessage}</Text>
          </View>
        </View>
      </View>

      {/* ============================================== */}
      {/* ANALYTICS FILTER MODAL                         */}
      {/* ============================================== */}

      <Modal
        visible={showFilterModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowFilterModal(false)}
      >
        <View style={styles.modalOverlay}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setShowFilterModal(false)}
          />

          <View style={styles.modalContainer}>
            <View style={styles.modalHandle} />

            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalHeading}>Analytics Filter</Text>

                <Text style={styles.modalSubHeading}>
                  Choose what you want to track.
                </Text>
              </View>

              <TouchableOpacity
                onPress={() => setShowFilterModal(false)}
                hitSlop={10}
                accessibilityLabel="Close analytics filter"
              >
                <Feather name="x" size={24} color="#737373" />
              </TouchableOpacity>
            </View>

            {FILTER_OPTIONS.map((option) => {
              const isSelected = selectedFilter === option.value;

              return (
                <TouchableOpacity
                  key={option.value}
                  activeOpacity={0.7}
                  style={[
                    styles.optionContainer,
                    isSelected && styles.selectedOption,
                  ]}
                  onPress={() => {
                    setSelectedFilter(option.value);
                    setShowFilterModal(false);
                  }}
                >
                  <View style={styles.optionContent}>
                    <View
                      style={[
                        styles.optionIcon,
                        isSelected && styles.selectedOptionIcon,
                      ]}
                    >
                      <MaterialCommunityIcons
                        name={option.icon}
                        size={24}
                        color={isSelected ? GREEN : "#737373"}
                      />
                    </View>

                    <Text
                      style={[
                        styles.optionText,
                        isSelected && styles.selectedOptionText,
                      ]}
                    >
                      {option.label}
                    </Text>
                  </View>

                  <Feather
                    name={isSelected ? "check-circle" : "circle"}
                    size={22}
                    color={isSelected ? GREEN : "#D4D4D4"}
                  />
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </Modal>
    </>
  );
};

export default AnalyticsSection;

// ======================================================
// STYLES
// ======================================================

const styles = StyleSheet.create({
  section: {
    borderRadius: 16,
    backgroundColor: "white",
    padding: 16,
    marginVertical: 8,
  },

  // Section Header

  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 20,
    gap: 10,
  },

  sectionTitleContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    flex: 1,
  },

  sectionIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: "#F0FDF4",
    alignItems: "center",
    justifyContent: "center",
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

  filterIconButton: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: "#F0FDF4",
    alignItems: "center",
    justifyContent: "center",
  },

  // Weekly Workout Goal

  weeklyGoalCard: {
    backgroundColor: "#F0FDF4",
    borderWidth: 1,
    borderColor: "#DCFCE7",
    borderRadius: 14,
    padding: 14,
    gap: 14,
    marginBottom: 14,
  },

  weeklyGoalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },

  weeklyGoalTitle: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flex: 1,
  },

  weeklyGoalLabel: {
    flex: 1,
    fontSize: 13,
    fontWeight: "600",
    color: GREEN,
  },

  weeklyGoalValue: {
    fontSize: 23,
    fontWeight: "700",
    color: GREEN,
    fontVariant: ["tabular-nums"],
  },

  progressContainer: {
    flexDirection: "row",
    gap: 5,
  },

  progressSegment: {
    flex: 1,
    height: 8,
    borderRadius: 99,
    backgroundColor: "#D1E5D5",
  },

  completedSegment: {
    backgroundColor: GREEN,
  },

  weeklyGoalFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },

  weeklyGoalDescription: {
    flex: 1,
    fontSize: 11,
    lineHeight: 17,
    color: GREEN,
  },

  percentageText: {
    fontSize: 12,
    fontWeight: "700",
    color: GREEN,
  },

  // User Preferences

  preferencesContainer: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 20,
  },

  preferenceCard: {
    flex: 1,
    minWidth: 0,
    backgroundColor: "#F5F6F5",
    borderWidth: 1,
    borderColor: "#E5E5E5",
    borderRadius: 12,
    padding: 12,
    gap: 7,
  },

  preferenceIcon: {
    width: 34,
    height: 34,
    borderRadius: 9,
    backgroundColor: "#DCFCE7",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 3,
  },

  preferenceLabel: {
    fontSize: 11,
    color: "#737373",
  },

  preferenceValue: {
    fontSize: 15,
    fontWeight: "700",
    color: "#262626",
  },

  preferenceHint: {
    fontSize: 10,
    color: GREEN,
  },

  // Weekly Statistics

  smallSectionHeading: {
    fontSize: 15,
    fontWeight: "700",
    color: "#262626",
    marginBottom: 12,
  },

  weeklyStatsContainer: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#F5F6F5",
    borderRadius: 12,
    paddingVertical: 16,
    paddingHorizontal: 6,
  },

  weeklyStatItem: {
    flex: 1,
    alignItems: "center",
    gap: 7,
  },

  weeklyStatValue: {
    fontSize: 21,
    fontWeight: "700",
    color: GREEN,
  },

  weeklyStatLabel: {
    fontSize: 11,
    color: "#737373",
  },

  // Filter

  filterButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#F5F6F5",
    borderWidth: 1,
    borderColor: "#E5E5E5",
    borderRadius: 12,
    padding: 14,
    marginBottom: 16,
  },

  filterButtonContent: {
    gap: 4,
  },

  filterLabel: {
    fontSize: 11,
    color: "#737373",
  },

  filterValue: {
    fontSize: 14,
    fontWeight: "600",
    color: GREEN,
  },

  chartPeriod: {
    fontSize: 12,
    color: "#737373",
    textAlign: "center",
    marginBottom: 14,
  },

  chartHint: {
    fontSize: 10,
    lineHeight: 16,
    color: "#737373",
    textAlign: "center",
    marginTop: 16,
  },

  // Chart Legend

  legendContainer: {
    flexDirection: "row",
    justifyContent: "space-around",
    flexWrap: "wrap",
    gap: 12,
    marginTop: 20,
  },

  legendItem: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
  },

  legendDot: {
    width: 10,
    height: 10,
    borderRadius: 99,
    marginTop: 3,
  },

  legendLabel: {
    fontSize: 12,
    color: "#737373",
  },

  legendValue: {
    fontSize: 13,
    fontWeight: "600",
    color: "#262626",
    marginTop: 4,
  },

  divider: {
    height: 1,
    backgroundColor: "#EDEDED",
    marginVertical: 20,
  },

  // Summary Statistics

  statsContainer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },

  statItem: {
    flex: 1,
    minWidth: 0,
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 5,
  },

  statLabel: {
    fontSize: 12,
    color: "#737373",
  },

  statValue: {
    fontSize: 24,
    fontWeight: "700",
    color: GREEN,
    fontVariant: ["tabular-nums"],
  },

  statUnit: {
    fontSize: 11,
    color: "#737373",
  },

  verticalDivider: {
    width: 1,
    height: 42,
    backgroundColor: "#E5E5E5",
  },

  // Personalized Message

  motivationCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#F0FDF4",
    borderRadius: 12,
    padding: 14,
    marginTop: 20,
  },

  motivationIcon: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: "#DCFCE7",
    alignItems: "center",
    justifyContent: "center",
  },

  motivationTitle: {
    fontSize: 13,
    fontWeight: "700",
    color: GREEN,
  },

  motivationText: {
    fontSize: 11,
    lineHeight: 17,
    color: "#525252",
  },

  // Loading, Error and Empty States

  stateContainer: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 40,
    paddingHorizontal: 12,
    gap: 14,
  },

  stateHeading: {
    fontSize: 16,
    fontWeight: "700",
    color: "#262626",
    textAlign: "center",
  },

  stateDescription: {
    fontSize: 12,
    lineHeight: 20,
    color: "#737373",
    textAlign: "center",
  },

  emptyContainer: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 32,
    paddingHorizontal: 14,
    gap: 12,
  },

  emptyIcon: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: "#F0FDF4",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 5,
  },

  retryButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: GREEN,
    borderRadius: 10,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },

  retryText: {
    fontSize: 13,
    fontWeight: "600",
    color: "white",
  },

  // Filter Modal

  modalOverlay: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(0,0,0,0.5)",
  },

  modalContainer: {
    backgroundColor: "white",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 24,
    paddingTop: 12,
    paddingBottom: 40,
  },

  modalHandle: {
    width: 36,
    height: 4,
    backgroundColor: "#D4D4D4",
    borderRadius: 99,
    alignSelf: "center",
    marginBottom: 24,
  },

  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 24,
    gap: 12,
  },

  modalHeading: {
    fontSize: 22,
    fontWeight: "700",
    color: GREEN,
  },

  modalSubHeading: {
    fontSize: 13,
    color: "#737373",
    marginTop: 6,
  },

  optionContainer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 12,
    backgroundColor: "#F5F6F5",
    borderWidth: 1,
    borderColor: "#F5F6F5",
    borderRadius: 12,
    marginBottom: 12,
  },

  selectedOption: {
    backgroundColor: "#F0FDF4",
    borderColor: "#BBF7D0",
  },

  optionContent: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    flex: 1,
  },

  optionIcon: {
    width: 42,
    height: 42,
    borderRadius: 10,
    backgroundColor: "#E5E5E5",
    alignItems: "center",
    justifyContent: "center",
  },

  selectedOptionIcon: {
    backgroundColor: "#DCFCE7",
  },

  optionText: {
    flex: 1,
    fontSize: 14,
    fontWeight: "500",
    color: "#262626",
  },

  selectedOptionText: {
    color: GREEN,
    fontWeight: "600",
  },
});
