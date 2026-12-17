import SafeAreaView from "@/components/SafeAreaView";
import { hygraphRequest } from "@/services/hygraph";
import { Feather, MaterialCommunityIcons } from "@expo/vector-icons";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useVideoPlayer, VideoView } from "expo-video";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";
import RenderHTML from "react-native-render-html";

// ======================================================
// TYPES
// ======================================================

interface ExerciseAsset {
  url: string;
  mimeType: string | null;
}

interface Exercise {
  id: string;
  name: string;
  slug: string;
  description: string;
  muscleGroup: string | null;
  secondaryMuscle: string[];
  equipment: string | null;

  thumbnail: {
    url: string;
  } | null;

  demonstration: ExerciseAsset | null;

  instructions: {
    html: string;
  } | null;

  benefits: string | null;
}

interface ExerciseResponse {
  exercise: Exercise | null;
}

// ======================================================
// CONSTANTS
// ======================================================

const GREEN = "#166534";
const LIGHT_GREEN = "#F0FDF4";
const BACKGROUND = "#F5F6F5";
const BORDER = "#E5E5E5";

// ======================================================
// GRAPHQL QUERY
// ======================================================

const GET_EXERCISE_DETAILS = `
  query GetExerciseDetails($slug: String!) {
    exercise(
      where: { slug: $slug }
      stage: PUBLISHED
    ) {
      id
      name
      slug
      description
      muscleGroup
      secondaryMuscle
      equipment

      thumbnail {
        url
      }

      demonstration {
        url
        mimeType
      }

      instructions {
        html
      }

      benefits
    }
  }
`;

// ======================================================
// HELPER FUNCTIONS
// ======================================================

const formatLabel = (value: string | null) => {
  if (!value) return "Not specified";

  return value
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/\b\w/g, (char) => char.toUpperCase());
};

