import AlertBox from "@/components/AlertBox";
import SafeAreaView from "@/components/SafeAreaView";
import { hygraphRequest } from "@/services/hygraph";
import { saveWorkout, type WorkoutPayload } from "@/services/workout";
import { useUser } from "@clerk/expo";
import { Feather, MaterialCommunityIcons } from "@expo/vector-icons";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type AlertType = "SUCCESS" | "ERROR" | "WARNING" | "GENERAL";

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

interface WorkoutSet {
  id: string;
  weight: string;
  reps: string;
  completed: boolean;
}

interface WorkoutExercise {
  exercise: Exercise;
  sets: WorkoutSet[];
}

interface ExercisesResponse {
  exercises: Exercise[];
}

const GET_EXERCISES = `
  query GetExercises {
    exercises(
      stage: PUBLISHED
      first: 100
      orderBy: name_ASC
    ) {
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
`;

let setIdCounter = 0;

const createSet = (): WorkoutSet => ({
  id: `${Date.now()}-${setIdCounter++}`,
  weight: "",
  reps: "",
  completed: false,
});

const formatDuration = (seconds: number) => {
  const hours = Math.floor(seconds / 3600);

  const minutes = Math.floor((seconds % 3600) / 60);

  const remainingSeconds = seconds % 60;

  return [hours, minutes, remainingSeconds]
    .map((value) => String(value).padStart(2, "0"))
    .join(":");
};

const formatLabel = (value: string | null) => {
  if (!value) return "Not specified";

  return value
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/\b\w/g, (char) => char.toUpperCase());
};

