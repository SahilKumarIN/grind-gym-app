import SafeAreaView from "@/components/SafeAreaView";
import { hygraphRequest } from "@/services/hygraph";
import { Feather } from "@expo/vector-icons";
import { router } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Image,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

interface Article {
  id: string;
  title: string;
  slug: string;
  summary: string;
  author: string | null;
  readingTime: number | null;
  isFeatured: boolean;
  publishedAt: string | null;
  coverImage: {
    url: string;
  } | null;
}

interface ArticlesResponse {
  articlesConnection: {
    edges: {
      node: Article;
    }[];
    pageInfo: {
      hasNextPage: boolean;
      endCursor: string | null;
    };
  };
}

interface ArticleDetails extends Article {
  content: {
    text: string;
  } | null;
}

interface ArticleDetailsResponse {
  article: ArticleDetails | null;
}

const GET_ARTICLES = `
  query GetArticles($after: String) {
    articlesConnection(
      stage: PUBLISHED
      first: 100
      after: $after
      orderBy: publishedAt_DESC
    ) {
      edges {
        node {
          id
          title
          slug
          summary
          author
          readingTime
          isFeatured
          publishedAt
          coverImage {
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
      isFeatured
      publishedAt
      coverImage {
        url
      }
      content {
        text
      }
    }
  }
`;

const formatDate = (date: string | null) => {
  if (!date) return "";

  return new Date(date).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
};

const formatReadingTime = (readingTime: number | null) => {
  return readingTime && readingTime > 0 ? `${readingTime} min read` : "Article";
};

const PAGE_SIZE = 5;