const isVideoAsset = (asset: ExerciseAsset) => {
  return (
    asset.mimeType?.startsWith("video/") ||
    /\.(mp4|mov|webm|m4v)(?:[?#]|$)/i.test(asset.url)
  );
};

const isImageAsset = (asset: ExerciseAsset) => {
  return (
    asset.mimeType?.startsWith("image/") ||
    /\.(jpg|jpeg|png|webp|gif)(?:[?#]|$)/i.test(asset.url)
  );
};

// ======================================================
// REUSABLE VIDEO PLAYER
// ======================================================

const ExerciseVideo = ({ url }: { url: string }) => {
  const player = useVideoPlayer(url, (player) => {
    player.loop = true;
  });

  return (
    <VideoView
      player={player}
      style={styles.video}
      nativeControls
      contentFit="contain"
      fullscreenOptions={{
        enable: true,
      }}
    />
  );
};

// ======================================================
// SECTION HEADING
// ======================================================

interface SectionHeadingProps {
  title: string;
  icon: keyof typeof Feather.glyphMap;
}

const SectionHeading = ({ title, icon }: SectionHeadingProps) => {
  return (
    <View style={styles.sectionHeader}>
      <View style={styles.sectionIcon}>
        <Feather name={icon} size={20} color={GREEN} />
      </View>

      <Text style={styles.sectionTitle}>{title}</Text>
    </View>
  );
};

// ======================================================
// WORKOUT DETAIL SCREEN
// ======================================================

const WorkoutDetail = () => {
  const router = useRouter();

  const { slug } = useLocalSearchParams<{
    slug: string;
  }>();

  const exerciseSlug = Array.isArray(slug) ? slug[0] : slug;

  const { width } = useWindowDimensions();

  // ====================================================
  // STATES
  // ====================================================

  const [exercise, setExercise] = useState<Exercise | null>(null);

  const [loading, setLoading] = useState(true);

  const [error, setError] = useState<string | null>(null);

  const [retryCount, setRetryCount] = useState(0);

  const [thumbnailError, setThumbnailError] = useState(false);

  // ====================================================
  // FETCH EXERCISE DETAILS
  // ====================================================

  useEffect(() => {
    if (!exerciseSlug) {
      setExercise(null);
      setError("Exercise identifier is missing.");
      setLoading(false);
      return;
    }

    const controller = new AbortController();

    const fetchExercise = async () => {
      try {
        setLoading(true);
        setError(null);
        setExercise(null);
        setThumbnailError(false);

        const data = await hygraphRequest<ExerciseResponse>(
          GET_EXERCISE_DETAILS,
          {
            slug: exerciseSlug,
          },
          controller.signal,
        );

        if (controller.signal.aborted) return;

        if (!data.exercise) {
          setError("Exercise not found.");
          return;
        }

        setExercise(data.exercise);
      } catch (error) {
        if (controller.signal.aborted) return;

        console.error("Exercise details error:", error);

        setError("Unable to load exercise details. Please try again.");
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    };

    fetchExercise();

    return () => controller.abort();
  }, [exerciseSlug, retryCount]);

  // ====================================================
  // FORMAT BENEFITS
  // ====================================================

  const benefits =
    exercise?.benefits
      ?.split(/\r?\n/)
      .map((benefit) => benefit.replace(/^\s*(?:[-•*]|\d+[.)])\s*/, "").trim())
      .filter(Boolean) ?? [];

  // ====================================================
  // BACK NAVIGATION
  // ====================================================

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/");
    }
  };

  // ====================================================
  // SCREEN UI
  // ====================================================

  return (
    <SafeAreaView style={styles.container}>
      <Stack.Screen
        options={{
          headerShown: false,
        }}
      />

      {/* ============================================ */}
      {/* HEADER                                       */}
      {/* ============================================ */}

      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          activeOpacity={0.7}
          onPress={handleBack}
          accessibilityLabel="Go back"
        >
          <Feather name="arrow-left" size={24} color="#171717" />
        </TouchableOpacity>

        <Text style={styles.headerTitle}>Exercise Details</Text>

        <View style={styles.headerPlaceholder} />
      </View>

      {/* ============================================ */}
      {/* LOADING STATE                                */}
      {/* ============================================ */}

      {loading ? (
        <View style={styles.stateContainer}>
          <ActivityIndicator size="large" color={GREEN} />

          <Text style={styles.stateDescription}>
            Loading exercise details...
          </Text>
        </View>
      ) : error || !exercise ? (
        // ============================================
        // ERROR STATE
        // ============================================

        <View style={styles.stateContainer}>
          <View style={styles.stateIcon}>
            <Feather name="alert-circle" size={38} color={GREEN} />
          </View>

          <Text style={styles.stateTitle}>Unable to load exercise</Text>

          <Text style={styles.stateDescription}>
            {error || "Exercise not found."}
          </Text>

          <TouchableOpacity
            style={styles.retryButton}
            activeOpacity={0.8}
            onPress={() => setRetryCount((prev) => prev + 1)}
          >
            <Feather name="refresh-cw" size={18} color="white" />

            <Text style={styles.buttonText}>Try Again</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
        >
          {/* ====================================== */}
          {/* EXERCISE THUMBNAIL                     */}
          {/* ====================================== */}

          <View style={styles.heroContainer}>
            {exercise.thumbnail?.url && !thumbnailError ? (
              <Image
                source={{
                  uri: exercise.thumbnail.url,
                }}
                style={styles.heroImage}
                resizeMode="cover"
                onError={() => setThumbnailError(true)}
                accessibilityLabel={exercise.name}
              />
            ) : (
              <View style={styles.heroPlaceholder}>
                <MaterialCommunityIcons
                  name="weight-lifter"
                  size={80}
                  color={GREEN}
                />

                <Text style={styles.placeholderText}>GRIND</Text>
              </View>
            )}

            {exercise.muscleGroup && (
              <View style={styles.heroBadge}>
                <MaterialCommunityIcons
                  name="dumbbell"
                  size={16}
                  color="white"
                />

                <Text style={styles.heroBadgeText}>
                  {formatLabel(exercise.muscleGroup)}
                </Text>
              </View>
            )}
          </View>

          {/* ====================================== */}
          {/* EXERCISE INTRODUCTION                  */}
          {/* ====================================== */}

          <View style={styles.introSection}>
            <View style={styles.tagsContainer}>
              {exercise.muscleGroup && (
                <View style={styles.primaryTag}>
                  <Text style={styles.primaryTagText}>
                    {formatLabel(exercise.muscleGroup)}
                  </Text>
                </View>
              )}

              {exercise.equipment && (
                <View style={styles.secondaryTag}>
                  <Text style={styles.secondaryTagText}>
                    {formatLabel(exercise.equipment)}
                  </Text>
                </View>
              )}
            </View>

            <Text style={styles.exerciseName}>{exercise.name}</Text>

            <Text style={styles.description}>{exercise.description}</Text>
          </View>

          {/* ====================================== */}
          {/* QUICK EXERCISE INFORMATION             */}
          {/* ====================================== */}

          <View style={styles.infoRow}>
            <View style={styles.infoCard}>
              <View style={styles.infoIcon}>
                <Feather name="target" size={23} color={GREEN} />
              </View>

              <Text style={styles.infoLabel}>Primary Muscle</Text>

              <Text style={styles.infoValue}>
                {formatLabel(exercise.muscleGroup)}
              </Text>
            </View>

            <View style={styles.infoCard}>
              <View style={styles.infoIcon}>
                <MaterialCommunityIcons
                  name="dumbbell"
                  size={25}
                  color={GREEN}
                />
              </View>

              <Text style={styles.infoLabel}>Equipment</Text>

              <Text style={styles.infoValue}>
                {formatLabel(exercise.equipment)}
              </Text>
            </View>
          </View>

          {/* ====================================== */}
          {/* MUSCLES WORKED                         */}
          {/* ====================================== */}

          <View style={styles.card}>
            <SectionHeading title="Muscles Worked" icon="activity" />

            <View style={styles.divider} />

            <Text style={styles.fieldLabel}>Primary Muscle</Text>

            <View style={styles.muscleTags}>
              <View style={styles.primaryMuscle}>
                <View style={styles.primaryDot} />

                <Text style={styles.primaryMuscleText}>
                  {formatLabel(exercise.muscleGroup)}
                </Text>
              </View>
            </View>

            <Text style={styles.fieldLabel}>Secondary Muscles</Text>

            {exercise.secondaryMuscle?.length > 0 ? (
              <View style={styles.muscleTags}>
                {exercise.secondaryMuscle.map((muscle) => (
                  <View key={muscle} style={styles.secondaryMuscle}>
                    <View style={styles.secondaryDot} />

                    <Text style={styles.secondaryMuscleText}>
                      {formatLabel(muscle)}
                    </Text>
                  </View>
                ))}
              </View>
            ) : (
              <Text style={styles.mutedText}>
                No secondary muscles specified.
              </Text>
            )}
          </View>

          {/* ====================================== */}
          {/* EXERCISE DEMONSTRATION                 */}
          {/* ====================================== */}

          {exercise.demonstration?.url && (
            <View style={styles.card}>
              <SectionHeading title="Demonstration" icon="play-circle" />

              <Text style={styles.sectionDescription}>
                Learn the correct movement and exercise technique.
              </Text>

              {isVideoAsset(exercise.demonstration) ? (
                <ExerciseVideo
                  key={exercise.demonstration.url}
                  url={exercise.demonstration.url}
                />
              ) : isImageAsset(exercise.demonstration) ? (
                <Image
                  source={{
                    uri: exercise.demonstration.url,
                  }}
                  style={styles.demonstrationImage}
                  resizeMode="contain"
                />
              ) : (
                <Text style={styles.mutedText}>
                  This demonstration format is not supported.
                </Text>
              )}
            </View>
          )}

          {/* ====================================== */}
          {/* EXERCISE INSTRUCTIONS                  */}
          {/* ====================================== */}

          <View style={styles.card}>
            <SectionHeading title="How to Perform" icon="list" />

            <View style={styles.divider} />

            {exercise.instructions?.html ? (
              <RenderHTML
                contentWidth={Math.max(100, width - 80)}
                source={{
                  html: exercise.instructions.html,
                }}
                baseStyle={{
                  color: "#404040",
                  fontSize: 14,
                  lineHeight: 23,
                }}
                tagsStyles={{
                  p: {
                    marginTop: 0,
                    marginBottom: 12,
                  },
                  ol: {
                    paddingLeft: 22,
                    marginVertical: 8,
                  },
                  ul: {
                    paddingLeft: 22,
                    marginVertical: 8,
                  },
                  li: {
                    marginBottom: 10,
                  },
                  strong: {
                    color: "#171717",
                    fontWeight: "700",
                  },
                  h2: {
                    color: GREEN,
                    fontSize: 18,
                  },
                  h3: {
                    color: GREEN,
                    fontSize: 16,
                  },
                }}
              />
            ) : (
              <Text style={styles.mutedText}>
                Instructions are not available for this exercise yet.
              </Text>
            )}
          </View>

          {/* ====================================== */}
          {/* EXERCISE BENEFITS                      */}
          {/* ====================================== */}

          {benefits.length > 0 && (
            <View style={styles.card}>
              <SectionHeading title="Benefits" icon="zap" />

              <View style={styles.divider} />

              <View style={styles.benefitsContainer}>
                {benefits.map((benefit, index) => (
                  <View key={`${index}-${benefit}`} style={styles.benefitRow}>
                    <View style={styles.benefitIcon}>
                      <Feather name="check" size={15} color={GREEN} />
                    </View>

                    <Text style={styles.benefitText}>{benefit}</Text>
                  </View>
                ))}
              </View>
            </View>
          )}

          {/* ====================================== */}
          {/* TRAINING REMINDER                      */}
          {/* ====================================== */}

          <View style={styles.tipCard}>
            <View style={styles.tipIcon}>
              <MaterialCommunityIcons
                name="shield-check-outline"
                size={27}
                color={GREEN}
              />
            </View>

            <View style={styles.tipContent}>
              <Text style={styles.tipTitle}>Train Smart</Text>

              <Text style={styles.tipDescription}>
                Focus on proper form, controlled movements and an appropriate
                weight. Progress gradually and prioritize recovery.
              </Text>
            </View>
          </View>

          {/* ====================================== */}
          {/* FOOTER                                 */}
          {/* ====================================== */}

          <View style={styles.footer}>
            <Text style={styles.footerBrand}>GRIND</Text>

            <Text style={styles.footerText}>Every rep counts.</Text>
          </View>
        </ScrollView>
      )}
    </SafeAreaView>
  );
};

export default WorkoutDetail;

// ======================================================
// STYLES
// ======================================================

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },

  // Header

  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 20,
    paddingTop: 8,
  },

  backButton: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: "white",
    borderWidth: 1,
    borderColor: BORDER,
    alignItems: "center",
    justifyContent: "center",
  },

  headerTitle: {
    flex: 1,
    fontSize: 17,
    fontWeight: "700",
    color: "#171717",
    textAlign: "center",
  },

  headerPlaceholder: {
    width: 44,
  },

  scrollContent: {
    gap: 16,
    paddingBottom: 32,
  },

  // Hero Image

  heroContainer: {
    width: "100%",
    height: 240,
    borderRadius: 18,
    backgroundColor: LIGHT_GREEN,
    overflow: "hidden",
  },

  heroImage: {
    width: "100%",
    height: "100%",
  },

  heroPlaceholder: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },

  placeholderText: {
    fontSize: 22,
    fontWeight: "900",
    letterSpacing: 5,
    color: GREEN,
  },

  heroBadge: {
    position: "absolute",
    bottom: 14,
    left: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    backgroundColor: GREEN,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },

  heroBadgeText: {
    fontSize: 12,
    fontWeight: "600",
    color: "white",
  },

  // Introduction

  introSection: {
    gap: 12,
    paddingVertical: 4,
  },

  tagsContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },

  primaryTag: {
    backgroundColor: "#DCFCE7",
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 7,
  },

  primaryTagText: {
    fontSize: 11,
    fontWeight: "700",
    color: GREEN,
    textTransform: "uppercase",
  },

  secondaryTag: {
    backgroundColor: "#E5E7EB",
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 7,
  },

  secondaryTagText: {
    fontSize: 11,
    fontWeight: "600",
    color: "#525252",
    textTransform: "uppercase",
  },

  exerciseName: {
    fontSize: 30,
    fontWeight: "800",
    color: "#171717",
    lineHeight: 37,
    letterSpacing: -0.5,
  },

  description: {
    fontSize: 14,
    lineHeight: 23,
    color: "#737373",
  },

  // Quick Information

  infoRow: {
    flexDirection: "row",
    gap: 12,
  },

  infoCard: {
    flex: 1,
    minWidth: 0,
    padding: 15,
    borderRadius: 14,
    backgroundColor: "white",
    borderWidth: 1,
    borderColor: BORDER,
    gap: 8,
  },

  infoIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: LIGHT_GREEN,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },

  infoLabel: {
    fontSize: 11,
    color: "#737373",
  },

  infoValue: {
    fontSize: 17,
    fontWeight: "700",
    color: "#171717",
  },

  // Common Card

  card: {
    backgroundColor: "white",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 16,
    gap: 14,
  },

  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },

  sectionIcon: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: LIGHT_GREEN,
    alignItems: "center",
    justifyContent: "center",
  },

  sectionTitle: {
    flex: 1,
    fontSize: 18,
    fontWeight: "700",
    color: "#171717",
  },

  sectionDescription: {
    fontSize: 12,
    lineHeight: 19,
    color: "#737373",
  },

  divider: {
    height: 1,
    backgroundColor: BORDER,
  },

  fieldLabel: {
    fontSize: 12,
    fontWeight: "600",
    color: "#737373",
  },

  mutedText: {
    fontSize: 13,
    color: "#A3A3A3",
    lineHeight: 20,
  },

  // Muscle Tags

  muscleTags: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },

  primaryMuscle: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#DCFCE7",
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 8,
  },

  primaryDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: GREEN,
  },

  primaryMuscleText: {
    fontSize: 13,
    fontWeight: "600",
    color: GREEN,
  },

  secondaryMuscle: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    backgroundColor: BACKGROUND,
    borderWidth: 1,
    borderColor: BORDER,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 8,
  },

  secondaryDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: "#A3A3A3",
  },

  secondaryMuscleText: {
    fontSize: 12,
    fontWeight: "500",
    color: "#525252",
  },

  // Demonstration

  video: {
    width: "100%",
    aspectRatio: 16 / 9,
    borderRadius: 12,
    backgroundColor: "#171717",
    overflow: "hidden",
  },

  demonstrationImage: {
    width: "100%",
    height: 230,
    borderRadius: 12,
    backgroundColor: BACKGROUND,
  },

  // Benefits

  benefitsContainer: {
    gap: 15,
  },

  benefitRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
  },

  benefitIcon: {
    width: 25,
    height: 25,
    borderRadius: 13,
    backgroundColor: "#DCFCE7",
    alignItems: "center",
    justifyContent: "center",
  },

  benefitText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 22,
    color: "#404040",
  },

  // Training Tip

  tipCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    backgroundColor: LIGHT_GREEN,
    borderWidth: 1,
    borderColor: "#BBF7D0",
    padding: 16,
    borderRadius: 14,
  },

  tipIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: "#DCFCE7",
    alignItems: "center",
    justifyContent: "center",
  },

  tipContent: {
    flex: 1,
    gap: 6,
  },

  tipTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: GREEN,
  },

  tipDescription: {
    fontSize: 12,
    lineHeight: 20,
    color: "#525252",
  },

  // Loading and Error States

  stateContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 15,
    paddingHorizontal: 24,
  },

  stateIcon: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: LIGHT_GREEN,
    alignItems: "center",
    justifyContent: "center",
  },

  stateTitle: {
    fontSize: 19,
    fontWeight: "700",
    color: "#171717",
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
    gap: 9,
    backgroundColor: GREEN,
    paddingHorizontal: 22,
    paddingVertical: 13,
    borderRadius: 10,
    marginTop: 5,
  },

  buttonText: {
    fontSize: 14,
    fontWeight: "600",
    color: "white",
  },

  // Footer

  footer: {
    alignItems: "center",
    gap: 6,
    paddingVertical: 18,
  },

  footerBrand: {
    fontSize: 24,
    fontWeight: "900",
    letterSpacing: 5,
    color: GREEN,
  },

  footerText: {
    fontSize: 12,
    color: "#A3A3A3",
  },
});
