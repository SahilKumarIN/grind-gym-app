import AlertBox from "@/components/AlertBox";
import SafeAreaView from "@/components/SafeAreaView";
import { hygraphRequest } from "@/services/hygraph";
import { useClerk, useUser } from "@clerk/expo";
import { Feather, MaterialCommunityIcons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

// ======================================================
// TYPES
// ======================================================

type AlertType = "SUCCESS" | "ERROR" | "WARNING" | "GENERAL";

interface UserProfile {
  id: string;
  clerkId: string;
  age: number | null;
  heightCm: number | null;
  weightKg: number | null;
  targetWeightKg: number | null;
  fitnessGoal: string | null;
  weeklyWorkoutGoal: number | null;
}

interface ProfileForm {
  age: string;
  heightCm: string;
  weightKg: string;
  targetWeightKg: string;
  fitnessGoal: string;
  weeklyWorkoutGoal: number;
}

interface ProfileResponse {
  userProfile: UserProfile | null;
}

interface FitnessGoalsResponse {
  __type: {
    enumValues: {
      name: string;
    }[];
  } | null;
}

interface ProfileMutationResponse {
  upsertUserProfile: UserProfile;
}

interface NumberFieldProps {
  label: string;
  value: string;
  placeholder: string;
  unit: string;
  integer?: boolean;
  disabled?: boolean;
  onChange: (value: string) => void;
}

// ======================================================
// GRAPHQL QUERIES
// ======================================================

const PROFILE_FIELDS = `
  id
  clerkId
  age
  heightCm
  weightKg
  targetWeightKg
  fitnessGoal
  weeklyWorkoutGoal
`;

const GET_USER_PROFILE = `
  query GetUserProfile($clerkId: String!) {
    userProfile(
      where: { clerkId: $clerkId }
      stage: DRAFT
    ) {
      ${PROFILE_FIELDS}
    }
  }
`;

const GET_FITNESS_GOALS = `
  query GetFitnessGoals {
    __type(name: "FitnessGoal") {
      enumValues {
        name
      }
    }
  }
`;

const SAVE_USER_PROFILE = `
  mutation SaveUserProfile(
    $clerkId: String!
    $create: UserProfileCreateInput!
    $update: UserProfileUpdateInput!
  ) {
    upsertUserProfile(
      where: { clerkId: $clerkId }
      upsert: {
        create: $create
        update: $update
      }
    ) {
      ${PROFILE_FIELDS}
    }
  }
`;

// Account cleanup for the existing private prototype.
// Production: perform this operation in a trusted, authenticated function.
const GET_ACCOUNT_RECORDS = `
  query GetAccountRecords($clerkId: String!, $stage: Stage!) {
    workouts(where: { clerkId: $clerkId }, stage: $stage, first: 100) {
      id
      clerkId
    }
    userProfile(where: { clerkId: $clerkId }, stage: $stage) {
      id
      clerkId
    }
  }
`;

const DELETE_WORKOUT = `
  mutation DeleteAccountWorkout($id: ID!) {
    deleteWorkout(where: { id: $id }) { id }
  }
`;

const DELETE_PROFILE = `
  mutation DeleteAccountProfile($id: ID!) {
    deleteUserProfile(where: { id: $id }) { id }
  }
`;

type AccountRecord = { id: string; clerkId: string };
type AccountRecords = {
  workouts: AccountRecord[];
  userProfile: AccountRecord | null;
};

const deleteAssociatedData = async (
  clerkId: string,
  assertActiveUser: () => void,
) => {
  const deletedIds = new Set<string>();
  const wait = (ms: number) =>
    new Promise<void>((resolve) => setTimeout(resolve, ms));
  for (const stage of ["DRAFT", "PUBLISHED"] as const) {
    let staleReads = 0;
    while (true) {
      assertActiveUser();
      const records = await hygraphRequest<AccountRecords>(
        GET_ACCOUNT_RECORDS,
        { clerkId, stage },
      );
      if (
        !Array.isArray(records.workouts) ||
        (records.userProfile !== null && !records.userProfile?.id)
      ) {
        throw new Error("Unable to verify account records.");
      }
      const entries = [
        ...records.workouts,
        ...(records.userProfile ? [records.userProfile] : []),
      ];
      if (entries.some((entry) => !entry.id || entry.clerkId !== clerkId)) {
        throw new Error("Account ownership mismatch.");
      }
      if (!entries.length) break;
      const pending = records.workouts.length ? records.workouts : entries;
      let progress = false;
      for (const entry of pending) {
        if (deletedIds.has(entry.id)) continue;
        assertActiveUser();
        if (records.workouts.length) {
          await hygraphRequest(DELETE_WORKOUT, { id: entry.id });
        } else {
          await hygraphRequest(DELETE_PROFILE, { id: entry.id });
        }
        deletedIds.add(entry.id);
        progress = true;
      }
      staleReads = progress ? 0 : staleReads + 1;
      if (staleReads >= 7) {
        throw new Error(
          `Hygraph still returns account records in ${stage}. Check the Content API and retry.`,
        );
      }
      await wait(Math.min(500 * 2 ** staleReads, 4000));
    }
  }
  for (const stage of ["DRAFT", "PUBLISHED"] as const) {
    assertActiveUser();
    const records = await hygraphRequest<AccountRecords>(GET_ACCOUNT_RECORDS, {
      clerkId,
      stage,
    });
    if (
      !Array.isArray(records.workouts) ||
      records.workouts.length ||
      records.userProfile !== null
    ) {
      throw new Error(
        `Account data remains in ${stage}. Please retry deletion.`,
      );
    }
  }
};

// ======================================================
// CONSTANTS
// ======================================================

const GREEN = "#166534";
const LIGHT_GREEN = "#F0FDF4";
const BORDER = "#E5E5E5";
const BACKGROUND = "#F5F6F5";

const INITIAL_FORM: ProfileForm = {
  age: "",
  heightCm: "",
  weightKg: "",
  targetWeightKg: "",
  fitnessGoal: "",
  weeklyWorkoutGoal: 3,
};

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

const profileToForm = (profile: UserProfile | null): ProfileForm => {
  if (!profile) {
    return { ...INITIAL_FORM };
  }

  return {
    age: profile.age?.toString() ?? "",
    heightCm: profile.heightCm?.toString() ?? "",
    weightKg: profile.weightKg?.toString() ?? "",
    targetWeightKg: profile.targetWeightKg?.toString() ?? "",
    fitnessGoal: profile.fitnessGoal ?? "",
    weeklyWorkoutGoal: profile.weeklyWorkoutGoal ?? 3,
  };
};

const getErrorMessage = (error: unknown, fallback: string) => {
  const err = error as {
    errors?: {
      message?: string;
      longMessage?: string;
    }[];
    message?: string;
  } | null;

  return (
    err?.errors?.[0]?.longMessage ||
    err?.errors?.[0]?.message ||
    err?.message ||
    fallback
  );
};

const getGoalIcon = (
  goal: string,
): keyof typeof MaterialCommunityIcons.glyphMap => {
  const value = goal.toLowerCase();

  if (
    value.includes("lose") ||
    value.includes("loss") ||
    value.includes("fat")
  ) {
    return "trending-down";
  }

  if (value.includes("muscle") || value.includes("gain")) {
    return "dumbbell";
  }

  if (value.includes("strength")) {
    return "weight-lifter";
  }

  if (value.includes("endurance")) {
    return "run";
  }

  return "heart-pulse";
};

// ======================================================
// REUSABLE NUMBER INPUT
// ======================================================

const NumberField = ({
  label,
  value,
  placeholder,
  unit,
  integer = false,
  disabled = false,
  onChange,
}: NumberFieldProps) => {
  const handleChange = (text: string) => {
    const normalized = text.replace(",", ".");

    const pattern = integer ? /^\d*$/ : /^\d*\.?\d*$/;

    if (pattern.test(normalized)) {
      onChange(normalized);
    }
  };

  return (
    <View style={styles.fieldContainer}>
      <Text style={styles.fieldLabel}>{label}</Text>

      <View style={styles.inputContainer}>
        <TextInput
          style={styles.input}
          value={value}
          placeholder={placeholder}
          placeholderTextColor="#A3A3A3"
          keyboardType={integer ? "number-pad" : "decimal-pad"}
          maxLength={integer ? 3 : 7}
          editable={!disabled}
          onChangeText={handleChange}
        />

        <Text style={styles.inputUnit}>{unit}</Text>
      </View>
    </View>
  );
};

// ======================================================
// PROFILE SCREEN
// ======================================================

const Profile = () => {
  const { user, isLoaded } = useUser();
  const { signOut } = useClerk();
  const { bottom } = useSafeAreaInsets();

  const userId = user?.id;

  // ====================================================
  // FITNESS PROFILE STATES
  // ====================================================

  const [profile, setProfile] = useState<UserProfile | null>(null);

  const [form, setForm] = useState<ProfileForm>({
    ...INITIAL_FORM,
  });

  const [fitnessGoals, setFitnessGoals] = useState<string[]>([]);

  const [loadedUserId, setLoadedUserId] = useState<string | null>(null);

  // ====================================================
  // ACCOUNT EDITING STATES
  // ====================================================

  const [showEditProfile, setShowEditProfile] = useState(false);

  const [firstName, setFirstName] = useState("");

  const [lastName, setLastName] = useState("");

  const [updatingName, setUpdatingName] = useState(false);

  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  // ====================================================
  // LOADING STATES
  // ====================================================

  const [loading, setLoading] = useState(true);

  const [refreshing, setRefreshing] = useState(false);

  const [saving, setSaving] = useState(false);

  const [signingOut, setSigningOut] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);

  const [error, setError] = useState<string | null>(null);

  // ====================================================
  // ALERT STATE
  // ====================================================

  const [alert, setAlert] = useState<{
    message: string;
    type: AlertType;
    id: number;
  }>({
    message: "",
    type: "GENERAL",
    id: 0,
  });

  // ====================================================
  // REFS
  // ====================================================

  const requestRef = useRef<AbortController | null>(null);

  const savingRef = useRef(false);

  const accountUpdateRef = useRef(false);

  const signingOutRef = useRef(false);

  const mountedRef = useRef(true);

  const activeUserRef = useRef(userId);

  activeUserRef.current = userId;

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
      requestRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    setShowEditProfile(false);
    setFirstName("");
    setLastName("");
  }, [userId]);

  // ====================================================
  // DERIVED ACCOUNT INFORMATION
  // ====================================================

  const fullName = user?.fullName?.trim() || user?.firstName || "GRIND Member";

  const email = user?.primaryEmailAddress?.emailAddress || "No email available";

  const initials = fullName
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word.charAt(0))
    .join("")
    .toUpperCase();

  const joinedDate = user?.createdAt
    ? new Date(user.createdAt).toLocaleDateString("en-IN", {
        month: "long",
        year: "numeric",
      })
    : null;

  const isBusy =
    saving ||
    signingOut ||
    updatingName ||
    uploadingPhoto ||
    refreshing ||
    deletingAccount;

  const hasChanges =
    JSON.stringify(form) !== JSON.stringify(profileToForm(profile));

  // ====================================================
  // ALERT HELPER
  // ====================================================

  const showAlert = (message: string, type: AlertType) => {
    if (!mountedRef.current) return;

    setAlert((prev) => ({
      message,
      type,
      id: prev.id + 1,
    }));
  };

  // ====================================================
  // FETCH FITNESS PROFILE
  // ====================================================

  const fetchProfile = useCallback(
    async (isRefreshing = false) => {
      if (!isLoaded || savingRef.current || accountUpdateRef.current) {
        return;
      }

      requestRef.current?.abort();

      if (!userId) {
        setProfile(null);
        setForm({ ...INITIAL_FORM });
        setFitnessGoals([]);
        setLoadedUserId(null);
        setLoading(false);
        setRefreshing(false);
        setError(null);
        return;
      }

      const controller = new AbortController();

      requestRef.current = controller;

      try {
        setError(null);
        setLoading(!isRefreshing);
        setRefreshing(isRefreshing);

        const [profileData, goalsData] = await Promise.all([
          hygraphRequest<ProfileResponse>(
            GET_USER_PROFILE,
            {
              clerkId: userId,
            },
            controller.signal,
          ),

          hygraphRequest<FitnessGoalsResponse>(
            GET_FITNESS_GOALS,
            {},
            controller.signal,
          ),
        ]);

        if (controller.signal.aborted || activeUserRef.current !== userId) {
          return;
        }

        const fetchedProfile = profileData.userProfile;

        if (fetchedProfile && fetchedProfile.clerkId !== userId) {
          throw new Error("Profile ownership mismatch.");
        }

        const goals =
          goalsData.__type?.enumValues.map((item) => item.name) ?? [];

        if (goals.length === 0) {
          throw new Error("Fitness goal options are unavailable.");
        }

        setProfile(fetchedProfile);
        setForm(profileToForm(fetchedProfile));
        setFitnessGoals(goals);
        setLoadedUserId(userId);
      } catch (error) {
        if (controller.signal.aborted) {
          return;
        }

        console.error("Profile fetch error:", error);

        setError(getErrorMessage(error, "Unable to load your profile."));
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [isLoaded, userId],
  );

  // Refresh when the screen comes into focus

  useFocusEffect(
    useCallback(() => {
      fetchProfile();

      return () => {
        requestRef.current?.abort();
      };
    }, [fetchProfile]),
  );

  // ====================================================
  // UPDATE FITNESS FORM
  // ====================================================

  const updateField = <K extends keyof ProfileForm>(
    field: K,
    value: ProfileForm[K],
  ) => {
    setForm((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  // ====================================================
  // BMI AND TARGET WEIGHT
  // ====================================================

  const height = Number(form.heightCm);
  const weight = Number(form.weightKg);
  const targetWeight = Number(form.targetWeightKg);

  const bmi =
    height > 0 &&
    weight > 0 &&
    Number.isFinite(height) &&
    Number.isFinite(weight)
      ? weight / Math.pow(height / 100, 2)
      : null;

  const weightDifference =
    weight > 0 &&
    targetWeight > 0 &&
    Number.isFinite(weight) &&
    Number.isFinite(targetWeight)
      ? targetWeight - weight
      : null;

  // ====================================================
  // FITNESS PROFILE VALIDATION
  // ====================================================

  const validateProfile = () => {
    const age = Number(form.age);
    const height = Number(form.heightCm);
    const weight = Number(form.weightKg);
    const target = Number(form.targetWeightKg);

    if (!form.age.trim() || !Number.isInteger(age) || age < 13 || age > 120) {
      showAlert("Enter a valid age between 13 and 120.", "WARNING");

      return false;
    }

    if (
      !form.heightCm.trim() ||
      !Number.isFinite(height) ||
      height < 50 ||
      height > 300
    ) {
      showAlert("Enter a valid height in centimetres.", "WARNING");

      return false;
    }

    if (
      !form.weightKg.trim() ||
      !Number.isFinite(weight) ||
      weight < 20 ||
      weight > 500
    ) {
      showAlert("Enter a valid current weight.", "WARNING");

      return false;
    }

    if (
      !form.targetWeightKg.trim() ||
      !Number.isFinite(target) ||
      target < 20 ||
      target > 500
    ) {
      showAlert("Enter a valid target weight.", "WARNING");

      return false;
    }

    if (!form.fitnessGoal || !fitnessGoals.includes(form.fitnessGoal)) {
      showAlert("Please select a fitness goal.", "WARNING");

      return false;
    }

    if (
      !Number.isInteger(form.weeklyWorkoutGoal) ||
      form.weeklyWorkoutGoal < 1 ||
      form.weeklyWorkoutGoal > 7
    ) {
      showAlert("Select between 1 and 7 workout days.", "WARNING");

      return false;
    }

    return true;
  };

  // ====================================================
  // SAVE FITNESS PROFILE TO HYGRAPH
  // ====================================================

  const handleSaveProfile = async () => {
    if (
      savingRef.current ||
      accountUpdateRef.current ||
      signingOutRef.current ||
      refreshing
    ) {
      return;
    }

    if (!userId) {
      showAlert("Please sign in to update your profile.", "ERROR");

      return;
    }

    if (loadedUserId !== userId) return;

    if (!validateProfile()) return;

    Keyboard.dismiss();

    requestRef.current?.abort();

    savingRef.current = true;
    setSaving(true);

    try {
      const profileData = {
        age: Number(form.age),

        heightCm: Number(form.heightCm),

        weightKg: Number(form.weightKg),

        targetWeightKg: Number(form.targetWeightKg),

        fitnessGoal: form.fitnessGoal,

        weeklyWorkoutGoal: form.weeklyWorkoutGoal,
      };

      const data = await hygraphRequest<ProfileMutationResponse>(
        SAVE_USER_PROFILE,
        {
          clerkId: userId,

          create: {
            clerkId: userId,
            ...profileData,
          },

          update: profileData,
        },
      );

      const savedProfile = data.upsertUserProfile;

      if (!savedProfile?.id || savedProfile.clerkId !== userId) {
        throw new Error("Unable to save your profile.");
      }

      if (!mountedRef.current || activeUserRef.current !== userId) {
        return;
      }

      setProfile(savedProfile);
      setForm(profileToForm(savedProfile));

      showAlert(
        profile
          ? "Profile updated successfully!"
          : "Profile created successfully!",
        "SUCCESS",
      );
    } catch (error) {
      console.error("Profile saving error:", error);

      if (activeUserRef.current === userId) {
        showAlert(
          getErrorMessage(error, "Unable to save your profile."),
          "ERROR",
        );
      }
    } finally {
      savingRef.current = false;

      if (mountedRef.current) {
        setSaving(false);
      }
    }
  };

  // ====================================================
  // OPEN EDIT ACCOUNT MODAL
  // ====================================================

  const handleOpenEditProfile = () => {
    if (!user || isBusy || accountUpdateRef.current) {
      return;
    }

    setFirstName(user.firstName ?? "");
    setLastName(user.lastName ?? "");

    setShowEditProfile(true);
  };

  // ====================================================
  // UPDATE CLERK USER NAME
  // ====================================================

  const handleUpdateName = async () => {
    if (
      !user ||
      accountUpdateRef.current ||
      savingRef.current ||
      signingOutRef.current
    ) {
      return;
    }

    if (!firstName.trim()) {
      Alert.alert("Invalid Name", "Please enter your first name.");

      return;
    }

    const currentUserId = user.id;

    accountUpdateRef.current = true;
    setUpdatingName(true);

    Keyboard.dismiss();

    try {
      await user.update({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
      });

      if (!mountedRef.current || activeUserRef.current !== currentUserId) {
        return;
      }

      setShowEditProfile(false);

      showAlert("Name updated successfully!", "SUCCESS");
    } catch (error) {
      console.error("Name update error:", error);

      if (mountedRef.current && activeUserRef.current === currentUserId) {
        Alert.alert(
          "Unable to Update Name",
          getErrorMessage(error, "Please try again."),
        );
      }
    } finally {
      accountUpdateRef.current = false;

      if (mountedRef.current) {
        setUpdatingName(false);
      }
    }
  };

  // ====================================================
  // SELECT AND UPLOAD PROFILE PHOTO
  // ====================================================

  const handleUpdateProfilePhoto = async () => {
    if (
      !user ||
      accountUpdateRef.current ||
      savingRef.current ||
      signingOutRef.current
    ) {
      return;
    }

    const currentUserId = user.id;

    accountUpdateRef.current = true;
    setUploadingPhoto(true);

    try {
      const permission =
        await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (!permission.granted) {
        showAlert("Please allow photo library access.", "WARNING");

        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.5,
        base64: true,
      });

      if (result.canceled) return;

      const selectedImage = result.assets[0];

      if (!selectedImage?.base64) {
        throw new Error("Unable to process the selected image.");
      }

      if (!mountedRef.current || activeUserRef.current !== currentUserId) {
        return;
      }

      const imageData = `data:image/jpeg;base64,${selectedImage.base64}`;

      await user.setProfileImage({
        file: imageData,
      });

      await user.reload();

      if (activeUserRef.current === currentUserId) {
        showAlert("Profile photo updated successfully!", "SUCCESS");
      }
    } catch (error) {
      console.error("Profile photo error:", error);

      if (activeUserRef.current === currentUserId) {
        showAlert(
          getErrorMessage(error, "Unable to update profile photo."),
          "ERROR",
        );
      }
    } finally {
      accountUpdateRef.current = false;

      if (mountedRef.current) {
        setUploadingPhoto(false);
      }
    }
  };

  // ====================================================
  // REMOVE PROFILE PHOTO
  // ====================================================

  const handleRemoveProfilePhoto = () => {
    if (!user || isBusy || accountUpdateRef.current) {
      return;
    }

    const currentUserId = user.id;

    Alert.alert(
      "Remove Profile Photo?",
      "Your profile photo will be replaced with the default avatar.",
      [
        {
          text: "Cancel",
          style: "cancel",
        },
        {
          text: "Remove",
          style: "destructive",

          onPress: async () => {
            if (
              accountUpdateRef.current ||
              savingRef.current ||
              signingOutRef.current ||
              activeUserRef.current !== currentUserId
            ) {
              return;
            }

            accountUpdateRef.current = true;

            setUploadingPhoto(true);

            try {
              await user.setProfileImage({
                file: null,
              });

              await user.reload();

              if (activeUserRef.current === currentUserId) {
                showAlert("Profile photo removed.", "SUCCESS");
              }
            } catch (error) {
              if (activeUserRef.current === currentUserId) {
                showAlert(
                  getErrorMessage(error, "Unable to remove profile photo."),
                  "ERROR",
                );
              }
            } finally {
              accountUpdateRef.current = false;

              if (mountedRef.current) {
                setUploadingPhoto(false);
              }
            }
          },
        },
      ],
    );
  };

  // ====================================================
  // PROFILE PHOTO OPTIONS
  // ====================================================

  const handlePhotoOptions = () => {
    if (!user || isBusy || accountUpdateRef.current) {
      return;
    }

    if (user.hasImage) {
      Alert.alert("Profile Photo", "Manage your profile picture.", [
        {
          text: "Change Photo",
          onPress: handleUpdateProfilePhoto,
        },
        {
          text: "Remove Photo",
          style: "destructive",
          onPress: handleRemoveProfilePhoto,
        },
        {
          text: "Cancel",
          style: "cancel",
        },
      ]);
    } else {
      handleUpdateProfilePhoto();
    }
  };

  // ====================================================
  // DISCARD FITNESS PROFILE CHANGES
  // ====================================================

  const handleReset = () => {
    Alert.alert(
      "Discard Changes?",
      "Your unsaved profile changes will be lost.",
      [
        {
          text: "Cancel",
          style: "cancel",
        },
        {
          text: "Discard",
          style: "destructive",

          onPress: () => {
            setForm(profileToForm(profile));

            showAlert("Changes discarded.", "GENERAL");
          },
        },
      ],
    );
  };

  // ====================================================
  // PULL TO REFRESH
  // ====================================================

  const handleRefresh = () => {
    if (isBusy) return;

    if (hasChanges) {
      Alert.alert(
        "Refresh Profile?",
        "Refreshing will discard your unsaved changes.",
        [
          {
            text: "Cancel",
            style: "cancel",
          },
          {
            text: "Refresh",
            onPress: () => fetchProfile(true),
          },
        ],
      );

      return;
    }

    fetchProfile(true);
  };

  // ====================================================
  // SIGN OUT
  // ====================================================

  const handleSignOut = () => {
    if (
      isBusy ||
      accountUpdateRef.current ||
      savingRef.current ||
      signingOutRef.current
    ) {
      return;
    }

    Alert.alert(
      "Sign Out",
      hasChanges
        ? "You have unsaved changes. Are you sure you want to sign out?"
        : "Are you sure you want to sign out of GRIND?",
      [
        {
          text: "Cancel",
          style: "cancel",
        },
        {
          text: "Sign Out",
          style: "destructive",

          onPress: async () => {
            if (
              accountUpdateRef.current ||
              savingRef.current ||
              signingOutRef.current
            ) {
              return;
            }

            signingOutRef.current = true;
            setSigningOut(true);

            try {
              await signOut();
              router.dismissAll();
              router.replace("/(auth)");
            } catch (error) {
              console.error("Sign out error:", error);

              showAlert("Unable to sign out. Please try again.", "ERROR");
            } finally {
              signingOutRef.current = false;

              if (mountedRef.current) {
                setSigningOut(false);
              }
            }
          },
        },
      ],
    );
  };

  // Delete associated Hygraph records before deleting the Clerk account.
  const handleDeleteAccount = () => {
    if (
      !user ||
      isBusy ||
      accountUpdateRef.current ||
      savingRef.current ||
      signingOutRef.current
    )
      return;

    const currentUserId = user.id;
    Alert.alert(
      "Delete Account?",
      "Your account, fitness profile and workout history will be permanently deleted. This cannot be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete Account",
          style: "destructive",
          onPress: async () => {
            if (
              activeUserRef.current !== currentUserId ||
              accountUpdateRef.current ||
              savingRef.current ||
              signingOutRef.current
            )
              return;

            accountUpdateRef.current = true;
            setDeletingAccount(true);
            Keyboard.dismiss();
            try {
              requestRef.current?.abort();
              const assertActiveUser = () => {
                if (activeUserRef.current !== currentUserId) {
                  throw new Error("Account changed. Deletion stopped.");
                }
              };
              await deleteAssociatedData(currentUserId, assertActiveUser);
              assertActiveUser();
              await user.delete();
              router.dismissAll();
              router.replace("/(auth)");
            } catch (error) {
              showAlert(
                getErrorMessage(
                  error,
                  "Deletion incomplete. Some data may already be removed. Please retry.",
                ),
                "ERROR",
              );
              return;
            } finally {
              accountUpdateRef.current = false;
              if (mountedRef.current) setDeletingAccount(false);
            }
          },
        },
      ],
    );
  };

  // ====================================================
  // SCREEN UI
  // ====================================================

  return (
    <SafeAreaView style={styles.container}>
      {/* Screen Header */}

      <TouchableOpacity
        style={{
          backgroundColor: "#F0FDF4",
          borderRadius: 18,
          height: 50,
          width: 50,
          alignItems: "center",
          justifyContent: "center",
        }}
        disabled={deletingAccount}
        onPress={() => router.canGoBack() && router.back()}
      >
        <MaterialCommunityIcons name="arrow-left" size={24} color={"#166534"} />
      </TouchableOpacity>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.heading}>Profile</Text>

          <Text style={styles.subHeading}>
            Become a better version of yourself.
          </Text>
        </View>

        <View style={styles.headerIcon}>
          <Feather name="user" size={26} color={GREEN} />
        </View>
      </View>

      {!isLoaded || loading ? (
        // Loading State

        <View style={styles.stateContainer}>
          <ActivityIndicator size="large" color={GREEN} />

          <Text style={styles.stateDescription}>Loading your profile...</Text>
        </View>
      ) : !userId ? (
        // Unauthenticated State

        <View style={styles.stateContainer}>
          <Feather name="user" size={42} color={GREEN} />

          <Text style={styles.stateHeading}>Sign in required</Text>

          <Text style={styles.stateDescription}>
            Sign in to manage your profile.
          </Text>
        </View>
      ) : loadedUserId !== userId ? (
        // Error State

        <View style={styles.stateContainer}>
          <View style={styles.stateIcon}>
            <Feather name="wifi-off" size={32} color="#737373" />
          </View>

          <Text style={styles.stateHeading}>Unable to load profile</Text>

          <Text style={styles.stateDescription}>
            {error || "Please try again."}
          </Text>

          <TouchableOpacity
            style={styles.retryButton}
            onPress={() => fetchProfile()}
          >
            <Feather name="refresh-cw" size={17} color="white" />

            <Text style={styles.buttonText}>Try Again</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.scrollContent}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={handleRefresh}
                enabled={!isBusy}
                tintColor={GREEN}
                colors={[GREEN]}
              />
            }
          >
            {/* Refresh Error */}

            {error && (
              <View style={styles.errorBanner}>
                <Feather name="alert-circle" size={18} color="#DC2626" />

                <Text style={styles.errorText}>{error}</Text>
              </View>
            )}

            {/* ====================================== */}
            {/* ACCOUNT PROFILE CARD                   */}
            {/* ====================================== */}

            <View style={styles.profileCard}>
              <View style={styles.avatarWrapper}>
                <TouchableOpacity
                  activeOpacity={0.85}
                  disabled={isBusy}
                  onPress={handlePhotoOptions}
                  accessibilityLabel="Change profile photo"
                >
                  {user?.imageUrl ? (
                    <Image
                      source={{
                        uri: user.imageUrl,
                      }}
                      style={styles.avatar}
                    />
                  ) : (
                    <View style={styles.avatar}>
                      <Text style={styles.initials}>{initials}</Text>
                    </View>
                  )}

                  {/* Photo Upload Loading */}

                  {uploadingPhoto && (
                    <View style={styles.avatarLoadingOverlay}>
                      <ActivityIndicator size="small" color="white" />
                    </View>
                  )}

                  {/* Camera Button */}

                  <View style={styles.cameraButton}>
                    <Feather name="camera" size={17} color={GREEN} />
                  </View>
                </TouchableOpacity>
              </View>

              <Text style={styles.profileName}>{fullName}</Text>

              <Text style={styles.profileEmail}>{email}</Text>

              <View style={styles.memberBadge}>
                <MaterialCommunityIcons
                  name="shield-check-outline"
                  size={15}
                  color="#DCFCE7"
                />

                <Text style={styles.memberText}>GRIND MEMBER</Text>
              </View>

              {joinedDate && (
                <Text style={styles.joinedText}>Member since {joinedDate}</Text>
              )}

              {/* Edit Profile Button */}

              <TouchableOpacity
                style={[
                  styles.editProfileButton,
                  isBusy && styles.disabledButton,
                ]}
                activeOpacity={0.8}
                disabled={isBusy}
                onPress={handleOpenEditProfile}
              >
                <Feather name="edit-3" size={16} color="white" />

                <Text style={styles.editProfileButtonText}>Edit Profile</Text>
              </TouchableOpacity>
            </View>

            {/* New Profile Notice */}

            {!profile && (
              <View style={styles.welcomeCard}>
                <Feather name="info" size={22} color={GREEN} />

                <View style={{ flex: 1, gap: 5 }}>
                  <Text style={styles.welcomeTitle}>Complete your profile</Text>

                  <Text style={styles.welcomeText}>
                    Add your body measurements and fitness goals to personalize
                    your fitness journey.
                  </Text>
                </View>
              </View>
            )}

            {/* ====================================== */}
            {/* BODY MEASUREMENTS                      */}
            {/* ====================================== */}

            <View style={styles.sectionHeader}>
              <Feather name="activity" size={21} color={GREEN} />

              <Text style={styles.sectionHeading}>Body Measurements</Text>
            </View>

            <View style={styles.card}>
              <View style={styles.inputRow}>
                <NumberField
                  label="Age"
                  value={form.age}
                  placeholder="23"
                  unit="yrs"
                  integer
                  disabled={isBusy}
                  onChange={(value) => updateField("age", value)}
                />

                <NumberField
                  label="Height"
                  value={form.heightCm}
                  placeholder="175"
                  unit="cm"
                  disabled={isBusy}
                  onChange={(value) => updateField("heightCm", value)}
                />
              </View>

              <View style={styles.inputRow}>
                <NumberField
                  label="Current Weight"
                  value={form.weightKg}
                  placeholder="70"
                  unit="kg"
                  disabled={isBusy}
                  onChange={(value) => updateField("weightKg", value)}
                />

                <NumberField
                  label="Target Weight"
                  value={form.targetWeightKg}
                  placeholder="65"
                  unit="kg"
                  disabled={isBusy}
                  onChange={(value) => updateField("targetWeightKg", value)}
                />
              </View>

              <View style={styles.divider} />

              {/* BMI Card */}

              <View style={styles.bmiCard}>
                <View style={{ flex: 1, gap: 5 }}>
                  <Text style={styles.bmiLabel}>Body Mass Index</Text>

                  <Text style={styles.bmiValue}>
                    {bmi !== null ? bmi.toFixed(1) : "--"}
                  </Text>

                  <Text style={styles.bmiDescription}>
                    Calculated from your height and weight.
                  </Text>
                </View>

                <View style={styles.bmiIcon}>
                  <MaterialCommunityIcons
                    name="scale-bathroom"
                    size={32}
                    color={GREEN}
                  />
                </View>
              </View>

              {/* Target Weight Card */}

              {weightDifference !== null && (
                <View style={styles.targetCard}>
                  <Feather name="target" size={22} color={GREEN} />

                  <View style={{ flex: 1, gap: 4 }}>
                    <Text style={styles.targetTitle}>Target Weight</Text>

                    <Text style={styles.targetText}>
                      {Math.abs(weightDifference) < 0.05
                        ? "Current weight matches your target."
                        : `${Math.abs(weightDifference).toFixed(1)} kg to ${
                            weightDifference < 0 ? "lose" : "gain"
                          } to reach your target.`}
                    </Text>
                  </View>
                </View>
              )}
            </View>

            {/* ====================================== */}
            {/* FITNESS GOALS                          */}
            {/* ====================================== */}

            <View style={styles.sectionHeader}>
              <Feather name="target" size={21} color={GREEN} />

              <Text style={styles.sectionHeading}>Fitness Goals</Text>
            </View>

            <View style={styles.card}>
              <Text style={styles.cardHeading}>What is your fitness goal?</Text>

              <Text style={styles.cardDescription}>
                Choose what you want to achieve through your training.
              </Text>

              <View style={styles.goalOptions}>
                {fitnessGoals.map((goal) => {
                  const isSelected = form.fitnessGoal === goal;

                  return (
                    <TouchableOpacity
                      key={goal}
                      style={[
                        styles.goalOption,
                        isSelected && styles.selectedGoalOption,
                      ]}
                      activeOpacity={0.8}
                      disabled={isBusy}
                      accessibilityRole="radio"
                      accessibilityState={{
                        checked: isSelected,
                      }}
                      onPress={() => updateField("fitnessGoal", goal)}
                    >
                      <View
                        style={[
                          styles.goalIcon,
                          isSelected && styles.selectedGoalIcon,
                        ]}
                      >
                        <MaterialCommunityIcons
                          name={getGoalIcon(goal)}
                          size={23}
                          color={GREEN}
                        />
                      </View>

                      <Text
                        style={[
                          styles.goalText,
                          isSelected && styles.selectedGoalText,
                        ]}
                      >
                        {formatLabel(goal)}
                      </Text>

                      <Feather
                        name={isSelected ? "check-circle" : "circle"}
                        size={21}
                        color={isSelected ? GREEN : "#A3A3A3"}
                      />
                    </TouchableOpacity>
                  );
                })}
              </View>

              <View style={styles.divider} />

              {/* Weekly Workout Goal */}

              <Text style={styles.cardHeading}>Weekly Workout Goal</Text>

              <Text style={styles.cardDescription}>
                How many days do you want to train each week?
              </Text>

              <View style={styles.stepper}>
                <TouchableOpacity
                  style={[
                    styles.stepperButton,
                    form.weeklyWorkoutGoal <= 1 && styles.disabledButton,
                  ]}
                  disabled={isBusy || form.weeklyWorkoutGoal <= 1}
                  accessibilityLabel="Decrease weekly workout goal"
                  onPress={() =>
                    setForm((prev) => ({
                      ...prev,
                      weeklyWorkoutGoal: Math.max(
                        1,
                        prev.weeklyWorkoutGoal - 1,
                      ),
                    }))
                  }
                >
                  <Feather name="minus" size={25} color={GREEN} />
                </TouchableOpacity>

                <View style={styles.stepperValue}>
                  <Text style={styles.weeklyValue}>
                    {form.weeklyWorkoutGoal}
                  </Text>

                  <Text style={styles.weeklyLabel}>
                    {form.weeklyWorkoutGoal === 1 ? "day" : "days"} / week
                  </Text>
                </View>

                <TouchableOpacity
                  style={[
                    styles.stepperButton,
                    form.weeklyWorkoutGoal >= 7 && styles.disabledButton,
                  ]}
                  disabled={isBusy || form.weeklyWorkoutGoal >= 7}
                  accessibilityLabel="Increase weekly workout goal"
                  onPress={() =>
                    setForm((prev) => ({
                      ...prev,
                      weeklyWorkoutGoal: Math.min(
                        7,
                        prev.weeklyWorkoutGoal + 1,
                      ),
                    }))
                  }
                >
                  <Feather name="plus" size={25} color={GREEN} />
                </TouchableOpacity>
              </View>

              <View style={styles.weeklyIndicator}>
                {Array.from({ length: 7 }, (_, index) => (
                  <View
                    key={index}
                    style={[
                      styles.dayIndicator,
                      index < form.weeklyWorkoutGoal &&
                        styles.activeDayIndicator,
                    ]}
                  />
                ))}
              </View>

              <Text style={styles.weeklyHint}>
                Your planned training frequency
              </Text>
            </View>

            {/* ====================================== */}
            {/* SAVE FITNESS PROFILE                   */}
            {/* ====================================== */}

            <TouchableOpacity
              style={[
                styles.saveButton,
                (isBusy || (!!profile && !hasChanges)) && styles.disabledButton,
              ]}
              activeOpacity={0.8}
              disabled={isBusy || (!!profile && !hasChanges)}
              onPress={handleSaveProfile}
            >
              {saving ? (
                <ActivityIndicator size="small" color="white" />
              ) : (
                <Feather name="save" size={21} color="white" />
              )}

              <Text style={styles.buttonText}>
                {saving
                  ? "Saving Profile..."
                  : profile
                    ? "Save Changes"
                    : "Create Profile"}
              </Text>
            </TouchableOpacity>

            {hasChanges && !saving && (
              <TouchableOpacity
                style={styles.discardButton}
                disabled={isBusy}
                onPress={handleReset}
              >
                <Feather name="rotate-ccw" size={15} color="#737373" />

                <Text style={styles.discardText}>Discard Changes</Text>
              </TouchableOpacity>
            )}

            {/* ====================================== */}
            {/* ACCOUNT INFORMATION                    */}
            {/* ====================================== */}

            <View style={styles.sectionHeader}>
              <Feather name="settings" size={21} color={GREEN} />

              <Text style={styles.sectionHeading}>Account</Text>
            </View>

            <View style={styles.accountCard}>
              {/* Full Name */}

              <TouchableOpacity
                style={styles.accountRow}
                activeOpacity={0.8}
                disabled={isBusy}
                onPress={handleOpenEditProfile}
              >
                <View style={styles.accountIcon}>
                  <Feather name="user" size={19} color={GREEN} />
                </View>

                <View style={styles.accountInfo}>
                  <Text style={styles.accountLabel}>Full Name</Text>

                  <Text style={styles.accountValue}>{fullName}</Text>
                </View>

                <Feather name="edit-2" size={17} color={GREEN} />
              </TouchableOpacity>

              <View style={styles.accountDivider} />

              {/* Email Address */}

              <View style={styles.accountRow}>
                <View style={styles.accountIcon}>
                  <Feather name="mail" size={19} color={GREEN} />
                </View>

                <View style={styles.accountInfo}>
                  <Text style={styles.accountLabel}>Email Address</Text>

                  <Text style={styles.accountValue}>{email}</Text>
                </View>
              </View>

              <View style={styles.accountDivider} />

              {/* Profile Photo */}

              <TouchableOpacity
                style={styles.accountRow}
                activeOpacity={0.8}
                disabled={isBusy}
                onPress={handlePhotoOptions}
              >
                <View style={styles.accountIcon}>
                  <Feather name="image" size={19} color={GREEN} />
                </View>

                <View style={styles.accountInfo}>
                  <Text style={styles.accountLabel}>Profile Photo</Text>

                  <Text style={styles.accountValue}>
                    {user?.hasImage
                      ? "Change profile photo"
                      : "Add profile photo"}
                  </Text>
                </View>

                <Feather name="chevron-right" size={20} color="#737373" />
              </TouchableOpacity>

              <View style={styles.accountDivider} />

              {/* Member Since */}

              <View style={styles.accountRow}>
                <View style={styles.accountIcon}>
                  <Feather name="calendar" size={19} color={GREEN} />
                </View>

                <View style={styles.accountInfo}>
                  <Text style={styles.accountLabel}>Member Since</Text>

                  <Text style={styles.accountValue}>
                    {joinedDate || "Not available"}
                  </Text>
                </View>
              </View>

              <View style={styles.accountDivider} />

              {/* Clerk User ID */}

              <View style={styles.accountRow}>
                <View style={styles.accountIcon}>
                  <Feather name="shield" size={19} color={GREEN} />
                </View>

                <View style={styles.accountInfo}>
                  <Text style={styles.accountLabel}>User ID</Text>

                  <Text style={styles.userIdText} selectable>
                    {userId}
                  </Text>
                </View>
              </View>
            </View>

            {/* ====================================== */}
            {/* SIGN OUT                               */}
            {/* ====================================== */}

            <TouchableOpacity
              style={[styles.signOutButton, isBusy && styles.disabledButton]}
              activeOpacity={0.8}
              disabled={isBusy}
              onPress={handleSignOut}
            >
              {signingOut ? (
                <ActivityIndicator size="small" color="#DC2626" />
              ) : (
                <Feather name="log-out" size={21} color="#DC2626" />
              )}

              <Text style={styles.signOutText}>
                {signingOut ? "Signing Out..." : "Sign Out"}
              </Text>

              <Feather name="chevron-right" size={21} color="#DC2626" />
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.deleteAccountButton,
                isBusy && styles.disabledButton,
              ]}
              activeOpacity={0.8}
              disabled={isBusy}
              accessibilityRole="button"
              onPress={handleDeleteAccount}
            >
              {deletingAccount ? (
                <ActivityIndicator size="small" color="#DC2626" />
              ) : (
                <Feather name="trash-2" size={21} color="#DC2626" />
              )}
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={styles.signOutText}>
                  {deletingAccount ? "Deleting Account..." : "Delete Account"}
                </Text>
                <Text style={styles.deleteAccountDescription}>
                  Permanently delete your account and fitness data.
                </Text>
              </View>
              <Feather name="chevron-right" size={21} color="#DC2626" />
            </TouchableOpacity>

            {/* Footer */}

            <View style={styles.footer}>
              <Text style={styles.footerBrand}>GRIND</Text>

              <Text style={styles.footerTagline}>
                Discipline. Consistency. Progress.
              </Text>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      )}

      {/* ============================================ */}
      {/* EDIT ACCOUNT PROFILE MODAL                   */}
      {/* ============================================ */}

      <Modal
        visible={showEditProfile}
        transparent
        animationType="slide"
        statusBarTranslucent
        onRequestClose={() => {
          if (!updatingName) {
            setShowEditProfile(false);
          }
        }}
      >
        <KeyboardAvoidingView
          style={styles.editModalOverlay}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          {/* Modal Backdrop */}

          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            activeOpacity={1}
            disabled={updatingName}
            onPress={() => setShowEditProfile(false)}
          />

          {/* Modal Content */}

          <View
            style={[
              styles.editModalContent,
              {
                paddingBottom: Math.max(bottom + 16, 28),
              },
            ]}
          >
            <View style={styles.modalHandle} />

            <ScrollView
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.modalScrollContent}
            >
              {/* Modal Header */}

              <View style={styles.editModalHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.editModalHeading}>Edit Profile</Text>

                  <Text style={styles.editModalDescription}>
                    Update your personal information.
                  </Text>
                </View>

                <TouchableOpacity
                  style={styles.modalCloseButton}
                  disabled={updatingName}
                  onPress={() => setShowEditProfile(false)}
                >
                  <Feather name="x" size={23} color="#525252" />
                </TouchableOpacity>
              </View>

              {/* Modal Avatar */}

              <View style={styles.modalAvatarSection}>
                {user?.imageUrl ? (
                  <Image
                    source={{
                      uri: user.imageUrl,
                    }}
                    style={styles.modalAvatar}
                  />
                ) : (
                  <View style={styles.modalAvatar}>
                    <Text style={styles.modalInitials}>{initials}</Text>
                  </View>
                )}

                <Text style={styles.modalAccountEmail}>{email}</Text>
              </View>

              {/* First Name */}

              <View style={styles.editField}>
                <Text style={styles.editFieldLabel}>First Name</Text>

                <View style={styles.editInputContainer}>
                  <Feather name="user" size={19} color="#737373" />

                  <TextInput
                    style={styles.editInput}
                    placeholder="Enter your first name"
                    placeholderTextColor="#A3A3A3"
                    value={firstName}
                    onChangeText={setFirstName}
                    editable={!updatingName}
                    autoCapitalize="words"
                    autoCorrect={false}
                    maxLength={64}
                  />
                </View>
              </View>

              {/* Last Name */}

              <View style={styles.editField}>
                <Text style={styles.editFieldLabel}>Last Name</Text>

                <View style={styles.editInputContainer}>
                  <Feather name="user" size={19} color="#737373" />

                  <TextInput
                    style={styles.editInput}
                    placeholder="Enter your last name"
                    placeholderTextColor="#A3A3A3"
                    value={lastName}
                    onChangeText={setLastName}
                    editable={!updatingName}
                    autoCapitalize="words"
                    autoCorrect={false}
                    maxLength={64}
                    returnKeyType="done"
                    onSubmitEditing={Keyboard.dismiss}
                  />
                </View>
              </View>

              {/* Information */}

              <View style={styles.editInfoCard}>
                <Feather name="info" size={18} color={GREEN} />

                <Text style={styles.editInfoText}>
                  Your updated name will be reflected across your GRIND account.
                </Text>
              </View>

              {/* Save Name Button */}

              <TouchableOpacity
                style={[
                  styles.saveButton,
                  updatingName && styles.disabledButton,
                ]}
                activeOpacity={0.8}
                disabled={updatingName}
                onPress={handleUpdateName}
              >
                {updatingName ? (
                  <ActivityIndicator size="small" color="white" />
                ) : (
                  <Feather name="check" size={21} color="white" />
                )}

                <Text style={styles.buttonText}>
                  {updatingName ? "Updating Profile..." : "Save Changes"}
                </Text>
              </TouchableOpacity>

              {/* Cancel Button */}

              <TouchableOpacity
                style={styles.modalCancelButton}
                disabled={updatingName}
                onPress={() => setShowEditProfile(false)}
              >
                <Text style={styles.modalCancelText}>Cancel</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ============================================ */}
      {/* CUSTOM ALERT                                 */}
      {/* ============================================ */}

      {alert.message.length > 0 && (
        <AlertBox
          key={alert.id}
          message={alert.message}
          type={alert.type}
          duration={3000}
          onDismiss={() =>
            setAlert((prev) =>
              prev.id === alert.id
                ? {
                    ...prev,
                    message: "",
                  }
                : prev,
            )
          }
        />
      )}
    </SafeAreaView>
  );
};

