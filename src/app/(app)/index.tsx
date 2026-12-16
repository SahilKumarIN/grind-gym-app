import SafeAreaView from "@/components/SafeAreaView";
import { useUser } from "@clerk/expo";
import { Feather, MaterialCommunityIcons } from "@expo/vector-icons";
import { ProgressRings } from "expo-charts";
import { useState } from "react";
import {
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

type AnalyticsType = "weight" | "reps" | "sets" | "duration";

const ANALYTICS_DATA = {
  weight: {
    label: "Weight Lifted",
    title: "Weights (in kgs)",
    unit: "kg",
    rings: [
      { value: 12, color: "#FF6B6B", label: "12 Dec" },
      { value: 15, color: "#4D96FF", label: "13 Dec" },
      { value: 50, color: "#6BCB77", label: "14 Dec" },
    ],
  },

  reps: {
    label: "Repetitions",
    title: "Total Reps",
    unit: "reps",
    rings: [
      { value: 30, color: "#FF6B6B", label: "12 Dec" },
      { value: 45, color: "#4D96FF", label: "13 Dec" },
      { value: 60, color: "#6BCB77", label: "14 Dec" },
    ],
  },

  sets: {
    label: "Sets Completed",
    title: "Total Sets",
    unit: "sets",
    rings: [
      { value: 3, color: "#FF6B6B", label: "12 Dec" },
      { value: 5, color: "#4D96FF", label: "13 Dec" },
      { value: 8, color: "#6BCB77", label: "14 Dec" },
    ],
  },

  duration: {
    label: "Workout Duration",
    title: "Duration (mins)",
    unit: "min",
    rings: [
      { value: 25, color: "#FF6B6B", label: "12 Dec" },
      { value: 40, color: "#4D96FF", label: "13 Dec" },
      { value: 55, color: "#6BCB77", label: "14 Dec" },
    ],
  },
};

const FILTER_OPTIONS: {
  label: string;
  value: AnalyticsType;
  icon: React.ComponentProps<typeof MaterialCommunityIcons>["name"];
}[] = [
  {
    label: "Weight Lifted",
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

const Index = () => {
  const { user } = useUser();

  const [selectedFilter, setSelectedFilter] = useState<AnalyticsType>("weight");

  const [showFilterModal, setShowFilterModal] = useState(false);

  const analytics = ANALYTICS_DATA[selectedFilter];

  const profileInitial = (
    user?.fullName?.trim() ||
    user?.primaryEmailAddress?.emailAddress ||
    "U"
  )
    .charAt(0)
    .toUpperCase();

  const total = analytics.rings.reduce((sum, ring) => sum + ring.value, 0);

  const average = total / analytics.rings.length;

  const best = Math.max(...analytics.rings.map((ring) => ring.value));

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.flexRow}>
        <Image
          source={require("../../../assets/images/logo.png")}
          resizeMode="contain"
          style={styles.logoImage}
        />

        <TouchableOpacity
          style={styles.profileButtonContainer}
          activeOpacity={0.8}
        >
          <Text style={styles.profileButtonText}>{profileInitial}</Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {/* Analytics Section */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionTitleContainer}>
              <View style={styles.sectionIcon}>
                <MaterialCommunityIcons
                  name="abacus"
                  size={26}
                  color="#166534"
                />
              </View>

              <View>
                <Text style={styles.sectionHeading}>Analytics</Text>

                <Text style={styles.sectionSubHeading}>
                  Track your workouts
                </Text>
              </View>
            </View>

            <TouchableOpacity
              style={styles.filterIconButton}
              onPress={() => setShowFilterModal(true)}
              activeOpacity={0.7}
              accessibilityLabel="Select analytics filter"
            >
              <Feather name="sliders" size={20} color="#166534" />
            </TouchableOpacity>
          </View>

          {/* Selected Filter */}
          <TouchableOpacity
            style={styles.filterButton}
            onPress={() => setShowFilterModal(true)}
            activeOpacity={0.8}
          >
            <View style={styles.filterButtonContent}>
              <Text style={styles.filterLabel}>Tracking by</Text>

              <Text style={styles.filterValue}>{analytics.label}</Text>
            </View>

            <Feather name="chevron-down" size={20} color="#166534" />
          </TouchableOpacity>

          {/* Original Progress Rings Structure */}
          <ProgressRings
            key={selectedFilter}
            centerTitle={analytics.title}
            gap={1}
            rings={analytics.rings}
          />

          {/* Chart Legend */}
          <View style={styles.legendContainer}>
            {analytics.rings.map((ring) => (
              <View key={ring.label} style={styles.legendItem}>
                <View
                  style={[styles.legendDot, { backgroundColor: ring.color }]}
                />

                <View>
                  <Text style={styles.legendLabel}>{ring.label}</Text>

                  <Text style={styles.legendValue}>
                    {ring.value} {analytics.unit}
                  </Text>
                </View>
              </View>
            ))}
          </View>

          <View style={styles.divider} />

          {/* Summary Statistics */}
          <View style={styles.statsContainer}>
            <View style={styles.statItem}>
              <Text style={styles.statLabel}>Total</Text>

              <Text style={styles.statValue}>{total}</Text>

              <Text style={styles.statUnit}>{analytics.unit}</Text>
            </View>

            <View style={styles.verticalDivider} />

            <View style={styles.statItem}>
              <Text style={styles.statLabel}>Average</Text>

              <Text style={styles.statValue}>{average.toFixed(1)}</Text>

              <Text style={styles.statUnit}>{analytics.unit}</Text>
            </View>

            <View style={styles.verticalDivider} />

            <View style={styles.statItem}>
              <Text style={styles.statLabel}>Best</Text>

              <Text style={styles.statValue}>{best}</Text>

              <Text style={styles.statUnit}>{analytics.unit}</Text>
            </View>
          </View>
        </View>
      </ScrollView>

      {/* Analytics Filter Modal */}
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
              <View>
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
                        color={isSelected ? "#166534" : "#737373"}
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
                    color={isSelected ? "#166534" : "#D4D4D4"}
                  />
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

export default Index;

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },

  scrollContent: {
    paddingBottom: 24,
  },

  // Header
  logoImage: {
    width: 120,
    height: 60,
  },

  flexRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },

  profileButtonContainer: {
    backgroundColor: "#ededed",
    borderRadius: 99,
    width: 50,
    height: 50,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "white",
  },

  profileButtonText: {
    fontWeight: "600",
    fontSize: 24,
    color: "#262626",
  },

  // Analytics Section
  section: {
    borderRadius: 16,
    backgroundColor: "white",
    padding: 16,
    marginVertical: 8,
  },

  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 20,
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
    marginBottom: 20,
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
    color: "#166534",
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
    alignItems: "center",
    gap: 5,
  },

  statLabel: {
    fontSize: 12,
    color: "#737373",
  },

  statValue: {
    fontSize: 24,
    fontWeight: "700",
    color: "#166534",
  },

  statUnit: {
    fontSize: 11,
    color: "#737373",
  },

  verticalDivider: {
    width: 1,
    height: 42,
    backgroundColor: "#EDEDED",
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
  },

  modalHeading: {
    fontSize: 22,
    fontWeight: "700",
    color: "#166534",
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
    fontSize: 14,
    fontWeight: "500",
    color: "#262626",
  },

  selectedOptionText: {
    color: "#166534",
    fontWeight: "600",
  },
});