const Articles = () => {
  const { top, bottom } = useSafeAreaInsets();

  // Article library
  const [articles, setArticles] = useState<Article[]>([]);

  const [loading, setLoading] = useState(true);

  const [refreshing, setRefreshing] = useState(false);

  const [error, setError] = useState<string | null>(null);

  // Search
  const [searchQuery, setSearchQuery] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const listRef = useRef<FlatList<Article>>(null);

  const handleSearchChange = (value: string) => {
    setSearchQuery(value);
    setCurrentPage(1);
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  };

  // Article reader
  const [selectedArticle, setSelectedArticle] = useState<Article | null>(null);

  const [articleDetails, setArticleDetails] = useState<ArticleDetails | null>(
    null,
  );

  const [loadingDetails, setLoadingDetails] = useState(false);

  const [detailsError, setDetailsError] = useState<string | null>(null);

  const requestRef = useRef<AbortController | null>(null);

  const detailsRequestRef = useRef<AbortController | null>(null);

  // Fetch all published articles
  const fetchArticles = useCallback(async (isRefreshing = false) => {
    requestRef.current?.abort();

    const controller = new AbortController();

    requestRef.current = controller;

    try {
      setError(null);
      setLoading(!isRefreshing);
      setRefreshing(isRefreshing);

      const allArticles: Article[] = [];

      let cursor: string | null = null;
      let hasNextPage = true;

      while (hasNextPage) {
        if (controller.signal.aborted) return;

        const data: any = await hygraphRequest<ArticlesResponse>(
          GET_ARTICLES,
          {
            after: cursor,
          },
          controller.signal,
        );

        if (controller.signal.aborted) return;

        const connection = data.articlesConnection;

        allArticles.push(...connection.edges.map((edge: any) => edge.node));

        hasNextPage = connection.pageInfo.hasNextPage;

        const nextCursor = connection.pageInfo.endCursor;

        if (hasNextPage && (!nextCursor || nextCursor === cursor)) {
          throw new Error("Invalid article pagination cursor.");
        }

        cursor = nextCursor;
      }

      const uniqueArticles = Array.from(
        new Map(allArticles.map((article) => [article.id, article])).values(),
      );

      if (!controller.signal.aborted) {
        setArticles(uniqueArticles);
        setCurrentPage(1);
      }
    } catch (error) {
      if (controller.signal.aborted) return;

      console.error("Article fetch error:", error);

      setError("Unable to load articles. Please try again.");
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    fetchArticles();

    return () => {
      requestRef.current?.abort();
      detailsRequestRef.current?.abort();
    };
  }, [fetchArticles]);

  // Get the latest featured article
  const featuredArticle = useMemo(
    () => articles.find((article) => article.isFeatured) ?? null,
    [articles],
  );

  const isSearching = searchQuery.trim().length > 0;

  // Search articles
  const filteredArticles = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    if (!query) {
      // Avoid displaying the featured article twice
      return articles.filter((article) => article.id !== featuredArticle?.id);
    }

    return articles.filter((article) =>
      [article.title, article.summary, article.author ?? ""].some((value) =>
        value.toLowerCase().includes(query),
      ),
    );
  }, [articles, searchQuery, featuredArticle]);

  const totalPages = Math.max(
    1,
    Math.ceil(filteredArticles.length / PAGE_SIZE),
  );
  const page = Math.min(currentPage, totalPages);
  const startIndex = (page - 1) * PAGE_SIZE;
  const paginatedArticles = filteredArticles.slice(
    startIndex,
    startIndex + PAGE_SIZE,
  );

  const handlePageChange = (nextPage: number) => {
    if (nextPage < 1 || nextPage > totalPages) return;
    setCurrentPage(nextPage);
    listRef.current?.scrollToOffset({ offset: 0, animated: true });
  };

  const handleOpenArticle = (article: Article) => {
    router.push({
      pathname: "/screens/article/[slug]",
      params: {
        slug: article.slug,
      },
    });
  };

  // Close article reader
  const handleCloseArticle = () => {
    detailsRequestRef.current?.abort();

    setSelectedArticle(null);
    setArticleDetails(null);
    setDetailsError(null);
    setLoadingDetails(false);
  };

  // Featured article card
  const renderFeaturedArticle = () => {
    if (!featuredArticle || isSearching) {
      return null;
    }

    return (
      <View style={styles.featuredSection}>
        <Text style={styles.sectionHeading}>Featured Article</Text>

        <TouchableOpacity
          style={styles.featuredCard}
          activeOpacity={0.9}
          onPress={() => handleOpenArticle(featuredArticle)}
        >
          {featuredArticle.coverImage?.url ? (
            <Image
              source={{
                uri: featuredArticle.coverImage.url,
              }}
              style={styles.featuredImage}
              resizeMode="cover"
            />
          ) : (
            <View style={styles.featuredPlaceholder}>
              <Feather name="book-open" size={48} color="#166534" />
            </View>
          )}

          <View style={styles.featuredContent}>
            <View style={styles.featuredMeta}>
              <View style={styles.featuredBadge}>
                <Feather name="star" size={12} color="#166534" />

                <Text style={styles.badgeText}>FEATURED</Text>
              </View>

              <View style={styles.readingTimeRow}>
                <Feather name="clock" size={13} color="#737373" />

                <Text style={styles.readingTime}>
                  {formatReadingTime(featuredArticle.readingTime)}
                </Text>
              </View>
            </View>

            <Text style={styles.featuredTitle}>{featuredArticle.title}</Text>

            <Text style={styles.featuredSummary} numberOfLines={3}>
              {featuredArticle.summary}
            </Text>

            <View style={styles.divider} />

            <View style={styles.featuredFooter}>
              <View style={styles.authorContainer}>
                <View style={styles.authorIcon}>
                  <Feather name="user" size={15} color="#166534" />
                </View>

                <Text style={styles.authorName} numberOfLines={1}>
                  {featuredArticle.author || "GRIND Editorial"}
                </Text>
              </View>

              <View style={styles.readArticleRow}>
                <Text style={styles.readArticleText}>Read Article</Text>

                <Feather name="arrow-right" size={17} color="#166534" />
              </View>
            </View>
          </View>
        </TouchableOpacity>
      </View>
    );
  };

  // Regular article card
  const renderArticle = ({ item }: { item: Article }) => (
    <TouchableOpacity
      style={styles.articleCard}
      activeOpacity={0.8}
      onPress={() => handleOpenArticle(item)}
    >
      {item.coverImage?.url ? (
        <Image
          source={{
            uri: item.coverImage.url,
          }}
          style={styles.articleImage}
          resizeMode="cover"
        />
      ) : (
        <View style={styles.articlePlaceholder}>
          <Feather name="book-open" size={28} color="#166534" />
        </View>
      )}

      <View style={styles.articleInfo}>
        <View style={styles.readingTimeRow}>
          <Feather name="clock" size={12} color="#166534" />

          <Text style={styles.articleReadingTime}>
            {formatReadingTime(item.readingTime)}
          </Text>
        </View>

        <Text style={styles.articleTitle} numberOfLines={2}>
          {item.title}
        </Text>

        <Text style={styles.articleSummary} numberOfLines={2}>
          {item.summary}
        </Text>

        <Text style={styles.articleAuthor} numberOfLines={1}>
          {item.author || "GRIND Editorial"}
        </Text>
      </View>

      <Feather name="chevron-right" size={20} color="#166534" />
    </TouchableOpacity>
  );

  return (
    <SafeAreaView style={styles.container}>
      {/* Screen Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.heading}>Articles</Text>

          <Text style={styles.subHeading}>Train smarter. Grow stronger.</Text>
        </View>

        <View style={styles.headerIcon}>
          <Feather name="book-open" size={26} color="#166534" />
        </View>
      </View>

      {/* Search Bar */}
      <View style={styles.searchContainer}>
        <Feather name="search" size={20} color="#737373" />

        <TextInput
          style={styles.searchInput}
          placeholder="Search articles..."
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

      {/* Loading State */}
      {loading ? (
        <View style={styles.stateContainer}>
          <ActivityIndicator size="large" color="#166534" />

          <Text style={styles.stateDescription}>Loading articles...</Text>
        </View>
      ) : error && articles.length === 0 ? (
        /* Error State */
        <View style={styles.stateContainer}>
          <View style={styles.stateIcon}>
            <Feather name="wifi-off" size={32} color="#737373" />
          </View>

          <Text style={styles.stateHeading}>Unable to load articles</Text>

          <Text style={styles.stateDescription}>{error}</Text>

          <TouchableOpacity
            style={styles.retryButton}
            onPress={() => fetchArticles()}
          >
            <Feather name="refresh-cw" size={16} color="white" />

            <Text style={styles.retryButtonText}>Try Again</Text>
          </TouchableOpacity>
        </View>
      ) : (
        /* Articles List */
        <FlatList
          ref={listRef}
          data={paginatedArticles}
          renderItem={renderArticle}
          keyExtractor={(item) => item.id}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.listContent}
          ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => fetchArticles(true)}
              tintColor="#166534"
              colors={["#166534"]}
            />
          }
          ListHeaderComponent={
            <View>
              {error && (
                <View style={styles.errorBanner}>
                  <Text style={styles.errorText}>
                    Refresh failed. Showing previously loaded articles.
                  </Text>
                </View>
              )}

              {renderFeaturedArticle()}

              {(filteredArticles.length > 0 || isSearching) && (
                <View style={styles.sectionHeader}>
                  <Text style={styles.sectionHeading}>
                    {isSearching ? "Search Results" : "Latest Articles"}
                  </Text>

                  <Text style={styles.articleCount}>
                    {filteredArticles.length}{" "}
                    {filteredArticles.length === 1 ? "article" : "articles"}
                  </Text>
                </View>
              )}
            </View>
          }
          ListEmptyComponent={
            !featuredArticle || isSearching ? (
              <View style={styles.emptyContainer}>
                <View style={styles.stateIcon}>
                  <Feather
                    name={isSearching ? "search" : "book-open"}
                    size={34}
                    color="#166534"
                  />
                </View>

                <Text style={styles.stateHeading}>
                  {isSearching ? "No articles found" : "No articles available"}
                </Text>

                <Text style={styles.stateDescription}>
                  {isSearching
                    ? "Try searching with another keyword."
                    : "New fitness articles will appear here."}
                </Text>

                {isSearching && (
                  <TouchableOpacity
                    style={styles.retryButton}
                    onPress={() => handleSearchChange("")}
                  >
                    <Text style={styles.retryButtonText}>Clear Search</Text>
                  </TouchableOpacity>
                )}
              </View>
            ) : undefined
          }
          ListFooterComponent={
            totalPages > 1 ? (
              <View style={styles.pagination}>
                <TouchableOpacity
                  style={[
                    styles.pageButton,
                    page === 1 && styles.pageButtonDisabled,
                  ]}
                  disabled={page === 1}
                  accessibilityLabel="Previous page"
                  onPress={() => handlePageChange(page - 1)}
                >
                  <Feather name="chevron-left" size={22} color="white" />
                </TouchableOpacity>

                <View style={styles.pageInfo}>
                  <Text style={styles.pageText}>
                    Page {page} of {totalPages}
                  </Text>
                  <Text style={styles.pageRange}>
                    Showing {startIndex + 1}–
                    {Math.min(startIndex + PAGE_SIZE, filteredArticles.length)}{" "}
                    of {filteredArticles.length} articles
                  </Text>
                </View>

                <TouchableOpacity
                  style={[
                    styles.pageButton,
                    page === totalPages && styles.pageButtonDisabled,
                  ]}
                  disabled={page === totalPages}
                  accessibilityLabel="Next page"
                  onPress={() => handlePageChange(page + 1)}
                >
                  <Feather name="chevron-right" size={22} color="white" />
                </TouchableOpacity>
              </View>
            ) : undefined
          }
          initialNumToRender={8}
          maxToRenderPerBatch={8}
          windowSize={7}
        />
      )}

      {/* Full Article Reader */}
      <Modal
        visible={selectedArticle !== null}
        animationType="slide"
        presentationStyle="fullScreen"
        onRequestClose={handleCloseArticle}
      >
        <View
          style={[
            styles.readerContainer,
            {
              paddingTop: top + 8,
            },
          ]}
        >
          {/* Reader Header */}
          <View style={styles.readerHeader}>
            <TouchableOpacity
              style={styles.backButton}
              accessibilityLabel="Close article"
              onPress={handleCloseArticle}
            >
              <Feather name="arrow-left" size={23} color="#166534" />
            </TouchableOpacity>

            <Text style={styles.readerHeaderText}>GRIND Editorial</Text>

            <View style={{ width: 42 }} />
          </View>

          {selectedArticle && (
            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{
                paddingBottom: bottom + 24,
              }}
            >
              {/* Article Cover */}
              {selectedArticle.coverImage?.url ? (
                <Image
                  source={{
                    uri: selectedArticle.coverImage.url,
                  }}
                  style={styles.readerImage}
                  resizeMode="cover"
                />
              ) : (
                <View style={styles.featuredPlaceholder}>
                  <Feather name="book-open" size={48} color="#166534" />
                </View>
              )}

              <View style={styles.readerContent}>
                {/* Reading Information */}
                <View style={styles.readerMeta}>
                  <View style={styles.readingTimeRow}>
                    <Feather name="clock" size={14} color="#166534" />

                    <Text style={styles.articleReadingTime}>
                      {formatReadingTime(selectedArticle.readingTime)}
                    </Text>
                  </View>

                  {selectedArticle.publishedAt && (
                    <Text style={styles.readerDate}>
                      {formatDate(selectedArticle.publishedAt)}
                    </Text>
                  )}
                </View>

                {/* Article Title */}
                <Text style={styles.readerTitle}>{selectedArticle.title}</Text>

                {/* Author */}
                <View style={styles.readerAuthor}>
                  <View style={styles.authorIcon}>
                    <Feather name="user" size={16} color="#166534" />
                  </View>

                  <View>
                    <Text style={styles.authorName}>
                      {selectedArticle.author || "GRIND Editorial"}
                    </Text>

                    <Text style={styles.readerDate}>Author</Text>
                  </View>
                </View>

                {/* Article Summary */}
                <View style={styles.summaryCard}>
                  <Text style={styles.summaryLabel}>OVERVIEW</Text>

                  <Text style={styles.summaryText}>
                    {selectedArticle.summary}
                  </Text>
                </View>

                {/* Article Content */}
                {loadingDetails ? (
                  <View style={styles.readerLoading}>
                    <ActivityIndicator size="large" color="#166534" />

                    <Text style={styles.stateDescription}>
                      Loading article...
                    </Text>
                  </View>
                ) : detailsError ? (
                  <View style={styles.readerLoading}>
                    <Text style={styles.stateDescription}>{detailsError}</Text>

                    <TouchableOpacity
                      style={styles.retryButton}
                      onPress={() => handleOpenArticle(selectedArticle)}
                    >
                      <Text style={styles.retryButtonText}>Try Again</Text>
                    </TouchableOpacity>
                  </View>
                ) : (
                  <Text style={styles.articleBody}>
                    {articleDetails?.content?.text ||
                      "No article content available."}
                  </Text>
                )}

                {/* Article Footer */}
                {!loadingDetails &&
                  !detailsError &&
                  articleDetails?.content?.text && (
                    <View style={styles.readerFooter}>
                      <Feather name="check-circle" size={26} color="#166534" />

                      <Text style={styles.footerHeading}>
                        Keep Learning. Keep Grinding.
                      </Text>

                      <Text style={styles.stateDescription}>
                        Knowledge is part of the journey.
                      </Text>
                    </View>
                  )}
              </View>
            </ScrollView>
          )}
        </View>
      </Modal>
    </SafeAreaView>
  );
};

