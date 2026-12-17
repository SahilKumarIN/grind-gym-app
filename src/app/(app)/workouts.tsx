import SafeAreaView from "@/components/SafeAreaView";
import { hygraphRequest } from "@/services/hygraph";
import { Feather, MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Image,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

interface Exercise {
  id: string;
  name: string;
  slug: string;
  muscleGroup: string | null;
  equipment: string | null;
  thumbnail: {
    url: string;
  } | null;
}

interface ExercisesResponse {
  exercisesConnection: {
    edges: {
      node: Exercise;
    }[];
    pageInfo: {
      hasNextPage: boolean;
      endCursor: string | null;
    };
  };
}

const GET_EXERCISES = `
  query GetExercises($after: String) {
    exercisesConnection(
      stage: PUBLISHED
      first: 100
      after: $after
      orderBy: name_ASC
    ) {
      edges {
        node {
          id
          name
          slug
          muscleGroup
          equipment
          thumbnail {
            url
          }
        }
      }
      pageInfo {
        hasNextPage
        endCursor
      }
    }
  }
`;

const ALL = "ALL";
const PAGE_SIZE = 5;

const formatLabel = (value: string | null) => {
  if (!value) return "Not specified";

  return value
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/\b\w/g, (char) => char.toUpperCase());
};

