import AlertBox from "@/components/AlertBox";
import OTPModal from "@/components/OTPModal";
import { useAuth, useSignUp } from "@clerk/expo";
import { AntDesign, Feather } from "@expo/vector-icons";
import { router } from "expo-router";
import { useState } from "react";
import {
  ActivityIndicator,
  Image,
  Keyboard,
  KeyboardAvoidingView,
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

const Signup = () => {
  const { bottom } = useSafeAreaInsets();

  const { signUp } = useSignUp();
  const { isLoaded } = useAuth();

  // Form states
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  // Password visibility
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // Loading and OTP modal
  const [signingUp, setSigningUp] = useState(false);
  const [showOTPModal, setShowOTPModal] = useState(false);

  // AlertBox state
  const [alert, setAlert] = useState<{
    message: string;
    type: AlertType;
    id: number;
  }>({
    message: "",
    type: "GENERAL",
    id: 0,
  });

  const isBusy = signingUp || showOTPModal;

  // Show animated alert
  const showAlert = (message: string, type: AlertType) => {
    setAlert((prev) => ({
      message,
      type,
      id: prev.id + 1,
    }));
  };

  // Finalize Clerk session
  const finalizeSignUp = async () => {
    if (!signUp) {
      throw new Error("Authentication is not ready.");
    }

    if (signUp.status !== "complete") {
      throw new Error("Account verification is incomplete.");
    }

    const { error } = await signUp.finalize({
      navigate: ({ session }) => {
        setShowOTPModal(false);
        setPassword("");
        setConfirmPassword("");

        if (session?.currentTask) {
          showAlert("Additional account setup is required.", "WARNING");
          return;
        }

        router.replace("/(app)");
      },
    });

    if (error) {
      throw new Error(
        error.longMessage ||
          error.message ||
          "Unable to activate your session.",
      );
    }
  };

  // Handle account registration
  const handleSignUp = async () => {
    if (!isLoaded || !signUp || isBusy) return;

    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim();

    // Full name validation
    if (!trimmedName) {
      showAlert("Please enter your full name.", "WARNING");
      return;
    }

    // Email validation
    if (!trimmedEmail) {
      showAlert("Please enter your email address.", "WARNING");
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!emailRegex.test(trimmedEmail)) {
      showAlert("Please enter a valid email address.", "WARNING");
      return;
    }

    // Password validation
    if (!password) {
      showAlert("Please enter a password.", "WARNING");
      return;
    }

    if (password.length < 8) {
      showAlert("Password must contain at least 8 characters.", "WARNING");
      return;
    }

    if (!confirmPassword) {
      showAlert("Please confirm your password.", "WARNING");
      return;
    }

    if (password !== confirmPassword) {
      showAlert("Passwords do not match.", "WARNING");
      return;
    }

    // Separate full name into first and last name
    const nameParts = trimmedName.split(/\s+/);
    const firstName = nameParts[0];
    const lastName = nameParts.slice(1).join(" ");

    try {
      setSigningUp(true);
      Keyboard.dismiss();

      // Create Clerk sign-up attempt
      const { error } = await signUp.password({
        emailAddress: trimmedEmail,
        password,
        firstName,
        ...(lastName ? { lastName } : {}),
      });

      if (error) {
        throw new Error(
          error.longMessage ||
            error.message ||
            "Unable to create your account.",
        );
      }

      // If verification is not required
      if (signUp.status === "complete") {
        await finalizeSignUp();
        return;
      }

      // Check for additional required fields
      if (signUp.missingFields.length > 0) {
        showAlert(
          `Additional information required: ${signUp.missingFields.join(", ")}`,
          "WARNING",
        );
        return;
      }

      // Send email verification OTP
      if (signUp.unverifiedFields.includes("email_address")) {
        const { error: verificationError } =
          await signUp.verifications.sendEmailCode();

        if (verificationError) {
          throw new Error(
            verificationError.longMessage ||
              verificationError.message ||
              "Unable to send verification code.",
          );
        }

        // Clear existing alerts
        setAlert((prev) => ({
          ...prev,
          message: "",
        }));

        // Open OTP modal
        setShowOTPModal(true);
        return;
      }

      showAlert("Additional verification is required.", "WARNING");
    } catch (error) {
      showAlert(
        error instanceof Error
          ? error.message
          : "Something went wrong. Please try again.",
        "ERROR",
      );
    } finally {
      setSigningUp(false);
    }
  };

  // Verify email OTP
  const handleVerifyOTP = async (otp: string): Promise<void> => {
    if (!signUp) {
      throw new Error("Authentication is not ready.");
    }

    // Retry session activation if OTP was already verified
    if (signUp.status === "complete") {
      await finalizeSignUp();
      return;
    }

    if (!/^\d{6}$/.test(otp)) {
      throw new Error("Please enter a valid 6-digit code.");
    }

    const { error } = await signUp.verifications.verifyEmailCode({
      code: otp,
    });

    if (error) {
      throw new Error(
        error.longMessage || error.message || "Invalid verification code.",
      );
    }

    if (signUp.status === "complete") {
      await finalizeSignUp();
      return;
    }

    throw new Error(
      "Account verification is incomplete. Additional information may be required.",
    );
  };

  // Resend email OTP
  const handleResendOTP = async (): Promise<void> => {
    if (!signUp) {
      throw new Error("Authentication is not ready.");
    }

    if (!signUp.unverifiedFields.includes("email_address")) {
      throw new Error("No pending email verification.");
    }

    const { error } = await signUp.verifications.sendEmailCode();

    if (error) {
      throw new Error(
        error.longMessage ||
          error.message ||
          "Unable to resend verification code.",
      );
    }
  };

  // Close OTP modal
  const handleCloseOTPModal = () => {
    Keyboard.dismiss();
    setShowOTPModal(false);
  };

  return (
    <View style={styles.container}>
      {/* Background Image */}
      <Image
        source={require("../../../assets/images/splash-bg.png")}
        style={styles.backgroundImage}
        resizeMode="cover"
      />

      <KeyboardAvoidingView
        style={styles.contentContainer}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <View
          style={[styles.bottomSheetContainer, { paddingBottom: bottom + 16 }]}
        >
          <ScrollView
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {/* Logo */}
            <Image
              source={require("../../../assets/images/logo.png")}
              style={styles.logo}
              resizeMode="contain"
            />

            {/* Heading */}
            <Text style={styles.heading}>Sign Up</Text>

            <Text style={styles.subHeading}>
              Your fitness journey starts here.
            </Text>

            {/* Full Name */}
            <View style={styles.formGroup}>
              <Text style={styles.label}>Full Name</Text>

              <View style={styles.inputContainer}>
                <Feather name="user" size={18} color="#737373" />

                <TextInput
                  style={styles.input}
                  placeholder="Enter your full name"
                  placeholderTextColor="#A3A3A3"
                  autoCapitalize="words"
                  autoComplete="name"
                  value={fullName}
                  onChangeText={setFullName}
                  editable={!isBusy}
                />
              </View>
            </View>

            {/* Email */}
            <View style={styles.formGroup}>
              <Text style={styles.label}>Email</Text>

              <View style={styles.inputContainer}>
                <AntDesign name="mail" size={18} color="#737373" />

                <TextInput
                  style={styles.input}
                  placeholder="Enter your email"
                  placeholderTextColor="#A3A3A3"
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="email"
                  value={email}
                  onChangeText={setEmail}
                  editable={!isBusy}
                />
              </View>
            </View>

            {/* Password */}
            <View style={styles.formGroup}>
              <Text style={styles.label}>Password</Text>

              <View style={styles.inputContainer}>
                <Feather name="lock" size={18} color="#737373" />

                <TextInput
                  style={styles.input}
                  placeholder="Create your password"
                  placeholderTextColor="#A3A3A3"
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="new-password"
                  value={password}
                  onChangeText={setPassword}
                  editable={!isBusy}
                />

                <TouchableOpacity
                  onPress={() => setShowPassword((prev) => !prev)}
                  accessibilityLabel={
                    showPassword ? "Hide password" : "Show password"
                  }
                  hitSlop={10}
                >
                  <Feather
                    name={showPassword ? "eye" : "eye-off"}
                    size={18}
                    color="#737373"
                  />
                </TouchableOpacity>
              </View>

              {password.length > 0 && password.length < 8 && (
                <Text style={styles.errorText}>
                  Password must contain at least 8 characters.
                </Text>
              )}
            </View>

            {/* Confirm Password */}
            <View style={styles.formGroup}>
              <Text style={styles.label}>Confirm Password</Text>

              <View style={styles.inputContainer}>
                <Feather name="lock" size={18} color="#737373" />

                <TextInput
                  style={styles.input}
                  placeholder="Confirm your password"
                  placeholderTextColor="#A3A3A3"
                  secureTextEntry={!showConfirmPassword}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                  editable={!isBusy}
                  returnKeyType="done"
                  onSubmitEditing={handleSignUp}
                />

                <TouchableOpacity
                  onPress={() => setShowConfirmPassword((prev) => !prev)}
                  accessibilityLabel={
                    showConfirmPassword
                      ? "Hide confirm password"
                      : "Show confirm password"
                  }
                  hitSlop={10}
                >
                  <Feather
                    name={showConfirmPassword ? "eye" : "eye-off"}
                    size={18}
                    color="#737373"
                  />
                </TouchableOpacity>
              </View>

              {confirmPassword.length > 0 && password !== confirmPassword && (
                <Text style={styles.errorText}>Passwords do not match.</Text>
              )}
            </View>

            {/* Create Account Button */}
            <TouchableOpacity
              style={[
                styles.signUpButton,
                (isBusy || !isLoaded) && styles.disabledButton,
              ]}
              activeOpacity={0.8}
              onPress={handleSignUp}
              disabled={isBusy || !isLoaded}
            >
              {signingUp ? (
                <View style={styles.loadingContainer}>
                  <ActivityIndicator size="small" color="white" />

                  <Text style={styles.buttonText}>Creating Account...</Text>
                </View>
              ) : (
                <Text style={styles.buttonText}>Create Account</Text>
              )}
            </TouchableOpacity>

            {/* Sign In */}
            <View style={styles.signInContainer}>
              <Text style={styles.signInText}>Already have an account?</Text>

              <TouchableOpacity
                disabled={isBusy}
                onPress={() => router.replace("/(auth)")}
              >
                <Text style={styles.linkText}>Sign In</Text>
              </TouchableOpacity>
            </View>

            {/* Clerk CAPTCHA mount point for Expo web */}
            {Platform.OS === "web" && <View nativeID="clerk-captcha" />}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>

      {/* OTP Verification Modal */}
      <OTPModal
        visible={showOTPModal}
        email={email.trim()}
        onClose={handleCloseOTPModal}
        onVerify={handleVerifyOTP}
        onResend={handleResendOTP}
      />

      {/* Animated AlertBox */}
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
    </View>
  );
};

export default Signup;

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  backgroundImage: {
    width: "100%",
    height: "100%",
    position: "absolute",
  },
  contentContainer: {
    flex: 1,
    justifyContent: "flex-end",
  },
  bottomSheetContainer: {
    backgroundColor: "white",
    width: "100%",
    maxHeight: "95%",
    borderTopRightRadius: 24,
    borderTopLeftRadius: 24,
    paddingHorizontal: 24,
    paddingTop: 24,
  },
  logo: {
    width: 120,
    height: 60,
    alignSelf: "center",
    marginBottom: 20,
  },
  heading: {
    fontWeight: "700",
    fontSize: 30,
    color: "#166534",
  },
  subHeading: {
    fontSize: 15,
    color: "#737373",
    marginTop: 6,
    marginBottom: 24,
  },
  formGroup: {
    marginBottom: 16,
    gap: 8,
  },
  label: {
    fontSize: 14,
    fontWeight: "600",
    color: "#262626",
  },
  inputContainer: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#F5F6F5",
    borderWidth: 1,
    borderColor: "#E5E5E5",
    borderRadius: 12,
    paddingHorizontal: 14,
    minHeight: 54,
    gap: 12,
  },
  input: {
    flex: 1,
    fontSize: 15,
    color: "#171717",
    paddingVertical: 12,
  },
  signUpButton: {
    backgroundColor: "#166534",
    minHeight: 54,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 8,
  },
  disabledButton: {
    opacity: 0.7,
  },
  loadingContainer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  buttonText: {
    fontSize: 16,
    fontWeight: "700",
    color: "white",
  },
  signInContainer: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    marginTop: 24,
    marginBottom: 8,
    gap: 6,
  },
  signInText: {
    fontSize: 14,
    color: "#737373",
  },
  linkText: {
    color: "#166534",
    fontSize: 14,
    fontWeight: "600",
  },
  errorText: {
    color: "#DC2626",
    fontSize: 12,
  },
});
