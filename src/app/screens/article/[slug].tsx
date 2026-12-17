import SafeAreaView from "@/components/SafeAreaView";
import { hygraphRequest } from "@/services/hygraph";
import { Feather, MaterialCommunityIcons } from "@expo/vector-icons";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  ScrollView,
  Share,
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

interface RelatedExercise {
  id: string;
  name: string;
  slug: string;
  muscleGroup: string | null;
  equipment: string | null;

  thumbnail: {
    url: string;
  } | null;
}

interface Article {
  id: string;
  title: string;
  slug: string;
  summary: string;
  author: string | null;
  readingTime: number | null;
  publishedAt: string | null;

  coverImage: {
    url: string;
  } | null;

  content: {
    html: string;
  } | null;

  exercise: RelatedExercise[];
}

interface ArticleResponse {
  article: Article | null;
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

const GET_ARTICLE_DETAILS = `
  query GetArticleDetails($slug: String!) {
    article(
      where: { slug: $slug }
      stage: PUBLISHED
    ) {
      id
      title
      slug
      summary
      author
      readingTime
      publishedAt

      coverImage {
        url
      }

      content {
        html
      }

      exercise {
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

const formatDate = (value: string | null) => {
  if (!value) return null;

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return null;
  }

  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
};

const getInitials = (name: string) => {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word.charAt(0).toUpperCase())
    .join("");
};

// ======================================================
// HTML CONTENT STYLES
// ======================================================

const htmlBaseStyle = {
  fontSize: 15,
  lineHeight: 26,
  color: "#404040",
};

const htmlTagsStyles = {
  body: {
    color: "#404040",
  },

  h1: {
    fontSize: 25,
    lineHeight: 33,
    color: "#171717",
    fontWeight: "800" as const,
    marginTop: 24,
    marginBottom: 14,
  },

  h2: {
    fontSize: 22,
    lineHeight: 30,
    color: GREEN,
    fontWeight: "700" as const,
    marginTop: 22,
    marginBottom: 12,
  },

  h3: {
    fontSize: 19,
    lineHeight: 27,
    color: "#171717",
    fontWeight: "700" as const,
    marginTop: 18,
    marginBottom: 10,
  },

  h4: {
    fontSize: 17,
    lineHeight: 25,
    color: "#171717",
    fontWeight: "600" as const,
    marginTop: 16,
    marginBottom: 10,
  },

  p: {
    fontSize: 15,
    lineHeight: 26,
    marginTop: 0,
    marginBottom: 16,
  },

  strong: {
    fontWeight: "700" as const,
    color: "#171717",
  },

  em: {
    fontStyle: "italic" as const,
  },

  ul: {
    paddingLeft: 22,
    marginTop: 8,
    marginBottom: 16,
  },

  ol: {
    paddingLeft: 22,
    marginTop: 8,
    marginBottom: 16,
  },

  li: {
    fontSize: 15,
    lineHeight: 25,
    marginBottom: 9,
  },

  blockquote: {
    backgroundColor: LIGHT_GREEN,
    borderLeftWidth: 4,
    borderLeftColor: GREEN,
    paddingHorizontal: 16,
    paddingVertical: 12,
    marginLeft: 0,
    marginRight: 0,
    marginVertical: 18,
    color: GREEN,
  },

  a: {
    color: GREEN,
    textDecorationLine: "underline" as const,
  },

  img: {
    borderRadius: 12,
    marginVertical: 14,
  },

  hr: {
    backgroundColor: BORDER,
    height: 1,
    marginVertical: 24,
  },
};

// ======================================================
// RELATED EXERCISE CARD
// ======================================================

interface ExerciseCardProps {
  exercise: RelatedExercise;
  onPress: () => void;
}

const ExerciseCard = ({ exercise, onPress }: ExerciseCardProps) => {
  const [imageError, setImageError] = useState(false);

  return (
    <TouchableOpacity
      style={styles.exerciseCard}
      activeOpacity={0.75}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`View ${exercise.name}`}
    >
      {/* Exercise Thumbnail */}

      <View style={styles.exerciseImageContainer}>
        {exercise.thumbnail?.url && !imageError ? (
          <Image
            source={{
              uri: exercise.thumbnail.url,
            }}
            style={styles.exerciseImage}
            resizeMode="cover"
            onError={() => setImageError(true)}
          />
        ) : (
          <MaterialCommunityIcons name="dumbbell" size={32} color={GREEN} />
        )}
      </View>

      {/* Exercise Information */}

      <View style={styles.exerciseInfo}>
        <Text style={styles.exerciseName} numberOfLines={2}>
          {exercise.name}
        </Text>

        <Text style={styles.exerciseMeta} numberOfLines={2}>
          {[
            exercise.muscleGroup ? formatLabel(exercise.muscleGroup) : null,

            exercise.equipment ? formatLabel(exercise.equipment) : null,
          ]
            .filter(Boolean)
            .join(" · ") || "Exercise"}
        </Text>

        <View style={styles.exerciseLink}>
          <Text style={styles.exerciseLinkText}>View Exercise</Text>

          <Feather name="arrow-up-right" size={13} color={GREEN} />
        </View>
      </View>

      <Feather name="chevron-right" size={21} color={GREEN} />
    </TouchableOpacity>
  );
};

// ======================================================
// ARTICLE DETAIL SCREEN
// ======================================================

const ArticleDetail = () => {
  const router = useRouter();

  const { slug } = useLocalSearchParams<{
    slug: string;
  }>();

  const articleSlug = Array.isArray(slug) ? slug[0] : slug;

  const { width } = useWindowDimensions();

  // ====================================================
  // STATES
  // ====================================================

  const [article, setArticle] = useState<Article | null>(null);

  const [loading, setLoading] = useState(true);

  const [error, setError] = useState<string | null>(null);

  const [retryCount, setRetryCount] = useState(0);

  const [coverImageError, setCoverImageError] = useState(false);

  const [contentWidth, setContentWidth] = useState(Math.max(100, width - 64));

  // ====================================================
  // FETCH ARTICLE
  // ====================================================

  useEffect(() => {
    if (!articleSlug) {
      setArticle(null);
      setError("Article identifier is missing.");
      setLoading(false);
      return;
    }

    const controller = new AbortController();

    const fetchArticle = async () => {
      try {
        setLoading(true);
        setError(null);
        setArticle(null);
        setCoverImageError(false);

        const data = await hygraphRequest<ArticleResponse>(
          GET_ARTICLE_DETAILS,
          {
            slug: articleSlug,
          },
          controller.signal,
        );

        if (controller.signal.aborted) return;

        if (!data.article) {
          setError("Article not found.");
          return;
        }

        setArticle(data.article);
      } catch (error) {
        if (controller.signal.aborted) return;

        console.error("Article details error:", error);

        setError("Unable to load this article. Please try again.");
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    };

    fetchArticle();

    return () => controller.abort();
  }, [articleSlug, retryCount]);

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
  // SHARE ARTICLE
  // ====================================================

  const handleShare = async () => {
    if (!article) return;

    try {
      await Share.share({
        title: article.title,

        message: [article.title, article.summary, "Read more on GRIND."]
          .filter(Boolean)
          .join("\n\n"),
      });
    } catch (error) {
      console.error("Article sharing error:", error);

      Alert.alert("Sharing failed", "Unable to share this article.");
    }
  };

  // ====================================================
  // EXERCISE NAVIGATION
  // ====================================================

  const handleExercisePress = (exercise: RelatedExercise) => {
    router.push({
      pathname: "/screens/workout/[slug]",
      params: {
        slug: exercise.slug,
      },
    });
  };

  // ====================================================
  // DERIVED VALUES
  // ====================================================

  const author = article?.author?.trim() || "GRIND Editorial";

  const publishedDate = formatDate(article?.publishedAt ?? null);

  const relatedExercises = article?.exercise ?? [];

  // ====================================================
  // MAIN SCREEN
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
          style={styles.headerButton}
          activeOpacity={0.7}
          onPress={handleBack}
          accessibilityLabel="Go back"
        >
          <Feather name="arrow-left" size={24} color="#171717" />
        </TouchableOpacity>

        <Text style={styles.headerTitle}>Article</Text>

        <TouchableOpacity
          style={[styles.headerButton, !article && styles.disabledButton]}
          activeOpacity={0.7}
          onPress={handleShare}
          disabled={!article}
          accessibilityLabel="Share article"
        >
          <Feather name="share-2" size={21} color={GREEN} />
        </TouchableOpacity>
      </View>

      {/* ============================================ */}
      {/* LOADING STATE                                */}
      {/* ============================================ */}

      {loading ? (
        <View style={styles.stateContainer}>
          <ActivityIndicator size="large" color={GREEN} />

          <Text style={styles.stateDescription}>Loading article...</Text>
        </View>
      ) : error || !article ? (
        // ============================================
        // ERROR STATE
        // ============================================

        <View style={styles.stateContainer}>
          <View style={styles.stateIcon}>
            <Feather name="book-open" size={38} color={GREEN} />
          </View>

          <Text style={styles.stateTitle}>Unable to load article</Text>

          <Text style={styles.stateDescription}>
            {error || "Article not found."}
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
          {/* ARTICLE COVER IMAGE                    */}
          {/* ====================================== */}

          <View style={styles.heroContainer}>
            {article.coverImage?.url && !coverImageError ? (
              <Image
                source={{
                  uri: article.coverImage.url,
                }}
                style={styles.heroImage}
                resizeMode="cover"
                onError={() => setCoverImageError(true)}
                accessibilityLabel={article.title}
              />
            ) : (
              <View style={styles.heroPlaceholder}>
                <MaterialCommunityIcons
                  name="book-open-page-variant-outline"
                  size={72}
                  color={GREEN}
                />

                <Text style={styles.placeholderText}>GRIND JOURNAL</Text>
              </View>
            )}

            {article.readingTime != null && article.readingTime > 0 && (
              <View style={styles.readingBadge}>
                <Feather name="clock" size={15} color="white" />

                <Text style={styles.readingBadgeText}>
                  {article.readingTime} min read
                </Text>
              </View>
            )}
          </View>

          {/* ====================================== */}
          {/* ARTICLE INTRODUCTION                   */}
          {/* ====================================== */}

          <View style={styles.introSection}>
            <View style={styles.journalBadge}>
              <Feather name="book-open" size={13} color={GREEN} />

              <Text style={styles.journalBadgeText}>GRIND JOURNAL</Text>
            </View>

            <Text style={styles.articleTitle}>{article.title}</Text>

            {!!article.summary && (
              <Text style={styles.articleSummary}>{article.summary}</Text>
            )}
          </View>

          {/* ====================================== */}
          {/* AUTHOR AND ARTICLE METADATA            */}
          {/* ====================================== */}

          <View style={styles.authorContainer}>
            <View style={styles.authorAvatar}>
              <Text style={styles.authorInitials}>{getInitials(author)}</Text>
            </View>

            <View style={styles.authorInfo}>
              <Text style={styles.authorName}>{author}</Text>

              {publishedDate && (
                <Text style={styles.publishedDate}>{publishedDate}</Text>
              )}
            </View>

            {article.readingTime != null && article.readingTime > 0 && (
              <View style={styles.readingTime}>
                <Feather name="clock" size={16} color="#737373" />

                <Text style={styles.readingTimeText}>
                  {article.readingTime} min
                </Text>
              </View>
            )}
          </View>

          <View style={styles.divider} />

          {/* ====================================== */}
          {/* ARTICLE RICH TEXT CONTENT              */}
          {/* ====================================== */}

          <View style={styles.contentCard}>
            <View
              onLayout={(event) => {
                const measuredWidth = event.nativeEvent.layout.width;

                if (measuredWidth > 0) {
                  setContentWidth(measuredWidth);
                }
              }}
            >
              {article.content?.html?.trim() ? (
                <RenderHTML
                  contentWidth={contentWidth}
                  source={{
                    html: article.content.html,
                  }}
                  baseStyle={htmlBaseStyle}
                  tagsStyles={htmlTagsStyles}
                  enableExperimentalMarginCollapsing
                />
              ) : (
                <View style={styles.emptyContent}>
                  <Feather name="file-text" size={32} color="#A3A3A3" />

                  <Text style={styles.emptyContentText}>
                    Article content is not available yet.
                  </Text>
                </View>
              )}
            </View>
          </View>

          {/* ====================================== */}
          {/* RELATED EXERCISES                      */}
          {/* ====================================== */}

          {relatedExercises.length > 0 && (
            <View style={styles.relatedSection}>
              <View style={styles.sectionHeader}>
                <View style={styles.sectionIcon}>
                  <MaterialCommunityIcons
                    name="dumbbell"
                    size={24}
                    color={GREEN}
                  />
                </View>

                <View style={styles.sectionTitleBox}>
                  <Text style={styles.sectionTitle}>Related Exercises</Text>

                  <Text style={styles.sectionSubTitle}>
                    Put your knowledge into practice.
                  </Text>
                </View>

                <View style={styles.countBadge}>
                  <Text style={styles.countText}>
                    {relatedExercises.length}
                  </Text>
                </View>
              </View>

              <View style={styles.exerciseList}>
                {relatedExercises.map((exercise) => (
                  <ExerciseCard
                    key={exercise.id}
                    exercise={exercise}
                    onPress={() => handleExercisePress(exercise)}
                  />
                ))}
              </View>
            </View>
          )}

          {/* ====================================== */}
          {/* SHARE ARTICLE CARD                     */}
          {/* ====================================== */}

          <View style={styles.shareCard}>
            <View style={styles.shareIcon}>
              <Feather name="share-2" size={25} color={GREEN} />
            </View>

            <Text style={styles.shareTitle}>Found this helpful?</Text>

            <Text style={styles.shareDescription}>
              Share this article with your workout partner and grow stronger
              together.
            </Text>

            <TouchableOpacity
              style={styles.shareButton}
              activeOpacity={0.8}
              onPress={handleShare}
            >
              <Feather name="share" size={18} color="white" />

              <Text style={styles.buttonText}>Share Article</Text>
            </TouchableOpacity>
          </View>

          {/* ====================================== */}
          {/* FOOTER                                 */}
          {/* ====================================== */}

          <View style={styles.footer}>
            <Text style={styles.footerBrand}>GRIND</Text>

            <Text style={styles.footerText}>Learn. Train. Grow.</Text>
          </View>
        </ScrollView>
      )}
    </SafeAreaView>
  );
};

export default ArticleDetail;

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
    paddingTop: 8,
    marginBottom: 20,
  },

  headerButton: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: "white",
    borderWidth: 1,
    borderColor: BORDER,
    alignItems: "center",
    justifyContent: "center",
  },

  disabledButton: {
    opacity: 0.4,
  },

  headerTitle: {
    flex: 1,
    textAlign: "center",
    fontSize: 18,
    fontWeight: "700",
    color: "#171717",
  },

  scrollContent: {
    gap: 18,
    paddingBottom: 32,
  },

  // Cover Image

  heroContainer: {
    width: "100%",
    aspectRatio: 16 / 10,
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
    gap: 16,
  },

  placeholderText: {
    fontSize: 15,
    fontWeight: "800",
    letterSpacing: 3,
    color: GREEN,
  },

  readingBadge: {
    position: "absolute",
    right: 14,
    bottom: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 8,
    backgroundColor: "rgba(0,0,0,0.7)",
  },

  readingBadgeText: {
    fontSize: 12,
    fontWeight: "600",
    color: "white",
  },

  // Introduction

  introSection: {
    gap: 14,
  },

  journalBadge: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    backgroundColor: "#DCFCE7",
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 7,
  },

  journalBadgeText: {
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1,
    color: GREEN,
  },

  articleTitle: {
    fontSize: 30,
    lineHeight: 39,
    fontWeight: "800",
    letterSpacing: -0.6,
    color: "#171717",
  },

  articleSummary: {
    fontSize: 15,
    lineHeight: 25,
    color: "#737373",
  },

  // Author Information

  authorContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 4,
  },

  authorAvatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: GREEN,
    alignItems: "center",
    justifyContent: "center",
  },

  authorInitials: {
    fontSize: 17,
    fontWeight: "700",
    color: "white",
  },

  authorInfo: {
    flex: 1,
    gap: 5,
  },

  authorName: {
    fontSize: 14,
    fontWeight: "700",
    color: "#262626",
  },

  publishedDate: {
    fontSize: 12,
    color: "#737373",
  },

  readingTime: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },

  readingTimeText: {
    fontSize: 12,
    color: "#737373",
  },

  divider: {
    height: 1,
    backgroundColor: BORDER,
  },

  // Article Content

  contentCard: {
    backgroundColor: "white",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 16,
  },

  emptyContent: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 32,
    gap: 12,
  },

  emptyContentText: {
    fontSize: 13,
    lineHeight: 21,
    textAlign: "center",
    color: "#737373",
  },

  // Related Exercises

  relatedSection: {
    gap: 16,
    marginTop: 6,
  },

  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
  },

  sectionIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: "#DCFCE7",
    alignItems: "center",
    justifyContent: "center",
  },

  sectionTitleBox: {
    flex: 1,
    gap: 4,
  },

  sectionTitle: {
    fontSize: 19,
    fontWeight: "700",
    color: "#171717",
  },

  sectionSubTitle: {
    fontSize: 11,
    color: "#737373",
  },

  countBadge: {
    minWidth: 30,
    height: 30,
    paddingHorizontal: 8,
    borderRadius: 8,
    backgroundColor: "#DCFCE7",
    alignItems: "center",
    justifyContent: "center",
  },

  countText: {
    fontSize: 13,
    fontWeight: "700",
    color: GREEN,
  },

  exerciseList: {
    gap: 12,
  },

  exerciseCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 13,
    padding: 10,
    backgroundColor: "white",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: BORDER,
  },

  exerciseImageContainer: {
    width: 84,
    height: 84,
    borderRadius: 10,
    overflow: "hidden",
    backgroundColor: LIGHT_GREEN,
    alignItems: "center",
    justifyContent: "center",
  },

  exerciseImage: {
    width: "100%",
    height: "100%",
  },

  exerciseInfo: {
    flex: 1,
    minWidth: 0,
    gap: 6,
  },

  exerciseName: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "700",
    color: "#171717",
  },

  exerciseMeta: {
    fontSize: 11,
    lineHeight: 16,
    color: "#737373",
  },

  exerciseLink: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 2,
  },

  exerciseLinkText: {
    fontSize: 11,
    fontWeight: "600",
    color: GREEN,
  },

  // Share Card

  shareCard: {
    alignItems: "center",
    backgroundColor: LIGHT_GREEN,
    borderWidth: 1,
    borderColor: "#BBF7D0",
    borderRadius: 16,
    padding: 22,
    gap: 12,
    marginTop: 6,
  },

  shareIcon: {
    width: 54,
    height: 54,
    borderRadius: 16,
    backgroundColor: "#DCFCE7",
    alignItems: "center",
    justifyContent: "center",
  },

  shareTitle: {
    fontSize: 19,
    fontWeight: "700",
    color: GREEN,
  },

  shareDescription: {
    fontSize: 13,
    lineHeight: 21,
    color: "#525252",
    textAlign: "center",
  },

  shareButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 9,
    backgroundColor: GREEN,
    paddingHorizontal: 22,
    paddingVertical: 13,
    borderRadius: 10,
    marginTop: 4,
  },

  buttonText: {
    fontSize: 14,
    fontWeight: "600",
    color: "white",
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

  // Footer

  footer: {
    alignItems: "center",
    gap: 7,
    paddingVertical: 20,
  },

  footerBrand: {
    fontSize: 25,
    fontWeight: "900",
    letterSpacing: 5,
    color: GREEN,
  },

  footerText: {
    fontSize: 12,
    color: "#A3A3A3",
  },
});