const Workouts = () => {
  const { bottom } = useSafeAreaInsets();

  // Exercise data
  const [exercises, setExercises] = useState<Exercise[]>([]);

  // Loading states
  const [loading, setLoading] = useState(true);

  const [refreshing, setRefreshing] = useState(false);

  const [error, setError] = useState<string | null>(null);

  // Search and filters
  const [searchQuery, setSearchQuery] = useState("");

  const [selectedMuscle, setSelectedMuscle] = useState(ALL);

  const [selectedEquipment, setSelectedEquipment] = useState(ALL);

  const [currentPage, setCurrentPage] = useState(1);
  const listRef = useRef<FlatList<Exercise>>(null);

  // Filter modal
  const [showFilterModal, setShowFilterModal] = useState(false);

  // Temporary filter selections
  const [draftMuscle, setDraftMuscle] = useState(ALL);

  const [draftEquipment, setDraftEquipment] = useState(ALL);

  // Cancel outdated requests
  const requestRef = useRef<AbortController | null>(null);

  // Fetch all exercises using cursor pagination
  const fetchExercises = useCallback(async (isRefreshing = false) => {
    requestRef.current?.abort();

    const controller = new AbortController();

    requestRef.current = controller;

    try {
      setError(null);

      setLoading(!isRefreshing);
      setRefreshing(isRefreshing);

      const allExercises: Exercise[] = [];

      let cursor: string | null = null;
      let hasNextPage = true;

      while (hasNextPage) {
        if (controller.signal.aborted) return;

        const data: any = await hygraphRequest<ExercisesResponse>(
          GET_EXERCISES,
          {
            after: cursor,
          },
          controller.signal,
        );

        if (controller.signal.aborted) return;

        const connection = data.exercisesConnection;

        allExercises.push(...connection.edges.map((edge: any) => edge.node));

        hasNextPage = connection.pageInfo.hasNextPage;

        const nextCursor = connection.pageInfo.endCursor;

        if (hasNextPage && (!nextCursor || nextCursor === cursor)) {
          throw new Error("Invalid exercise pagination cursor.");
        }

        cursor = nextCursor;
      }

      // Remove any duplicate exercise records
      const uniqueExercises = Array.from(
        new Map(
          allExercises.map((exercise) => [exercise.id, exercise]),
        ).values(),
      );

      if (!controller.signal.aborted) {
        setExercises(uniqueExercises);
        setCurrentPage(1);
      }
    } catch (error) {
      if (controller.signal.aborted) return;

      console.error("Exercise library error:", error);

      setError("Unable to load exercises. Please try again.");
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    fetchExercises();

    return () => {
      requestRef.current?.abort();
    };
  }, [fetchExercises]);

  // Generate muscle group filters dynamically
  const muscleGroups = useMemo(() => {
    const groups = exercises
      .map((exercise) => exercise.muscleGroup)
      .filter((value): value is string => Boolean(value));

    return [
      ALL,
      ...Array.from(new Set(groups)).sort((a, b) =>
        formatLabel(a).localeCompare(formatLabel(b)),
      ),
    ];
  }, [exercises]);

  // Generate equipment filters dynamically
  const equipmentTypes = useMemo(() => {
    const equipment = exercises
      .map((exercise) => exercise.equipment)
      .filter((value): value is string => Boolean(value));

    return [
      ALL,
      ...Array.from(new Set(equipment)).sort((a, b) =>
        formatLabel(a).localeCompare(formatLabel(b)),
      ),
    ];
  }, [exercises]);

  // Search and filter exercises
  const filteredExercises = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return exercises.filter((exercise) => {
      const matchesSearch =
        query.length === 0 ||
        [
          exercise.name,
          exercise.slug,
          formatLabel(exercise.muscleGroup),
          formatLabel(exercise.equipment),
        ].some((value) => value.toLowerCase().includes(query));

      const matchesMuscle =
        selectedMuscle === ALL || exercise.muscleGroup === selectedMuscle;

      const matchesEquipment =
        selectedEquipment === ALL || exercise.equipment === selectedEquipment;

      return matchesSearch && matchesMuscle && matchesEquipment;
    });
  }, [exercises, searchQuery, selectedMuscle, selectedEquipment]);

  // Paginate after applying search and filters.
  const totalPages = Math.max(
    1,
    Math.ceil(filteredExercises.length / PAGE_SIZE),
  );
  const page = Math.min(currentPage, totalPages);
  const startIndex = (page - 1) * PAGE_SIZE;
  const paginatedExercises = filteredExercises.slice(
    startIndex,
    startIndex + PAGE_SIZE,
  );

  useEffect(() => {
    setCurrentPage(1);
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, [searchQuery, selectedMuscle, selectedEquipment]);

  const changePage = (nextPage: number) => {
    setCurrentPage(Math.max(1, Math.min(totalPages, nextPage)));
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  };

  // Number of active filters
  const activeFilterCount =
    Number(selectedMuscle !== ALL) + Number(selectedEquipment !== ALL);

  // Open filter modal
  const handleOpenFilters = () => {
    setDraftMuscle(selectedMuscle);
    setDraftEquipment(selectedEquipment);
    setShowFilterModal(true);
  };

  // Apply selected filters
  const handleApplyFilters = () => {
    setSelectedMuscle(draftMuscle);
    setSelectedEquipment(draftEquipment);
    setShowFilterModal(false);
  };

  // Reset all search and filters
  const handleClearFilters = () => {
    setSelectedMuscle(ALL);
    setSelectedEquipment(ALL);
    setDraftMuscle(ALL);
    setDraftEquipment(ALL);
    setSearchQuery("");
  };

  // Render individual exercise
  const renderExercise = ({ item }: { item: Exercise }) => {
    return (
      <TouchableOpacity
        onPress={() =>
          router.navigate({
            pathname: "/screens/workout/[slug]",
            params: {
              slug: item.slug,
            },
          })
        }
        style={styles.exerciseCard}
      >
        {/* Exercise Thumbnail */}
        {item.thumbnail?.url ? (
          <Image
            source={{
              uri: item.thumbnail.url,
            }}
            style={styles.thumbnail}
            resizeMode="cover"
          />
        ) : (
          <View style={styles.thumbnailPlaceholder}>
            <MaterialCommunityIcons name="dumbbell" size={30} color="#166534" />
          </View>
        )}

        {/* Exercise Information */}
        <View style={styles.exerciseInfo}>
          <Text style={styles.exerciseName}>{item.name}</Text>

          <View style={styles.tagsContainer}>
            {item.muscleGroup && (
              <View style={styles.muscleTag}>
                <Text style={styles.muscleTagText}>
                  {formatLabel(item.muscleGroup)}
                </Text>
              </View>
            )}

            {item.equipment && (
              <View style={styles.equipmentTag}>
                <Text style={styles.equipmentTagText}>
                  {formatLabel(item.equipment)}
                </Text>
              </View>
            )}
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* Screen Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.heading}>Workouts</Text>

          <Text style={styles.subHeading}>Find your next challenge.</Text>
        </View>

        <View style={styles.headerIcon}>
          <MaterialCommunityIcons name="dumbbell" size={28} color="#166534" />
        </View>
      </View>

      {/* Search and Filter */}
      <View style={styles.searchRow}>
        <View style={styles.searchContainer}>
          <Feather name="search" size={20} color="#737373" />

          <TextInput
            style={styles.searchInput}
            placeholder="Search exercises..."
            placeholderTextColor="#A3A3A3"
            value={searchQuery}
            onChangeText={setSearchQuery}
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
          />

          {searchQuery.length > 0 && (
            <TouchableOpacity
              hitSlop={10}
              accessibilityLabel="Clear search"
              onPress={() => setSearchQuery("")}
            >
              <Feather name="x-circle" size={18} color="#737373" />
            </TouchableOpacity>
          )}
        </View>

        <TouchableOpacity
          style={[
            styles.filterButton,
            activeFilterCount > 0 && styles.activeFilterButton,
          ]}
          activeOpacity={0.8}
          accessibilityLabel="Filter exercises"
          onPress={handleOpenFilters}
        >
          <Feather
            name="sliders"
            size={22}
            color={activeFilterCount > 0 ? "white" : "#166534"}
          />

          {activeFilterCount > 0 && (
            <View style={styles.filterBadge}>
              <Text style={styles.filterBadgeText}>{activeFilterCount}</Text>
            </View>
          )}
        </TouchableOpacity>
      </View>

      {/* Muscle Group Quick Filters */}
      <View style={styles.quickFilterContainer}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.quickFilterContent}
        >
          {muscleGroups.map((muscle) => {
            const isSelected = selectedMuscle === muscle;

            return (
              <TouchableOpacity
                key={muscle}
                activeOpacity={0.8}
                onPress={() => setSelectedMuscle(muscle)}
                style={[
                  styles.filterChip,
                  isSelected && styles.selectedFilterChip,
                ]}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    isSelected && styles.selectedFilterChipText,
                  ]}
                >
                  {muscle === ALL ? "All Muscles" : formatLabel(muscle)}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Active Equipment Filter */}
      {selectedEquipment !== ALL && (
        <View style={styles.activeFiltersRow}>
          <View style={styles.activeEquipmentTag}>
            <Feather name="filter" size={13} color="#166534" />

            <Text style={styles.activeEquipmentText}>
              {formatLabel(selectedEquipment)}
            </Text>

            <TouchableOpacity
              hitSlop={8}
              accessibilityLabel="Remove equipment filter"
              onPress={() => setSelectedEquipment(ALL)}
            >
              <Feather name="x" size={16} color="#166534" />
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* Exercise List Heading */}
      <View style={styles.sectionHeader}>
        <View>
          <Text style={styles.sectionHeading}>Exercise Library</Text>

          {!loading && (
            <Text style={styles.exerciseCount}>
              {filteredExercises.length} of {exercises.length} exercises
            </Text>
          )}
        </View>

        {(activeFilterCount > 0 || searchQuery.length > 0) && (
          <TouchableOpacity onPress={handleClearFilters}>
            <Text style={styles.clearFilterText}>Clear Filters</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Loading State */}
      {loading ? (
        <View style={styles.stateContainer}>
          <ActivityIndicator size="large" color="#166534" />

          <Text style={styles.stateDescription}>
            Loading exercise library...
          </Text>
        </View>
      ) : error && exercises.length === 0 ? (
        /* Error State */
        <View style={styles.stateContainer}>
          <View style={styles.stateIcon}>
            <Feather name="wifi-off" size={32} color="#737373" />
          </View>

          <Text style={styles.stateHeading}>Unable to load exercises</Text>

          <Text style={styles.stateDescription}>{error}</Text>

          <TouchableOpacity
            style={styles.retryButton}
            onPress={() => fetchExercises()}
          >
            <Feather name="refresh-cw" size={16} color="white" />

            <Text style={styles.retryButtonText}>Try Again</Text>
          </TouchableOpacity>
        </View>
      ) : (
        /* Exercise List */
        <FlatList
          ref={listRef}
          data={paginatedExercises}
          renderItem={renderExercise}
          keyExtractor={(item) => item.id}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[
            styles.listContent,
            filteredExercises.length === 0 && styles.emptyListContent,
          ]}
          ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => fetchExercises(true)}
              tintColor="#166534"
              colors={["#166534"]}
            />
          }
          ListHeaderComponent={
            error ? (
              <View style={styles.errorBanner}>
                <Text style={styles.errorText}>
                  Refresh failed. Showing previously loaded exercises.
                </Text>
              </View>
            ) : undefined
          }
          ListEmptyComponent={
            <View style={styles.stateContainer}>
              <View style={styles.stateIcon}>
                <Feather name="search" size={34} color="#166534" />
              </View>

              <Text style={styles.stateHeading}>
                {exercises.length === 0
                  ? "No exercises available"
                  : "No exercises found"}
              </Text>

              <Text style={styles.stateDescription}>
                {exercises.length === 0
                  ? "Published exercises will appear here."
                  : "Try a different search or change your filters."}
              </Text>

              {exercises.length > 0 && (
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
                    page === 1 && styles.disabledPageButton,
                  ]}
                  disabled={page === 1}
                  onPress={() => changePage(page - 1)}
                  accessibilityRole="button"
                  accessibilityLabel="Previous page"
                >
                  <Feather name="chevron-left" size={24} color="white" />
                </TouchableOpacity>
                <View style={styles.pageInfo}>
                  <Text style={styles.pageTitle}>
                    Page {page} of {totalPages}
                  </Text>
                  <Text style={styles.pageDescription}>
                    Showing {startIndex + 1}–
                    {Math.min(startIndex + PAGE_SIZE, filteredExercises.length)}{" "}
                    of {filteredExercises.length}
                  </Text>
                </View>
                <TouchableOpacity
                  style={[
                    styles.pageButton,
                    page === totalPages && styles.disabledPageButton,
                  ]}
                  disabled={page === totalPages}
                  onPress={() => changePage(page + 1)}
                  accessibilityRole="button"
                  accessibilityLabel="Next page"
                >
                  <Feather name="chevron-right" size={24} color="white" />
                </TouchableOpacity>
              </View>
            ) : undefined
          }
          initialNumToRender={10}
          maxToRenderPerBatch={10}
          windowSize={7}
        />
      )}

      {/* Filter Modal */}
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

          <View
            style={[
              styles.modalContainer,
              {
                paddingBottom: bottom + 16,
              },
            ]}
          >
            <View style={styles.modalHandle} />

            {/* Modal Header */}
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalHeading}>Filter Exercises</Text>

                <Text style={styles.subHeading}>
                  Find the right exercise for you.
                </Text>
              </View>

              <TouchableOpacity
                hitSlop={10}
                accessibilityLabel="Close filters"
                onPress={() => setShowFilterModal(false)}
              >
                <Feather name="x" size={24} color="#737373" />
              </TouchableOpacity>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.modalScrollContent}
            >
              {/* Muscle Group Filters */}
              <Text style={styles.filterHeading}>Muscle Group</Text>

              <View style={styles.filterOptions}>
                {muscleGroups.map((muscle) => {
                  const isSelected = draftMuscle === muscle;

                  return (
                    <TouchableOpacity
                      key={muscle}
                      style={[
                        styles.modalFilterChip,
                        isSelected && styles.selectedFilterChip,
                      ]}
                      onPress={() => setDraftMuscle(muscle)}
                    >
                      {isSelected && (
                        <Feather name="check" size={15} color="white" />
                      )}

                      <Text
                        style={[
                          styles.filterChipText,
                          isSelected && styles.selectedFilterChipText,
                        ]}
                      >
                        {muscle === ALL ? "All Muscles" : formatLabel(muscle)}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <View style={styles.divider} />

              {/* Equipment Filters */}
              <Text style={styles.filterHeading}>Equipment</Text>

              <View style={styles.filterOptions}>
                {equipmentTypes.map((equipment) => {
                  const isSelected = draftEquipment === equipment;

                  return (
                    <TouchableOpacity
                      key={equipment}
                      style={[
                        styles.modalFilterChip,
                        isSelected && styles.selectedFilterChip,
                      ]}
                      onPress={() => setDraftEquipment(equipment)}
                    >
                      {isSelected && (
                        <Feather name="check" size={15} color="white" />
                      )}

                      <Text
                        style={[
                          styles.filterChipText,
                          isSelected && styles.selectedFilterChipText,
                        ]}
                      >
                        {equipment === ALL
                          ? "All Equipment"
                          : formatLabel(equipment)}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </ScrollView>

            {/* Modal Actions */}
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.resetButton}
                activeOpacity={0.8}
                onPress={() => {
                  setDraftMuscle(ALL);
                  setDraftEquipment(ALL);
                }}
              >
                <Text style={styles.resetButtonText}>Reset</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.applyButton}
                activeOpacity={0.8}
                onPress={handleApplyFilters}
              >
                <Feather name="check" size={18} color="white" />

                <Text style={styles.applyButtonText}>Apply Filters</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

export default Workouts;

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

  // Search
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },

  searchContainer: {
    flex: 1,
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

  filterButton: {
    width: 52,
    height: 52,
    borderRadius: 12,
    backgroundColor: "#F0FDF4",
    borderWidth: 1,
    borderColor: "#BBF7D0",
    alignItems: "center",
    justifyContent: "center",
  },

  activeFilterButton: {
    backgroundColor: "#166534",
    borderColor: "#166534",
  },

  filterBadge: {
    position: "absolute",
    top: -5,
    right: -5,
    minWidth: 19,
    height: 19,
    borderRadius: 10,
    backgroundColor: "#171717",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "white",
  },

  filterBadgeText: {
    fontSize: 10,
    fontWeight: "700",
    color: "white",
  },

  // Quick Filters
  quickFilterContainer: {
    marginTop: 16,
    marginBottom: 20,
  },

  quickFilterContent: {
    gap: 8,
    paddingRight: 4,
  },

  filterChip: {
    paddingHorizontal: 16,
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

  filterChipText: {
    fontSize: 13,
    fontWeight: "500",
    color: "#525252",
  },

  selectedFilterChipText: {
    color: "white",
    fontWeight: "600",
  },

  activeFiltersRow: {
    flexDirection: "row",
    marginBottom: 16,
  },

  activeEquipmentTag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#DCFCE7",
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
  },

  activeEquipmentText: {
    color: "#166534",
    fontSize: 12,
    fontWeight: "600",
  },

  // Section Header
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 14,
  },

  sectionHeading: {
    fontSize: 20,
    fontWeight: "700",
    color: "#171717",
  },

  exerciseCount: {
    fontSize: 12,
    color: "#737373",
    marginTop: 5,
  },

  clearFilterText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#166534",
  },

  // Pagination
  pagination: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 18,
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
  disabledPageButton: {
    backgroundColor: "#A3A3A3",
  },
  pageInfo: {
    flex: 1,
    alignItems: "center",
    gap: 4,
  },
  pageTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: "#166534",
  },
  pageDescription: {
    fontSize: 12,
    color: "#737373",
    textAlign: "center",
  },

  // Exercise List
  listContent: {
    paddingBottom: 20,
  },

  emptyListContent: {
    flexGrow: 1,
  },

  exerciseCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "white",
    borderRadius: 14,
    padding: 12,
    gap: 12,
    borderWidth: 1,
    borderColor: "#E5E5E5",
  },

  thumbnail: {
    width: 76,
    height: 76,
    borderRadius: 10,
    backgroundColor: "#F0FDF4",
  },

  thumbnailPlaceholder: {
    width: 76,
    height: 76,
    borderRadius: 10,
    backgroundColor: "#F0FDF4",
    alignItems: "center",
    justifyContent: "center",
  },

  exerciseInfo: {
    flex: 1,
    gap: 10,
  },

  exerciseName: {
    fontSize: 16,
    fontWeight: "700",
    color: "#171717",
  },

  tagsContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },

  muscleTag: {
    backgroundColor: "#DCFCE7",
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },

  muscleTagText: {
    fontSize: 11,
    fontWeight: "600",
    color: "#166534",
  },

  equipmentTag: {
    backgroundColor: "#F5F5F5",
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },

  equipmentTagText: {
    fontSize: 11,
    fontWeight: "500",
    color: "#737373",
  },

  // Loading, Error and Empty States
  stateContainer: {
    flex: 1,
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
    marginBottom: 12,
  },

  errorText: {
    fontSize: 12,
    color: "#DC2626",
    lineHeight: 18,
  },

  // Filter Modal
  modalOverlay: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(0,0,0,0.5)",
  },

  modalContainer: {
    backgroundColor: "white",
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: 20,
    paddingTop: 12,
    maxHeight: "85%",
  },

  modalHandle: {
    width: 36,
    height: 4,
    borderRadius: 99,
    backgroundColor: "#D4D4D4",
    alignSelf: "center",
    marginBottom: 20,
  },

  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 24,
  },

  modalHeading: {
    fontSize: 24,
    fontWeight: "700",
    color: "#166534",
  },

  modalScrollContent: {
    paddingBottom: 24,
  },

  filterHeading: {
    fontSize: 16,
    fontWeight: "700",
    color: "#262626",
    marginBottom: 14,
  },

  filterOptions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },

  modalFilterChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderWidth: 1,
    borderColor: "#E5E5E5",
    borderRadius: 10,
    backgroundColor: "#F5F6F5",
  },

  divider: {
    height: 1,
    backgroundColor: "#E5E5E5",
    marginVertical: 24,
  },

  modalActions: {
    flexDirection: "row",
    gap: 12,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: "#E5E5E5",
  },

  resetButton: {
    flex: 1,
    minHeight: 52,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#166534",
    alignItems: "center",
    justifyContent: "center",
  },

  resetButtonText: {
    color: "#166534",
    fontSize: 14,
    fontWeight: "700",
  },

  applyButton: {
    flex: 2,
    minHeight: 52,
    borderRadius: 12,
    backgroundColor: "#166534",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },

  applyButtonText: {
    color: "white",
    fontSize: 14,
    fontWeight: "700",
  },
});