export default Profile;

// ======================================================
// STYLES
// ======================================================

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },

  scrollContent: {
    paddingBottom: 32,
    gap: 16,
  },

  // Screen Header

  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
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

  // Profile Card

  profileCard: {
    backgroundColor: GREEN,
    borderRadius: 22,
    padding: 26,
    alignItems: "center",
  },

  avatarWrapper: {
    padding: 4,
    borderRadius: 50,
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.35)",
    marginBottom: 16,
  },

  avatar: {
    width: 86,
    height: 86,
    borderRadius: 43,
    backgroundColor: "white",
    alignItems: "center",
    justifyContent: "center",
  },

  initials: {
    fontSize: 30,
    fontWeight: "700",
    color: GREEN,
  },

  cameraButton: {
    position: "absolute",
    bottom: -2,
    right: -2,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "white",
    borderWidth: 3,
    borderColor: GREEN,
    alignItems: "center",
    justifyContent: "center",
  },

  avatarLoadingOverlay: {
    ...StyleSheet.absoluteFill,
    borderRadius: 43,
    backgroundColor: "rgba(0,0,0,0.5)",
    alignItems: "center",
    justifyContent: "center",
  },

  profileName: {
    fontSize: 24,
    fontWeight: "700",
    color: "white",
    textAlign: "center",
  },

  profileEmail: {
    fontSize: 13,
    color: "#DCFCE7",
    marginTop: 7,
    textAlign: "center",
  },

  memberBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(255,255,255,0.12)",
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 99,
    marginTop: 16,
  },

  memberText: {
    fontSize: 10,
    fontWeight: "700",
    color: "#DCFCE7",
    letterSpacing: 1,
  },

  joinedText: {
    fontSize: 11,
    color: "#BBF7D0",
    marginTop: 12,
  },

  editProfileButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 22,
    paddingVertical: 11,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.4)",
    backgroundColor: "rgba(255,255,255,0.1)",
    marginTop: 20,
  },

  editProfileButtonText: {
    fontSize: 13,
    fontWeight: "600",
    color: "white",
  },

  // Welcome Card

  welcomeCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    backgroundColor: LIGHT_GREEN,
    borderWidth: 1,
    borderColor: "#BBF7D0",
    padding: 16,
    borderRadius: 12,
  },

  welcomeTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: GREEN,
  },

  welcomeText: {
    fontSize: 12,
    lineHeight: 19,
    color: "#525252",
  },

  // Section Header

  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    marginTop: 8,
  },

  sectionHeading: {
    fontSize: 19,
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

  cardHeading: {
    fontSize: 15,
    fontWeight: "700",
    color: "#262626",
  },

  cardDescription: {
    fontSize: 12,
    lineHeight: 19,
    color: "#737373",
    marginTop: -7,
  },

  divider: {
    height: 1,
    backgroundColor: BORDER,
    marginVertical: 5,
  },

  // Input Fields

  inputRow: {
    flexDirection: "row",
    gap: 12,
  },

  fieldContainer: {
    flex: 1,
    minWidth: 0,
    gap: 9,
  },

  fieldLabel: {
    fontSize: 12,
    fontWeight: "600",
    color: "#525252",
  },

  inputContainer: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: BACKGROUND,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 10,
    paddingHorizontal: 12,
    minHeight: 52,
  },

  input: {
    flex: 1,
    minWidth: 0,
    fontSize: 17,
    fontWeight: "600",
    color: "#171717",
    paddingVertical: 12,
  },

  inputUnit: {
    fontSize: 11,
    color: "#737373",
    marginLeft: 5,
  },

  // BMI Card

  bmiCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: LIGHT_GREEN,
    padding: 16,
    borderRadius: 12,
  },

  bmiLabel: {
    fontSize: 12,
    fontWeight: "600",
    color: GREEN,
  },

  bmiValue: {
    fontSize: 32,
    fontWeight: "700",
    color: GREEN,
    fontVariant: ["tabular-nums"],
  },

  bmiDescription: {
    fontSize: 11,
    lineHeight: 17,
    color: "#737373",
  },

  bmiIcon: {
    width: 60,
    height: 60,
    borderRadius: 16,
    backgroundColor: "#DCFCE7",
    alignItems: "center",
    justifyContent: "center",
  },

  // Target Weight

  targetCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: BACKGROUND,
    borderRadius: 10,
    padding: 14,
  },

  targetTitle: {
    fontSize: 13,
    fontWeight: "700",
    color: "#262626",
  },

  targetText: {
    fontSize: 12,
    lineHeight: 18,
    color: "#737373",
  },

  // Fitness Goals

  goalOptions: {
    gap: 10,
    marginTop: 3,
  },

  goalOption: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 12,
    backgroundColor: BACKGROUND,
  },

  selectedGoalOption: {
    backgroundColor: LIGHT_GREEN,
    borderColor: GREEN,
  },

  goalIcon: {
    width: 42,
    height: 42,
    borderRadius: 10,
    backgroundColor: "white",
    alignItems: "center",
    justifyContent: "center",
  },

  selectedGoalIcon: {
    backgroundColor: "#DCFCE7",
  },

  goalText: {
    flex: 1,
    fontSize: 14,
    fontWeight: "500",
    color: "#404040",
  },

  selectedGoalText: {
    fontWeight: "700",
    color: GREEN,
  },

  // Weekly Workout Goal

  stepper: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginVertical: 8,
    paddingHorizontal: 8,
  },

  stepperButton: {
    width: 52,
    height: 52,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#BBF7D0",
    backgroundColor: LIGHT_GREEN,
    alignItems: "center",
    justifyContent: "center",
  },

  stepperValue: {
    alignItems: "center",
    gap: 4,
  },

  weeklyValue: {
    fontSize: 38,
    fontWeight: "700",
    color: GREEN,
    fontVariant: ["tabular-nums"],
  },

  weeklyLabel: {
    fontSize: 12,
    color: "#737373",
  },

  weeklyIndicator: {
    flexDirection: "row",
    gap: 6,
  },

  dayIndicator: {
    flex: 1,
    height: 7,
    borderRadius: 99,
    backgroundColor: BORDER,
  },

  activeDayIndicator: {
    backgroundColor: GREEN,
  },

  weeklyHint: {
    fontSize: 11,
    color: "#737373",
    textAlign: "center",
  },

  // Save Button

  saveButton: {
    minHeight: 55,
    backgroundColor: GREEN,
    borderRadius: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },

  buttonText: {
    fontSize: 15,
    fontWeight: "700",
    color: "white",
  },

  disabledButton: {
    opacity: 0.5,
  },

  discardButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    paddingVertical: 6,
  },

  discardText: {
    fontSize: 13,
    fontWeight: "500",
    color: "#737373",
  },

  // Account Information

  accountCard: {
    backgroundColor: "white",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: BORDER,
    paddingHorizontal: 16,
  },

  accountRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 16,
  },

  accountIcon: {
    width: 42,
    height: 42,
    borderRadius: 11,
    backgroundColor: LIGHT_GREEN,
    alignItems: "center",
    justifyContent: "center",
  },

  accountInfo: {
    flex: 1,
    gap: 5,
  },

  accountLabel: {
    fontSize: 11,
    color: "#737373",
  },

  accountValue: {
    fontSize: 14,
    fontWeight: "600",
    color: "#262626",
  },

  userIdText: {
    fontSize: 11,
    color: "#525252",
  },

  accountDivider: {
    height: 1,
    backgroundColor: BORDER,
  },

  // Sign Out

  signOutButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#FEF2F2",
    borderWidth: 1,
    borderColor: "#FECACA",
    borderRadius: 12,
    padding: 16,
  },

  signOutText: {
    flex: 1,
    fontSize: 15,
    fontWeight: "600",
    color: "#DC2626",
  },

  deleteAccountButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "white",
    borderWidth: 1,
    borderColor: "#FECACA",
    borderRadius: 12,
    padding: 16,
  },
  deleteAccountDescription: {
    fontSize: 12,
    color: "#737373",
  },

  // Edit Profile Modal

  editModalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "flex-end",
  },

  editModalContent: {
    backgroundColor: "white",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 22,
    paddingTop: 12,
    maxHeight: "92%",
  },

  modalScrollContent: {
    gap: 18,
    paddingBottom: 4,
  },

  modalHandle: {
    width: 42,
    height: 5,
    borderRadius: 99,
    backgroundColor: "#D4D4D4",
    alignSelf: "center",
    marginBottom: 18,
  },

  editModalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },

  editModalHeading: {
    fontSize: 24,
    fontWeight: "700",
    color: "#171717",
  },

  editModalDescription: {
    fontSize: 12,
    color: "#737373",
    marginTop: 6,
  },

  modalCloseButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: BACKGROUND,
    alignItems: "center",
    justifyContent: "center",
  },

  // Modal Avatar

  modalAvatarSection: {
    alignItems: "center",
    gap: 10,
    paddingVertical: 5,
  },

  modalAvatar: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: "#DCFCE7",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "#BBF7D0",
  },

  modalInitials: {
    fontSize: 27,
    fontWeight: "700",
    color: GREEN,
  },

  modalAccountEmail: {
    fontSize: 12,
    color: "#737373",
  },

  // Edit Name Inputs

  editField: {
    gap: 9,
  },

  editFieldLabel: {
    fontSize: 13,
    fontWeight: "600",
    color: "#404040",
  },

  editInputContainer: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: BACKGROUND,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 12,
    paddingHorizontal: 14,
    minHeight: 54,
    gap: 12,
  },

  editInput: {
    flex: 1,
    fontSize: 15,
    color: "#171717",
    paddingVertical: 14,
  },

  editInfoCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: LIGHT_GREEN,
    padding: 13,
    borderRadius: 10,
  },

  editInfoText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 18,
    color: GREEN,
  },

  modalCancelButton: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 8,
  },

  modalCancelText: {
    fontSize: 14,
    fontWeight: "600",
    color: "#737373",
  },

  // Loading and Error States

  stateContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 14,
  },

  stateIcon: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: BACKGROUND,
    alignItems: "center",
    justifyContent: "center",
  },

  stateHeading: {
    fontSize: 19,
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
    backgroundColor: GREEN,
    borderRadius: 10,
    paddingHorizontal: 20,
    paddingVertical: 12,
    gap: 9,
  },

  errorBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 14,
    backgroundColor: "#FEF2F2",
    borderRadius: 10,
  },

  errorText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 18,
    color: "#DC2626",
  },

  // Footer

  footer: {
    alignItems: "center",
    gap: 6,
    paddingTop: 18,
    paddingBottom: 10,
  },

  footerBrand: {
    fontSize: 22,
    fontWeight: "900",
    letterSpacing: 4,
    color: GREEN,
  },

  footerTagline: {
    fontSize: 11,
    color: "#A3A3A3",
  },
});