export default Articles;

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
    marginBottom: 22,
  },

  searchInput: {
    flex: 1,
    fontSize: 14,
    color: "#171717",
    paddingVertical: 12,
  },

  // Article List
  listContent: {
    flexGrow: 1,
    paddingBottom: 24,
  },

  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 14,
  },

  sectionHeading: {
    fontSize: 21,
    fontWeight: "700",
    color: "#171717",
  },

  articleCount: {
    fontSize: 12,
    color: "#737373",
  },

  // Featured Article
  featuredSection: {
    gap: 14,
    marginBottom: 26,
  },

  featuredCard: {
    backgroundColor: "white",
    borderRadius: 18,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#E5E5E5",
  },

  featuredImage: {
    width: "100%",
    height: 210,
    backgroundColor: "#F0FDF4",
  },

  featuredPlaceholder: {
    width: "100%",
    height: 210,
    backgroundColor: "#F0FDF4",
    alignItems: "center",
    justifyContent: "center",
  },

  featuredContent: {
    padding: 16,
    gap: 12,
  },

  featuredMeta: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 8,
  },

  featuredBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#DCFCE7",
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 6,
  },

  badgeText: {
    fontSize: 10,
    fontWeight: "700",
    color: "#166534",
    letterSpacing: 0.5,
  },

  readingTimeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },

  readingTime: {
    fontSize: 12,
    color: "#737373",
  },

  featuredTitle: {
    fontSize: 23,
    lineHeight: 30,
    fontWeight: "700",
    color: "#171717",
  },

  featuredSummary: {
    fontSize: 14,
    lineHeight: 22,
    color: "#737373",
  },

  divider: {
    height: 1,
    backgroundColor: "#E5E5E5",
  },

  featuredFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },

  authorContainer: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },

  authorIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#F0FDF4",
    alignItems: "center",
    justifyContent: "center",
  },

  authorName: {
    flexShrink: 1,
    fontSize: 12,
    fontWeight: "600",
    color: "#404040",
  },

  readArticleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },

  readArticleText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#166534",
  },

  // Regular Article Card
  articleCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "white",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#E5E5E5",
    padding: 12,
    gap: 12,
  },

  articleImage: {
    width: 95,
    height: 112,
    borderRadius: 10,
    backgroundColor: "#F0FDF4",
  },

  articlePlaceholder: {
    width: 95,
    height: 112,
    borderRadius: 10,
    backgroundColor: "#F0FDF4",
    alignItems: "center",
    justifyContent: "center",
  },

  articleInfo: {
    flex: 1,
    gap: 6,
  },

  articleReadingTime: {
    fontSize: 11,
    fontWeight: "600",
    color: "#166534",
  },

  articleTitle: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "700",
    color: "#171717",
  },

  articleSummary: {
    fontSize: 12,
    lineHeight: 18,
    color: "#737373",
  },

  articleAuthor: {
    fontSize: 11,
    color: "#737373",
    fontWeight: "500",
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
    minHeight: 260,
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
    lineHeight: 18,
    color: "#DC2626",
  },

  pagination: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 20,
    paddingVertical: 14,
    borderTopWidth: 1,
    borderTopColor: "#E5E5E5",
    gap: 12,
  },
  pageButton: {
    width: 42,
    height: 42,
    borderRadius: 10,
    backgroundColor: "#166534",
    alignItems: "center",
    justifyContent: "center",
  },
  pageButtonDisabled: {
    backgroundColor: "#A3A3A3",
  },
  pageInfo: {
    flex: 1,
    alignItems: "center",
    gap: 5,
  },
  pageText: {
    fontSize: 14,
    fontWeight: "700",
    color: "#166534",
  },
  pageRange: {
    fontSize: 11,
    color: "#737373",
    textAlign: "center",
  },

  // Article Reader
  readerContainer: {
    flex: 1,
    backgroundColor: "white",
  },

  readerHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingBottom: 14,
  },

  backButton: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: "#F0FDF4",
    alignItems: "center",
    justifyContent: "center",
  },

  readerHeaderText: {
    fontSize: 15,
    fontWeight: "700",
    color: "#166534",
  },

  readerImage: {
    width: "100%",
    height: 250,
    backgroundColor: "#F0FDF4",
  },

  readerContent: {
    padding: 20,
    gap: 20,
  },

  readerMeta: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },

  readerDate: {
    fontSize: 12,
    color: "#737373",
  },

  readerTitle: {
    fontSize: 30,
    lineHeight: 38,
    fontWeight: "700",
    color: "#171717",
  },

  readerAuthor: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },

  summaryCard: {
    backgroundColor: "#F0FDF4",
    borderLeftWidth: 3,
    borderLeftColor: "#166534",
    borderRadius: 10,
    padding: 16,
    gap: 10,
  },

  summaryLabel: {
    fontSize: 11,
    fontWeight: "700",
    color: "#166534",
    letterSpacing: 1,
  },

  summaryText: {
    fontSize: 15,
    lineHeight: 24,
    color: "#404040",
  },

  articleBody: {
    fontSize: 16,
    lineHeight: 28,
    color: "#404040",
  },

  readerLoading: {
    minHeight: 150,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },

  readerFooter: {
    backgroundColor: "#F0FDF4",
    borderRadius: 14,
    padding: 24,
    alignItems: "center",
    gap: 10,
    marginTop: 16,
  },

  footerHeading: {
    fontSize: 17,
    fontWeight: "700",
    color: "#166534",
    textAlign: "center",
  },
});
