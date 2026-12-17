import { hygraphRequest } from "@/services/hygraph";
import { Feather, MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

export interface Article {
  id: string;
  title: string;
  slug: string;
  summary: string;
  readingTime: number | null;
  author: string | null;
  coverImage: {
    url: string;
  } | null;
}

interface FeaturedArticlesResponse {
  articles: Article[];
}

interface FeaturedArticlesProps {
  onArticlePress?: (article: Article) => void;
}

const GET_FEATURED_ARTICLES = `
  query GetFeaturedArticles {
    articles(
      where: { isFeatured: true }
      stage: PUBLISHED
      orderBy: publishedAt_DESC
      first: 3
    ) {
      id
      title
      slug
      summary
      readingTime
      author
      coverImage {
        url
      }
    }
  }
`;

const FeaturedArticles = ({ onArticlePress }: FeaturedArticlesProps) => {
  const [articles, setArticles] = useState<Article[]>([]);

  const [loading, setLoading] = useState(true);

  const [error, setError] = useState<string | null>(null);

  const [retryCount, setRetryCount] = useState(0);

  // Fetch featured articles from Hygraph
  useEffect(() => {
    const controller = new AbortController();

    const fetchFeaturedArticles = async () => {
      try {
        setLoading(true);
        setError(null);

        const data = await hygraphRequest<FeaturedArticlesResponse>(
          GET_FEATURED_ARTICLES,
          {},
          controller.signal,
        );

        if (!controller.signal.aborted) {
          setArticles(data.articles);
        }
      } catch (error) {
        if (controller.signal.aborted) return;

        console.error("Featured articles error:", error);

        setError("Unable to load featured articles.");
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    };

    fetchFeaturedArticles();

    return () => controller.abort();
  }, [retryCount]);

  // First article is displayed as the hero article
  const heroArticle = articles[0];

  // Remaining articles are displayed as compact cards
  const remainingArticles = articles.slice(1, 3);

  // Render reading time
  const renderReadingTime = (article: Article) => {
    if (article.readingTime === null || article.readingTime <= 0) {
      return null;
    }

    return (
      <View style={styles.readingTimeContainer}>
        <Feather name="clock" size={12} color="#737373" />

        <Text style={styles.readingTime}>{article.readingTime} min read</Text>
      </View>
    );
  };

  // Render hero article
  const renderHeroArticle = (article: Article) => {
    return (
      <TouchableOpacity
        style={styles.heroCard}
        activeOpacity={0.9}
        disabled={!article.slug}
        onPress={() =>
          router.navigate({
            pathname: "/screens/article/[slug]",
            params: {
              slug: article.slug,
            },
          })
        }
        accessibilityRole="button"
        accessibilityLabel={`Read ${article.title}`}
      >
        {/* Cover Image */}
        <View style={styles.heroImageContainer}>
          {article.coverImage?.url ? (
            <Image
              source={{ uri: article.coverImage.url }}
              style={styles.heroImage}
              resizeMode="cover"
            />
          ) : (
            <View style={styles.imagePlaceholder}>
              <MaterialCommunityIcons
                name="book-open-page-variant-outline"
                size={50}
                color="#166534"
              />
            </View>
          )}

          <View style={styles.featuredBadge}>
            <Feather name="star" size={12} color="white" />

            <Text style={styles.featuredBadgeText}>Featured</Text>
          </View>
        </View>

        {/* Article Content */}
        <View style={styles.heroContent}>
          <View style={styles.heroMetadata}>
            <Text style={styles.categoryText}>GRIND JOURNAL</Text>

            {renderReadingTime(article)}
          </View>

          <Text style={styles.heroTitle} numberOfLines={3}>
            {article.title}
          </Text>

          <Text style={styles.heroSummary} numberOfLines={3}>
            {article.summary}
          </Text>

          <View style={styles.divider} />

          {/* Article Footer */}
          <View style={styles.heroFooter}>
            <View style={styles.authorContainer}>
              <View style={styles.authorAvatar}>
                <Feather name="user" size={16} color="#166534" />
              </View>

              <Text style={styles.authorName} numberOfLines={1}>
                {article.author?.trim() || "GRIND Editorial"}
              </Text>
            </View>

            <View style={styles.readArticleContainer}>
              <Text style={styles.readArticleText}>Read Article</Text>

              <Feather name="arrow-up-right" size={18} color="#166534" />
            </View>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  // Render compact article card
  const renderArticleCard = (article: Article) => {
    return (
      <TouchableOpacity
        key={article.id}
        style={styles.articleCard}
        activeOpacity={0.8}
        disabled={!article.slug}
        onPress={() =>
          router.navigate({
            pathname: "/screens/article/[slug]",
            params: {
              slug: article.slug,
            },
          })
        }
        accessibilityRole="button"
        accessibilityLabel={`Read ${article.title}`}
      >
        {/* Article Thumbnail */}
        <View style={styles.articleImageContainer}>
          {article.coverImage?.url ? (
            <Image
              source={{ uri: article.coverImage.url }}
              style={styles.articleImage}
              resizeMode="cover"
            />
          ) : (
            <View style={styles.imagePlaceholder}>
              <Feather name="book-open" size={28} color="#166534" />
            </View>
          )}
        </View>

        {/* Article Information */}
        <View style={styles.articleContent}>
          {renderReadingTime(article)}

          <Text style={styles.articleTitle} numberOfLines={2}>
            {article.title}
          </Text>

          <Text style={styles.articleSummary} numberOfLines={2}>
            {article.summary}
          </Text>

          <View style={styles.articleFooter}>
            <Text style={styles.articleAuthor} numberOfLines={1}>
              {article.author?.trim() || "GRIND Editorial"}
            </Text>

            <Feather name="arrow-up-right" size={18} color="#166534" />
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.section}>
      {/* Section Header */}
      <View style={styles.sectionHeader}>
        <View style={styles.sectionIcon}>
          <MaterialCommunityIcons
            name="book-open-page-variant-outline"
            size={26}
            color="#166534"
          />
        </View>

        <View style={styles.sectionTitleContainer}>
          <Text style={styles.sectionHeading}>Featured Articles</Text>

          <Text style={styles.sectionSubHeading}>
            Train smarter. Grow stronger.
          </Text>
        </View>
      </View>

      {/* Loading State */}
      {loading ? (
        <View style={styles.stateContainer}>
          <ActivityIndicator size="large" color="#166534" />

          <Text style={styles.stateDescription}>
            Finding articles for you...
          </Text>
        </View>
      ) : error ? (
        /* Error State */
        <View style={styles.stateContainer}>
          <View style={styles.stateIcon}>
            <Feather name="wifi-off" size={28} color="#166534" />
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
      ) : articles.length === 0 ? (
        /* Empty State */
        <View style={styles.stateContainer}>
          <View style={styles.stateIcon}>
            <MaterialCommunityIcons
              name="book-open-variant"
              size={32}
              color="#166534"
            />
          </View>

          <Text style={styles.stateHeading}>No featured articles</Text>

          <Text style={styles.stateDescription}>
            New fitness articles will appear here soon.
          </Text>
        </View>
      ) : (
        /* Articles */
        <View style={styles.articlesContainer}>
          {heroArticle && renderHeroArticle(heroArticle)}

          {remainingArticles.map(renderArticleCard)}
        </View>
      )}

      <TouchableOpacity
        style={styles.viewAllButton}
        activeOpacity={0.8}
        accessibilityRole="button"
        onPress={() => router.navigate("/(app)/article")}
      >
        <Text style={styles.viewAllText}>View All Articles</Text>
        <Feather name="arrow-right" size={18} color="#166534" />
      </TouchableOpacity>
    </View>
  );
};

export default FeaturedArticles;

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

  articlesContainer: {
    gap: 12,
  },

  viewAllButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginTop: 16,
    paddingVertical: 14,
    backgroundColor: "#F0FDF4",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#BBF7D0",
  },

  viewAllText: {
    fontSize: 14,
    fontWeight: "700",
    color: "#166534",
  },

  // Hero Article
  heroCard: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#E5E5E5",
    backgroundColor: "white",
    overflow: "hidden",
  },

  heroImageContainer: {
    width: "100%",
    height: 190,
    backgroundColor: "#F0FDF4",
    position: "relative",
  },

  heroImage: {
    width: "100%",
    height: "100%",
  },

  imagePlaceholder: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#F0FDF4",
  },

  featuredBadge: {
    position: "absolute",
    top: 12,
    left: 12,
    backgroundColor: "#166534",
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
  },

  featuredBadgeText: {
    color: "white",
    fontSize: 11,
    fontWeight: "600",
  },

  heroContent: {
    padding: 14,
    gap: 10,
  },

  heroMetadata: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },

  categoryText: {
    fontSize: 10,
    fontWeight: "700",
    color: "#166534",
    letterSpacing: 0.8,
  },

  readingTimeContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },

  readingTime: {
    fontSize: 11,
    color: "#737373",
    fontWeight: "500",
  },

  heroTitle: {
    fontSize: 22,
    fontWeight: "700",
    color: "#171717",
    lineHeight: 29,
  },

  heroSummary: {
    fontSize: 13,
    lineHeight: 21,
    color: "#737373",
  },

  divider: {
    height: 1,
    backgroundColor: "#EDEDED",
    marginVertical: 4,
  },

  heroFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },

  authorContainer: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },

  authorAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#F0FDF4",
    alignItems: "center",
    justifyContent: "center",
  },

  authorName: {
    flex: 1,
    fontSize: 12,
    fontWeight: "600",
    color: "#404040",
  },

  readArticleContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },

  readArticleText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#166534",
  },

  // Compact Article Cards
  articleCard: {
    flexDirection: "row",
    alignItems: "stretch",
    backgroundColor: "white",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E5E5E5",
    padding: 10,
    gap: 12,
  },

  articleImageContainer: {
    width: 100,
    minHeight: 120,
    borderRadius: 9,
    overflow: "hidden",
    backgroundColor: "#F0FDF4",
  },

  articleImage: {
    width: "100%",
    height: "100%",
  },

  articleContent: {
    flex: 1,
    gap: 6,
    justifyContent: "center",
  },

  articleTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: "#171717",
    lineHeight: 21,
  },

  articleSummary: {
    fontSize: 12,
    lineHeight: 18,
    color: "#737373",
  },

  articleFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    marginTop: 3,
  },

  articleAuthor: {
    flex: 1,
    fontSize: 11,
    fontWeight: "500",
    color: "#737373",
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