const TrackWorkout = () => {
  const { user } = useUser();
  const { bottom } = useSafeAreaInsets();

  // Workout information
  const [workoutName, setWorkoutName] = useState("");

  const [notes, setNotes] = useState("");

  const [startedAt, setStartedAt] = useState<Date | null>(null);

  const [duration, setDuration] = useState(0);

  // Saving state
  const [savingWorkout, setSavingWorkout] = useState(false);

  const savingRef = useRef(false);

  // Exercise library
  const [exercises, setExercises] = useState<Exercise[]>([]);

  const [workoutExercises, setWorkoutExercises] = useState<WorkoutExercise[]>(
    [],
  );

  // Exercise selection modal
  const [showExerciseModal, setShowExerciseModal] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");

  const [loadingExercises, setLoadingExercises] = useState(false);

  const [exerciseError, setExerciseError] = useState<string | null>(null);

  const [exercisesLoaded, setExercisesLoaded] = useState(false);

  const [retryCount, setRetryCount] = useState(0);

  // Alert state
  const [alert, setAlert] = useState<{
    message: string;
    type: AlertType;
    id: number;
  }>({
    message: "",
    type: "GENERAL",
    id: 0,
  });

  const showAlert = (message: string, type: AlertType) => {
    setAlert((prev) => ({
      message,
      type,
      id: prev.id + 1,
    }));
  };

  // Live workout timer
  useEffect(() => {
    if (!startedAt) return;

    const updateDuration = () => {
      setDuration(
        Math.max(0, Math.floor((Date.now() - startedAt.getTime()) / 1000)),
      );
    };

    updateDuration();

    const interval = setInterval(updateDuration, 1000);

    return () => clearInterval(interval);
  }, [startedAt]);

  // Fetch exercise library from Hygraph
  useEffect(() => {
    if (!showExerciseModal || exercisesLoaded) {
      return;
    }

    const controller = new AbortController();

    const fetchExercises = async () => {
      try {
        setLoadingExercises(true);
        setExerciseError(null);

        const data = await hygraphRequest<ExercisesResponse>(
          GET_EXERCISES,
          {},
          controller.signal,
        );

        if (!controller.signal.aborted) {
          setExercises(data.exercises ?? []);
          setLoadingExercises(false);
          setExercisesLoaded(true);
        }
      } catch (error) {
        if (controller.signal.aborted) return;

        console.error("Exercise fetch error:", error);

        setExerciseError("Unable to load exercises. Please try again.");
      } finally {
        if (!controller.signal.aborted) {
          setLoadingExercises(false);
        }
      }
    };

    fetchExercises();

    return () => controller.abort();
  }, [showExerciseModal, exercisesLoaded, retryCount]);

  // Calculate completed workout statistics
  const completedSets = workoutExercises.flatMap((item) =>
    item.sets.filter((set) => set.completed),
  );

  const totalSets = completedSets.length;

  const totalReps = completedSets.reduce(
    (total, set) => total + Number(set.reps),
    0,
  );

  const totalVolumeKg = completedSets.reduce(
    (total, set) => total + Number(set.weight) * Number(set.reps),
    0,
  );

  // Filter exercise library
  const filteredExercises = exercises.filter((exercise) => {
    const query = searchQuery.trim().toLowerCase();

    return (
      exercise.name.toLowerCase().includes(query) ||
      exercise.muscleGroup?.toLowerCase().includes(query) ||
      exercise.equipment?.toLowerCase().includes(query)
    );
  });

  // Start workout
  const handleStartWorkout = () => {
    if (startedAt || savingRef.current) return;

    setStartedAt(new Date());
    setDuration(0);

    showAlert("Workout started. Let's grind!", "SUCCESS");
  };

  // Open exercise selection modal
  const handleOpenExerciseModal = () => {
    if (savingRef.current) return;

    Keyboard.dismiss();
    setSearchQuery("");
    setShowExerciseModal(true);
  };

  // Close exercise selection modal
  const handleCloseExerciseModal = () => {
    Keyboard.dismiss();
    setShowExerciseModal(false);
    setSearchQuery("");
  };

  // Add exercise to workout
  const handleAddExercise = (exercise: Exercise) => {
    if (savingRef.current) return;

    const alreadyAdded = workoutExercises.some(
      (item) => item.exercise.id === exercise.id,
    );

    if (alreadyAdded) return;

    setWorkoutExercises((prev) => [
      ...prev,
      {
        exercise,
        sets: [createSet()],
      },
    ]);

    handleCloseExerciseModal();
  };

  // Remove exercise
  const handleRemoveExercise = (exerciseId: string) => {
    if (savingRef.current) return;

    Alert.alert(
      "Remove Exercise",
      "All recorded sets for this exercise will be removed.",
      [
        {
          text: "Cancel",
          style: "cancel",
        },
        {
          text: "Remove",
          style: "destructive",
          onPress: () => {
            if (savingRef.current) return;

            setWorkoutExercises((prev) =>
              prev.filter((item) => item.exercise.id !== exerciseId),
            );
          },
        },
      ],
    );
  };

  // Add new set
  const handleAddSet = (exerciseId: string) => {
    if (savingRef.current) return;

    setWorkoutExercises((prev) =>
      prev.map((item) => {
        if (item.exercise.id !== exerciseId) {
          return item;
        }

        const previousSet = item.sets[item.sets.length - 1];

        return {
          ...item,
          sets: [
            ...item.sets,
            {
              ...createSet(),
              weight: previousSet?.weight || "",
              reps: previousSet?.reps || "",
            },
          ],
        };
      }),
    );
  };

  // Update weight or repetitions
  const handleUpdateSet = (
    exerciseId: string,
    setId: string,
    field: "weight" | "reps",
    value: string,
  ) => {
    if (savingRef.current) return;

    const valid =
      field === "weight" ? /^\d*\.?\d*$/.test(value) : /^\d*$/.test(value);

    if (!valid) return;

    setWorkoutExercises((prev) =>
      prev.map((item) =>
        item.exercise.id === exerciseId
          ? {
              ...item,
              sets: item.sets.map((set) =>
                set.id === setId
                  ? {
                      ...set,
                      [field]: value,
                      completed: false,
                    }
                  : set,
              ),
            }
          : item,
      ),
    );
  };

  // Remove individual set
  const handleRemoveSet = (exerciseId: string, setId: string) => {
    if (savingRef.current) return;

    setWorkoutExercises((prev) =>
      prev.map((item) =>
        item.exercise.id === exerciseId
          ? {
              ...item,
              sets: item.sets.filter((set) => set.id !== setId),
            }
          : item,
      ),
    );
  };

  // Mark set as completed
  const handleCompleteSet = (exerciseId: string, setId: string) => {
    if (savingRef.current) return;

    if (!startedAt) {
      showAlert("Start your workout before completing a set.", "WARNING");

      return;
    }

    const selectedSet = workoutExercises
      .find((item) => item.exercise.id === exerciseId)
      ?.sets.find((set) => set.id === setId);

    if (!selectedSet) return;

    const weight = Number(selectedSet.weight);
    const reps = Number(selectedSet.reps);

    if (
      !selectedSet.completed &&
      (selectedSet.weight.trim() === "" ||
        !Number.isFinite(weight) ||
        weight < 0 ||
        !Number.isSafeInteger(reps) ||
        reps <= 0)
    ) {
      showAlert("Enter a valid weight and number of repetitions.", "WARNING");

      return;
    }

    Keyboard.dismiss();

    setWorkoutExercises((prev) =>
      prev.map((item) =>
        item.exercise.id === exerciseId
          ? {
              ...item,
              sets: item.sets.map((set) =>
                set.id === setId
                  ? {
                      ...set,
                      completed: !set.completed,
                    }
                  : set,
              ),
            }
          : item,
      ),
    );
  };

  // Reset workout after successful saving
  const resetWorkout = () => {
    setStartedAt(null);
    setDuration(0);
    setWorkoutName("");
    setWorkoutExercises([]);
    setNotes("");
    setSearchQuery("");
    setShowExerciseModal(false);
  };

  // Save completed workout directly to Hygraph
  const handleFinishWorkout = () => {
    if (savingRef.current) return;

    if (!user?.id) {
      showAlert("Please sign in to record your workout.", "ERROR");

      return;
    }

    if (!startedAt) {
      showAlert("You haven't started your workout yet.", "WARNING");

      return;
    }

    if (totalSets === 0) {
      showAlert("Complete at least one set before finishing.", "WARNING");

      return;
    }

    Keyboard.dismiss();

    Alert.alert(
      "Finish Workout?",
      `You completed ${totalSets} sets and ${totalReps} repetitions. Only completed sets will be saved.`,
      [
        {
          text: "Keep Training",
          style: "cancel",
        },
        {
          text: "Finish",
          onPress: async () => {
            if (savingRef.current) return;

            savingRef.current = true;
            setSavingWorkout(true);

            try {
              const completedAt = new Date();

              const workoutData: WorkoutPayload = {
                name: workoutName.trim() || "My Workout",

                clerkId: user.id,

                startedAt: startedAt.toISOString(),

                completedAt: completedAt.toISOString(),

                duration: Math.max(
                  0,
                  Math.floor(
                    (completedAt.getTime() - startedAt.getTime()) / 1000,
                  ),
                ),

                exercises: workoutExercises
                  .filter((item) => item.sets.some((set) => set.completed))
                  .map((item) => ({
                    exerciseId: item.exercise.id,

                    name: item.exercise.name,

                    slug: item.exercise.slug,

                    sets: item.sets
                      .filter((set) => set.completed)
                      .map((set) => ({
                        weight: Number(set.weight),

                        reps: Number(set.reps),

                        completed: true,
                      })),
                  })),

                totalSets,

                totalReps,

                totalVolumeKg: Number(totalVolumeKg.toFixed(2)),

                notes: notes.trim(),
              };

              // Direct Hygraph mutation
              const savedWorkout = await saveWorkout(workoutData);

              console.log("Workout saved:", savedWorkout.id);

              // Clear workout only after successful save
              resetWorkout();

              showAlert("Workout completed and saved successfully!", "SUCCESS");
            } catch (error) {
              console.error("Workout saving error:", error);

              // Preserve workout data on failure
              showAlert(
                error instanceof Error
                  ? error.message
                  : "Unable to save workout. Please try again.",
                "ERROR",
              );
            } finally {
              savingRef.current = false;
              setSavingWorkout(false);
            }
          },
        },
      ],
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* Screen Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.heading}>Track Workout</Text>

          <Text style={styles.subHeading}>Every rep counts.</Text>
        </View>

        <View style={styles.headerIcon}>
          <MaterialCommunityIcons
            name="weight-lifter"
            size={28}
            color="#166534"
          />
        </View>
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        pointerEvents={savingWorkout ? "none" : "auto"}
      >
        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.scrollContent}
        >
          {/* Workout Timer */}
          <View style={styles.timerCard}>
            <View style={styles.timerHeader}>
              <Text style={styles.timerLabel}>
                {savingWorkout
                  ? "SAVING WORKOUT"
                  : startedAt
                    ? "WORKOUT IN PROGRESS"
                    : "READY TO GRIND?"}
              </Text>

              <View
                style={[styles.statusDot, startedAt && styles.activeStatusDot]}
              />
            </View>

            <Text style={styles.timerText}>{formatDuration(duration)}</Text>

            <Text style={styles.timerSubHeading}>Elapsed time</Text>

            {!startedAt && (
              <TouchableOpacity
                style={styles.startButton}
                onPress={handleStartWorkout}
                activeOpacity={0.8}
                disabled={savingWorkout}
              >
                <Feather name="play" size={18} color="#166534" />

                <Text style={styles.startButtonText}>Start Workout</Text>
              </TouchableOpacity>
            )}

            <View style={styles.timerDivider} />

            {/* Live Statistics */}
            <View style={styles.statsContainer}>
              <View style={styles.statItem}>
                <Text style={styles.statValue}>{totalSets}</Text>

                <Text style={styles.statLabel}>Sets</Text>
              </View>

              <View style={styles.statDivider} />

              <View style={styles.statItem}>
                <Text style={styles.statValue}>{totalReps}</Text>

                <Text style={styles.statLabel}>Reps</Text>
              </View>

              <View style={styles.statDivider} />

              <View style={styles.statItem}>
                <Text
                  style={styles.statValue}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  {Number(totalVolumeKg.toFixed(1))}
                </Text>

                <Text style={styles.statLabel}>Volume (kg)</Text>
              </View>
            </View>
          </View>

          {/* Workout Name */}
          <View style={styles.section}>
            <Text style={styles.inputLabel}>Workout Name</Text>

            <View style={styles.inputContainer}>
              <Feather name="edit-3" size={18} color="#737373" />

              <TextInput
                style={styles.input}
                placeholder="e.g. Upper Body Workout"
                placeholderTextColor="#A3A3A3"
                value={workoutName}
                onChangeText={setWorkoutName}
                editable={!savingWorkout}
              />
            </View>
          </View>

          {/* Exercises Heading */}
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionHeading}>Exercises</Text>

            <Text style={styles.exerciseCount}>
              {workoutExercises.length}{" "}
              {workoutExercises.length === 1 ? "exercise" : "exercises"}
            </Text>
          </View>

          {/* Empty Exercise State */}
          {workoutExercises.length === 0 && (
            <View style={styles.emptyContainer}>
              <View style={styles.emptyIcon}>
                <MaterialCommunityIcons
                  name="dumbbell"
                  size={38}
                  color="#166534"
                />
              </View>

              <Text style={styles.emptyHeading}>Build your workout</Text>

              <Text style={styles.emptyDescription}>
                Add exercises and start recording your sets, reps and weights.
              </Text>
            </View>
          )}

          {/* Workout Exercises */}
          {workoutExercises.map((item) => (
            <View key={item.exercise.id} style={styles.exerciseCard}>
              {/* Exercise Header */}
              <View style={styles.exerciseHeader}>
                {item.exercise.thumbnail?.url ? (
                  <Image
                    source={{
                      uri: item.exercise.thumbnail.url,
                    }}
                    style={styles.exerciseThumbnail}
                    resizeMode="cover"
                  />
                ) : (
                  <View style={styles.thumbnailPlaceholder}>
                    <MaterialCommunityIcons
                      name="dumbbell"
                      size={26}
                      color="#166534"
                    />
                  </View>
                )}

                <View style={styles.exerciseInfo}>
                  <Text style={styles.exerciseName}>{item.exercise.name}</Text>

                  <Text style={styles.exerciseMetadata}>
                    {formatLabel(item.exercise.muscleGroup)}
                    {" · "}
                    {formatLabel(item.exercise.equipment)}
                  </Text>
                </View>

                <TouchableOpacity
                  hitSlop={10}
                  accessibilityLabel="Remove exercise"
                  disabled={savingWorkout}
                  onPress={() => handleRemoveExercise(item.exercise.id)}
                >
                  <Feather name="trash-2" size={18} color="#DC2626" />
                </TouchableOpacity>
              </View>

              {/* Set Table Header */}
              <View style={styles.tableHeader}>
                <Text style={styles.setNumberHeading}>SET</Text>

                <Text style={styles.columnHeading}>KG</Text>

                <Text style={styles.columnHeading}>REPS</Text>

                <Text style={styles.actionHeading}>DONE</Text>

                <View style={{ width: 24 }} />
              </View>

              {/* Individual Sets */}
              {item.sets.map((set, index) => (
                <View
                  key={set.id}
                  style={[
                    styles.setRow,
                    set.completed && styles.completedSetRow,
                  ]}
                >
                  <Text style={styles.setNumber}>{index + 1}</Text>

                  {/* Weight */}
                  <TextInput
                    style={styles.setInput}
                    placeholder="0"
                    placeholderTextColor="#A3A3A3"
                    keyboardType="decimal-pad"
                    value={set.weight}
                    maxLength={8}
                    editable={!savingWorkout}
                    onChangeText={(value) =>
                      handleUpdateSet(item.exercise.id, set.id, "weight", value)
                    }
                  />

                  {/* Repetitions */}
                  <TextInput
                    style={styles.setInput}
                    placeholder="0"
                    placeholderTextColor="#A3A3A3"
                    keyboardType="number-pad"
                    value={set.reps}
                    maxLength={5}
                    editable={!savingWorkout}
                    onChangeText={(value) =>
                      handleUpdateSet(item.exercise.id, set.id, "reps", value)
                    }
                  />

                  {/* Complete Set */}
                  <TouchableOpacity
                    style={[
                      styles.checkButton,
                      set.completed && styles.checkedButton,
                    ]}
                    disabled={savingWorkout}
                    accessibilityLabel={
                      set.completed ? "Mark set incomplete" : "Complete set"
                    }
                    onPress={() => handleCompleteSet(item.exercise.id, set.id)}
                  >
                    <Feather
                      name="check"
                      size={18}
                      color={set.completed ? "white" : "#A3A3A3"}
                    />
                  </TouchableOpacity>

                  {/* Remove Set */}
                  <TouchableOpacity
                    style={styles.removeSetButton}
                    accessibilityLabel="Remove set"
                    disabled={savingWorkout}
                    onPress={() => handleRemoveSet(item.exercise.id, set.id)}
                  >
                    <Feather name="x" size={17} color="#A3A3A3" />
                  </TouchableOpacity>
                </View>
              ))}

              {/* Add Set */}
              <TouchableOpacity
                style={styles.addSetButton}
                activeOpacity={0.8}
                disabled={savingWorkout}
                onPress={() => handleAddSet(item.exercise.id)}
              >
                <Feather name="plus" size={18} color="#166534" />

                <Text style={styles.addSetText}>Add Set</Text>
              </TouchableOpacity>
            </View>
          ))}

          {/* Add Exercise Button */}
          <TouchableOpacity
            style={styles.addExerciseButton}
            activeOpacity={0.8}
            disabled={savingWorkout}
            onPress={handleOpenExerciseModal}
          >
            <Feather name="plus-circle" size={22} color="#166534" />

            <Text style={styles.addExerciseText}>Add Exercise</Text>
          </TouchableOpacity>

          {/* Workout Notes */}
          <View style={styles.section}>
            <Text style={styles.inputLabel}>Workout Notes</Text>

            <TextInput
              style={styles.notesInput}
              placeholder="How was your workout today?"
              placeholderTextColor="#A3A3A3"
              multiline
              textAlignVertical="top"
              value={notes}
              onChangeText={setNotes}
              editable={!savingWorkout}
            />
          </View>
        </ScrollView>

        {/* Finish Workout Button */}
        {startedAt && (
          <View style={styles.footer}>
            <TouchableOpacity
              style={[
                styles.finishButton,
                savingWorkout && styles.disabledButton,
              ]}
              activeOpacity={0.8}
              onPress={handleFinishWorkout}
              disabled={savingWorkout}
            >
              {savingWorkout ? (
                <>
                  <ActivityIndicator size="small" color="white" />

                  <Text style={styles.finishButtonText}>Saving Workout...</Text>
                </>
              ) : (
                <>
                  <Feather name="check-circle" size={21} color="white" />

                  <Text style={styles.finishButtonText}>Finish Workout</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        )}
      </KeyboardAvoidingView>

      {/* Exercise Selection Modal */}
      <Modal
        visible={showExerciseModal}
        animationType="slide"
        transparent
        onRequestClose={handleCloseExerciseModal}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContainer, { paddingBottom: bottom + 16 }]}>
            <View style={styles.modalHandle} />

            {/* Modal Header */}
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalHeading}>Add Exercise</Text>

                <Text style={styles.subHeading}>
                  Choose from the exercise library.
                </Text>
              </View>

              <TouchableOpacity
                hitSlop={10}
                accessibilityLabel="Close exercise library"
                onPress={handleCloseExerciseModal}
              >
                <Feather name="x" size={24} color="#737373" />
              </TouchableOpacity>
            </View>

            {/* Exercise Search */}
            <View style={styles.inputContainer}>
              <Feather name="search" size={20} color="#737373" />

              <TextInput
                style={styles.input}
                placeholder="Search exercises..."
                placeholderTextColor="#A3A3A3"
                value={searchQuery}
                onChangeText={setSearchQuery}
                autoCorrect={false}
              />

              {searchQuery.length > 0 && (
                <TouchableOpacity onPress={() => setSearchQuery("")}>
                  <Feather name="x-circle" size={18} color="#737373" />
                </TouchableOpacity>
              )}
            </View>

            {/* Loading State */}
            {loadingExercises ? (
              <View style={styles.loadingContainer}>
                <ActivityIndicator size="large" color="#166534" />

                <Text style={styles.subHeading}>Loading exercises...</Text>
              </View>
            ) : exerciseError ? (
              /* Error State */
              <View style={styles.loadingContainer}>
                <Feather name="wifi-off" size={32} color="#737373" />

                <Text style={styles.emptyHeading}>
                  Unable to load exercises
                </Text>

                <Text style={styles.emptyDescription}>{exerciseError}</Text>

                <TouchableOpacity
                  style={styles.addSetButton}
                  onPress={() => setRetryCount((prev) => prev + 1)}
                >
                  <Feather name="refresh-cw" size={16} color="#166534" />

                  <Text style={styles.addSetText}>Try Again</Text>
                </TouchableOpacity>
              </View>
            ) : (
              /* Exercise Library */
              <ScrollView
                style={{ flex: 1 }}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
              >
                {filteredExercises.length === 0 && (
                  <View style={styles.loadingContainer}>
                    <Feather name="search" size={32} color="#737373" />

                    <Text style={styles.emptyHeading}>No exercises found</Text>

                    <Text style={styles.emptyDescription}>
                      Try searching for another exercise.
                    </Text>
                  </View>
                )}

                {filteredExercises.map((exercise) => {
                  const alreadyAdded = workoutExercises.some(
                    (item) => item.exercise.id === exercise.id,
                  );

                  return (
                    <TouchableOpacity
                      key={exercise.id}
                      style={[
                        styles.exerciseOption,
                        alreadyAdded && styles.selectedExerciseOption,
                      ]}
                      activeOpacity={0.7}
                      disabled={alreadyAdded || savingWorkout}
                      onPress={() => handleAddExercise(exercise)}
                    >
                      {exercise.thumbnail?.url ? (
                        <Image
                          source={{
                            uri: exercise.thumbnail.url,
                          }}
                          style={styles.exerciseThumbnail}
                          resizeMode="cover"
                        />
                      ) : (
                        <View style={styles.thumbnailPlaceholder}>
                          <MaterialCommunityIcons
                            name="dumbbell"
                            size={24}
                            color="#166534"
                          />
                        </View>
                      )}

                      <View style={styles.exerciseInfo}>
                        <Text style={styles.exerciseName}>{exercise.name}</Text>

                        <Text style={styles.exerciseMetadata}>
                          {formatLabel(exercise.muscleGroup)}
                          {" · "}
                          {formatLabel(exercise.equipment)}
                        </Text>
                      </View>

                      <Feather
                        name={alreadyAdded ? "check-circle" : "plus-circle"}
                        size={24}
                        color="#166534"
                      />
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>

      {/* Alert Notification */}
      <AlertBox
        key={alert.id}
        message={alert.message}
        type={alert.type}
        duration={3000}
        onDismiss={() =>
          setAlert((prev) =>
            prev.id === alert.id ? { ...prev, message: "" } : prev,
          )
        }
      />
    </SafeAreaView>
  );
};

export default TrackWorkout;

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },

  scrollContent: {
    paddingBottom: 20,
    gap: 16,
  },

  // Screen Header
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 20,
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

  // Timer Card
  timerCard: {
    backgroundColor: "#166534",
    borderRadius: 20,
    padding: 20,
  },

  timerHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },

  timerLabel: {
    color: "#DCFCE7",
    fontSize: 11,
    fontWeight: "600",
    letterSpacing: 1,
  },

  statusDot: {
    width: 9,
    height: 9,
    borderRadius: 10,
    backgroundColor: "#A3A3A3",
  },

  activeStatusDot: {
    backgroundColor: "#86EFAC",
  },

  timerText: {
    fontSize: 44,
    fontWeight: "700",
    color: "white",
    textAlign: "center",
    marginTop: 24,
    fontVariant: ["tabular-nums"],
  },

  timerSubHeading: {
    fontSize: 13,
    color: "#BBF7D0",
    textAlign: "center",
    marginTop: 4,
  },

  startButton: {
    backgroundColor: "white",
    borderRadius: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 13,
    gap: 8,
    marginTop: 20,
  },

  startButtonText: {
    color: "#166534",
    fontWeight: "700",
    fontSize: 14,
  },

  timerDivider: {
    height: 1,
    backgroundColor: "rgba(255,255,255,0.2)",
    marginVertical: 20,
  },

  statsContainer: {
    flexDirection: "row",
    alignItems: "center",
  },

  statItem: {
    flex: 1,
    alignItems: "center",
    gap: 5,
  },

  statValue: {
    color: "white",
    fontSize: 24,
    fontWeight: "700",
  },

  statLabel: {
    color: "#DCFCE7",
    fontSize: 11,
  },

  statDivider: {
    width: 1,
    height: 36,
    backgroundColor: "rgba(255,255,255,0.2)",
  },

  // General Sections
  section: {
    backgroundColor: "white",
    borderRadius: 14,
    padding: 16,
    gap: 10,
  },

  inputLabel: {
    fontSize: 14,
    fontWeight: "600",
    color: "#262626",
  },

  inputContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#F5F6F5",
    borderWidth: 1,
    borderColor: "#E5E5E5",
    borderRadius: 10,
    paddingHorizontal: 12,
    minHeight: 48,
  },

  input: {
    flex: 1,
    fontSize: 14,
    color: "#171717",
    paddingVertical: 12,
  },

  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },

  sectionHeading: {
    fontSize: 22,
    fontWeight: "700",
    color: "#171717",
  },

  exerciseCount: {
    fontSize: 12,
    color: "#737373",
  },

  // Empty State
  emptyContainer: {
    backgroundColor: "white",
    borderRadius: 16,
    padding: 24,
    alignItems: "center",
    gap: 10,
  },

  emptyIcon: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: "#F0FDF4",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },

  emptyHeading: {
    fontSize: 17,
    fontWeight: "700",
    color: "#262626",
  },

  emptyDescription: {
    fontSize: 13,
    lineHeight: 21,
    color: "#737373",
    textAlign: "center",
  },

  // Exercise Card
  exerciseCard: {
    backgroundColor: "white",
    borderRadius: 16,
    padding: 14,
  },

  exerciseHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 20,
  },

  exerciseThumbnail: {
    width: 52,
    height: 52,
    borderRadius: 10,
    backgroundColor: "#F0FDF4",
  },

  thumbnailPlaceholder: {
    width: 52,
    height: 52,
    borderRadius: 10,
    backgroundColor: "#F0FDF4",
    alignItems: "center",
    justifyContent: "center",
  },

  exerciseInfo: {
    flex: 1,
    gap: 4,
  },

  exerciseName: {
    fontSize: 15,
    fontWeight: "700",
    color: "#171717",
  },

  exerciseMetadata: {
    fontSize: 11,
    color: "#737373",
  },

  // Sets Table
  tableHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 10,
  },

  setNumberHeading: {
    width: 30,
    textAlign: "center",
    fontSize: 10,
    fontWeight: "600",
    color: "#737373",
  },

  columnHeading: {
    flex: 1,
    textAlign: "center",
    fontSize: 10,
    fontWeight: "600",
    color: "#737373",
  },

  actionHeading: {
    width: 36,
    textAlign: "center",
    fontSize: 10,
    fontWeight: "600",
    color: "#737373",
  },

  setRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },

  completedSetRow: {
    backgroundColor: "#F0FDF4",
  },

  setNumber: {
    width: 30,
    textAlign: "center",
    fontSize: 14,
    fontWeight: "600",
    color: "#404040",
  },

  setInput: {
    flex: 1,
    minWidth: 0,
    height: 40,
    backgroundColor: "#F5F6F5",
    borderWidth: 1,
    borderColor: "#E5E5E5",
    borderRadius: 8,
    textAlign: "center",
    fontSize: 14,
    fontWeight: "600",
    color: "#171717",
  },

  checkButton: {
    width: 36,
    height: 36,
    borderRadius: 8,
    backgroundColor: "#F5F6F5",
    alignItems: "center",
    justifyContent: "center",
  },

  checkedButton: {
    backgroundColor: "#166534",
  },

  removeSetButton: {
    width: 24,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
  },

  addSetButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "#F0FDF4",
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 9,
    marginTop: 10,
  },

  addSetText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#166534",
  },

  addExerciseButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#F0FDF4",
    borderWidth: 1,
    borderColor: "#BBF7D0",
    borderRadius: 12,
    minHeight: 54,
  },

  addExerciseText: {
    color: "#166534",
    fontSize: 15,
    fontWeight: "700",
  },

  // Workout Notes
  notesInput: {
    minHeight: 100,
    backgroundColor: "#F5F6F5",
    borderWidth: 1,
    borderColor: "#E5E5E5",
    borderRadius: 10,
    padding: 12,
    fontSize: 14,
    color: "#171717",
  },

  // Footer
  footer: {
    paddingTop: 12,
    paddingBottom: 8,
  },

  finishButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    backgroundColor: "#166534",
    borderRadius: 12,
    minHeight: 56,
  },

  finishButtonText: {
    fontSize: 16,
    fontWeight: "700",
    color: "white",
  },

  disabledButton: {
    opacity: 0.7,
  },

  // Exercise Selection Modal
  modalOverlay: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(0,0,0,0.5)",
  },

  modalContainer: {
    height: "85%",
    backgroundColor: "white",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 12,
    gap: 16,
  },

  modalHandle: {
    width: 36,
    height: 4,
    borderRadius: 99,
    backgroundColor: "#D4D4D4",
    alignSelf: "center",
  },

  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },

  modalHeading: {
    fontSize: 24,
    fontWeight: "700",
    color: "#166534",
  },

  exerciseOption: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: "#E5E5E5",
    borderRadius: 12,
    marginBottom: 10,
  },

  selectedExerciseOption: {
    backgroundColor: "#F0FDF4",
    borderColor: "#BBF7D0",
    opacity: 0.7,
  },

  loadingContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    padding: 20,
  },
});
