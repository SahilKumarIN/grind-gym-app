import AlertBox from "@/components/AlertBox";
import OTPModal from "@/components/OTPModal";
import { useAuth, useSignIn } from "@clerk/expo";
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

const Index = () => {
  const { bottom } = useSafeAreaInsets();

  const { signIn } = useSignIn();
  const { isLoaded } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [signingIn, setSigningIn] = useState(false);

  // OTP Modal
  const [showOTPModal, setShowOTPModal] = useState(false);

  // AlertBox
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

  // Finalize Clerk session
  const finalizeSignIn = async () => {
    if (!signIn) {
      throw new Error("Authentication is not ready.");
    }

    if (signIn.status !== "complete") {
      throw new Error("Authentication is not complete.");
    }

    const { error } = await signIn.finalize({
      navigate: ({ session }) => {
        setShowOTPModal(false);
        setPassword("");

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

  // Handle email and password authentication
  const handleSignIn = async () => {
    if (!isLoaded || !signIn || signingIn || showOTPModal) {
      return;
    }

    const trimmedEmail = email.trim();

    if (!trimmedEmail) {
      showAlert("Please enter your email address.", "WARNING");
      return;
    }

    if (!password) {
      showAlert("Please enter your password.", "WARNING");
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!emailRegex.test(trimmedEmail)) {
      showAlert("Please enter a valid email address.", "WARNING");
      return;
    }

    try {
      setSigningIn(true);
      Keyboard.dismiss();

      const { error } = await signIn.password({
        emailAddress: trimmedEmail,
        password,
      });

      if (error) {
        throw new Error(
          error.longMessage || error.message || "Sign in failed.",
        );
      }

      // Authentication completed without OTP
      if (signIn.status === "complete") {
        await finalizeSignIn();
        return;
      }

      // Device verification or additional authentication
      if (
        signIn.status === "needs_client_trust" ||
        signIn.status === "needs_second_factor"
      ) {
        const emailCodeFactor = signIn.supportedSecondFactors?.find(
          (factor) => factor.strategy === "email_code",
        );

        if (!emailCodeFactor) {
          showAlert(
            "Your account requires a different verification method.",
            "WARNING",
          );
          return;
        }

        // Send verification code
        const { error: otpError } = await signIn.mfa.sendEmailCode();

        if (otpError) {
          throw new Error(
            otpError.longMessage ||
              otpError.message ||
              "Unable to send verification code.",
          );
        }

        // Clear any existing alert
        setAlert((prev) => ({
          ...prev,
          message: "",
        }));

        // Open OTP Modal
        setShowOTPModal(true);
        return;
      }

      showAlert("Additional verification is required to sign in.", "WARNING");
    } catch (error) {
      showAlert(
        error instanceof Error
          ? error.message
          : "Something went wrong. Please try again.",
        "ERROR",
      );
    } finally {
      setSigningIn(false);
    }
  };

  // Verify OTP entered inside OTPModal
  const handleVerifyOTP = async (otp: string): Promise<void> => {
    if (!signIn) {
      throw new Error("Authentication is not ready.");
    }

    // Allow retrying finalization if verification already succeeded
    if (signIn.status === "complete") {
      await finalizeSignIn();
      return;
    }

    if (!/^\d{6}$/.test(otp)) {
      throw new Error("Please enter a valid 6-digit code.");
    }

    const { error } = await signIn.mfa.verifyEmailCode({
      code: otp,
    });

    if (error) {
      throw new Error(
        error.longMessage || error.message || "Invalid verification code.",
      );
    }

    if (signIn.status === "complete") {
      await finalizeSignIn();
      return;
    }

    throw new Error(
      "Verification is incomplete. Additional authentication may be required.",
    );
  };

  // Resend OTP
  const handleResendOTP = async (): Promise<void> => {
    if (!signIn) {
      throw new Error("Authentication is not ready.");
    }

    if (
      signIn.status !== "needs_client_trust" &&
      signIn.status !== "needs_second_factor"
    ) {
      throw new Error("No pending email verification.");
    }

    const { error } = await signIn.mfa.sendEmailCode();

    if (error) {
      throw new Error(
        error.longMessage ||
          error.message ||
          "Unable to resend verification code.",
      );
    }
  };

  // Close OTP Modal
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
            <Text style={styles.heading}>Sign In</Text>

            <Text style={styles.subHeading}>Be ready to sculpt your body.</Text>

            {/* Email Input */}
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
                  editable={!signingIn && !showOTPModal}
                />
              </View>
            </View>

            {/* Password Input */}
            <View style={styles.formGroup}>
              <Text style={styles.label}>Password</Text>

              <View style={styles.inputContainer}>
                <Feather name="lock" size={18} color="#737373" />

                <TextInput
                  style={styles.input}
                  placeholder="Enter your password"
                  placeholderTextColor="#A3A3A3"
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="current-password"
                  value={password}
                  onChangeText={setPassword}
                  editable={!signingIn && !showOTPModal}
                  returnKeyType="done"
                  onSubmitEditing={handleSignIn}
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
            </View>

            {/* Forgot Password */}
            <TouchableOpacity
              style={styles.forgotPassword}
              disabled={signingIn || showOTPModal}
              onPress={() =>
                showAlert("Password recovery is not available yet.", "GENERAL")
              }
            >
              <Text style={styles.linkText}>Forgot password?</Text>
            </TouchableOpacity>

            {/* Sign In Button */}
            <TouchableOpacity
              style={[
                styles.signInButton,
                (signingIn || !isLoaded || showOTPModal) &&
                  styles.disabledButton,
              ]}
              activeOpacity={0.8}
              onPress={handleSignIn}
              disabled={signingIn || !isLoaded || showOTPModal}
            >
              {signingIn ? (
                <View style={styles.loadingContainer}>
                  <ActivityIndicator size="small" color="white" />

                  <Text style={styles.buttonText}>Signing In...</Text>
                </View>
              ) : (
                <Text style={styles.buttonText}>Sign In</Text>
              )}
            </TouchableOpacity>

            {/* Sign Up */}
            <View style={styles.signUpContainer}>
              <Text style={styles.signUpText}>Don't have an account?</Text>

              <TouchableOpacity
                disabled={signingIn || showOTPModal}
                onPress={() => router.navigate("/(auth)/signup")}
              >
                <Text style={styles.linkText}>Sign Up</Text>
              </TouchableOpacity>
            </View>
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

      {/* Animated Alert Box */}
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

export default Index;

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
  forgotPassword: {
    alignSelf: "flex-end",
    marginBottom: 24,
  },
  linkText: {
    color: "#166534",
    fontSize: 14,
    fontWeight: "600",
  },
  signInButton: {
    backgroundColor: "#166534",
    minHeight: 54,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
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
  signUpContainer: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    marginTop: 24,
    marginBottom: 8,
    gap: 6,
  },
  signUpText: {
    fontSize: 14,
    color: "#737373",
  },
});
